// 手順3: raw.json と context.json から、重複を統合し、建物面積・駐車場・名前で分類する
// 出力: data/osm/facilities.json（アプリに取り込む候補）
// 使い方: node scripts/osm/classify.mjs
import { readFile, writeFile } from "node:fs/promises";

const load = async (p) => JSON.parse(await readFile(new URL(p, import.meta.url), "utf8"));
const raw = await load("../../data/osm/raw.json");
const context = await load("../../data/osm/context.json");

// ---- しきい値（スポットチェックで調整） ----
export const T = {
  LARGE_FOOTPRINT: 1200, // ㎡ 以上ならスーパー銭湯・日帰り温泉級
  SMALL_FOOTPRINT: 500, // ㎡ 未満なら町の銭湯・共同浴場級
  LARGE_PARKING: 1500, // ㎡ 以上の駐車場が近くにあれば大型施設
  PARKING_RADIUS: 120, // m
  DUP_RADIUS: 300, // m 以内の同名施設は同一とみなす
};

// ---- 幾何ユーティリティ（日本の範囲なら正距円筒近似で十分） ----
const R = 6371008.8, RAD = Math.PI / 180;
const toXY = (lat, lng, lat0) => [lng * RAD * R * Math.cos(lat0 * RAD), lat * RAD * R];
const dist = (a, b) => {
  const x = (b.lng - a.lng) * RAD * Math.cos(((a.lat + b.lat) / 2) * RAD), y = (b.lat - a.lat) * RAD;
  return Math.hypot(x, y) * R;
};
const isClosed = (g) => g && g.length >= 4 && g[0].lat === g.at(-1).lat && g[0].lon === g.at(-1).lon;
function ringArea(g) {
  const lat0 = g[0].lat;
  let s = 0;
  for (let i = 0; i < g.length - 1; i++) {
    const [x1, y1] = toXY(g[i].lat, g[i].lon, lat0), [x2, y2] = toXY(g[i + 1].lat, g[i + 1].lon, lat0);
    s += x1 * y2 - x2 * y1;
  }
  return Math.abs(s) / 2;
}
function inRing(lat, lng, g) {
  let inside = false;
  for (let i = 0, j = g.length - 1; i < g.length; j = i++) {
    const yi = g[i].lat, xi = g[i].lon, yj = g[j].lat, xj = g[j].lon;
    if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const centroid = (g) => ({ lat: g.reduce((s, p) => s + p.lat, 0) / g.length, lng: g.reduce((s, p) => s + p.lon, 0) / g.length });

// relation は outer の閉じたメンバーだけで近似
function outerRings(e) {
  if (e.type === "way") return isClosed(e.geometry) ? [e.geometry] : [];
  if (e.type === "relation") return (e.members || []).filter((m) => m.role === "outer" && isClosed(m.geometry)).map((m) => m.geometry);
  return [];
}

// ---- 判定材料の索引 ----
const ctx = new Map(context.map((e) => [`${e.type}/${e.id}`, e]));
const buildings = context.filter((e) => e.type === "way" && e.tags?.building && isClosed(e.geometry))
  .map((e) => ({ id: e.id, ring: e.geometry, area: ringArea(e.geometry), c: centroid(e.geometry) }));
const parkings = context.filter((e) => e.tags?.amenity === "parking").map((e) => {
  const ring = e.type === "way" && isClosed(e.geometry) ? e.geometry : null;
  return {
    area: ring ? ringArea(ring) : 0,
    capacity: Number.parseInt(e.tags.capacity, 10) || 0,
    c: ring ? centroid(ring) : { lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon },
    customers: /customers|private/.test(e.tags.access || ""),
  };
}).filter((p) => p.c.lat);

// 簡易グリッド索引
const cell = (lat, lng) => `${Math.floor(lat * 100)}:${Math.floor(lng * 100)}`; // 約1km
function grid(items) {
  const m = new Map();
  for (const it of items) { const k = cell(it.c.lat, it.c.lng); (m.get(k) || m.set(k, []).get(k)).push(it); }
  return m;
}
function near(g, p) {
  const la = Math.floor(p.lat * 100), ln = Math.floor(p.lng * 100), r = [];
  for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) r.push(...(g.get(`${la + a}:${ln + b}`) || []));
  return r;
}
const bGrid = grid(buildings), pGrid = grid(parkings);

// ---- 施設ごとの特徴量 ----
const baths = raw.elements.map((e) => {
  const full = ctx.get(`${e.type}/${e.id}`) || e;
  const rings = outerRings(full);
  const ownArea = rings.reduce((s, g) => s + ringArea(g), 0) || null;
  const c = { lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon };
  let buildingArea = null;
  if (e.type === "node") {
    const hits = near(bGrid, c).filter((b) => inRing(c.lat, c.lng, b.ring));
    if (hits.length) buildingArea = Math.min(...hits.map((b) => b.area));
  }
  const ps = near(pGrid, c).filter((p) => dist(c, p.c) <= T.PARKING_RADIUS);
  return {
    key: `${e.type}/${e.id}`, type: e.type, tags: e.tags || {}, c, rings,
    footprint: ownArea ?? buildingArea,
    maxParkingArea: ps.length ? Math.max(...ps.map((p) => p.area)) : 0,
    parkingCapacity: ps.reduce((s, p) => s + p.capacity, 0),
    hasParkingNearby: ps.length > 0,
  };
});

// ---- 重複の統合（union-find） ----
const parent = baths.map((_, i) => i);
const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
const unite = (a, b) => { parent[find(a)] = find(b); };
const norm = (s) => (s || "").normalize("NFKC").replace(/[\s;・･\-－ー（）()「」]/g, "").toLowerCase();
const bathGrid = grid(baths.map((b, i) => ({ ...b, i })));
for (let i = 0; i < baths.length; i++) {
  const a = baths[i], na = norm(a.tags.name);
  for (const b of near(bathGrid, a.c)) {
    if (b.i <= i) continue;
    const nb = norm(b.tags.name);
    const d = dist(a.c, b.c);
    const sameName = na && nb && (na === nb || (na.length >= 3 && nb.length >= 3 && (na.includes(nb) || nb.includes(na))));
    const contained =
      (a.type === "node" && b.rings.some((g) => inRing(a.c.lat, a.c.lng, g))) ||
      (b.type === "node" && a.rings.some((g) => inRing(b.c.lat, b.c.lng, g)));
    if ((sameName && d <= T.DUP_RADIUS) || (contained && (!na || !nb || sameName))) unite(i, b.i);
  }
}
const groups = new Map();
baths.forEach((b, i) => { const r = find(i); (groups.get(r) || groups.set(r, []).get(r)).push(b); });

// ---- 分類 ----
const SUPER_WORDS = ["スーパー銭湯", "健康ランド", "スパ", "spa", "ランド", "極楽湯", "竜泉寺の湯", "おふろの王様",
  "湯快爽快", "スパメッツァ", "万葉倶楽部", "やまとの湯", "湯楽の里", "喜楽里", "らくスパ", "ラクスパ", "満天の湯",
  "天空の湯", "コロナの湯", "テルマー湯", "湯の泉", "湯けむりの里", "ゆららの湯", "みのりの湯", "ジャパン", "rakuspa"];
const SAUNA_WORDS = ["サウナ", "sauna"];
const SENTO_WORDS = ["銭湯", "浴場"];
const has = (name, words) => { const n = (name || "").normalize("NFKC").toLowerCase(); return words.some((w) => n.includes(w.toLowerCase())); };

function classify(m) {
  const t = m.tags, name = t.name || "", bt = t["bath:type"] || "";
  const fp = m.footprint, park = m.maxParkingArea;
  // 建物が小さいとわかっている場合は、近くの駐車場（コインパーキング等）だけで大型とはみなさない
  const parkingSaysLarge = park >= T.LARGE_PARKING || m.parkingCapacity >= 50;
  const large = (fp && fp >= T.LARGE_FOOTPRINT) || ((!fp || fp >= T.SMALL_FOOTPRINT) && parkingSaysLarge);
  const small = fp && fp < T.SMALL_FOOTPRINT && park < T.LARGE_PARKING / 2;
  if (/foot_bath|hand_bath|finger_bath/.test(bt) || /足湯|手湯/.test(name)) return ["exclude", "high", "足湯"];
  if (t.access === "private") return ["exclude", "high", "非公開"];
  if (t.tourism && /hotel|hostel|motel|guest_house|alpine_hut/.test(t.tourism)) return ["exclude", "high", "宿泊施設"];
  if (/廃業|閉店|閉館|休業|跡$/.test(name) || Object.keys(t).some((k) => /^(disused|abandoned|was):/.test(k)))
    return ["exclude", "high", "閉店・廃業"];
  if (!name) return ["unknown", "low", "名前なし"];
  if (bt === "super_sento" || has(name, SUPER_WORDS)) return ["super_sento", "high", "名前・タグ"];
  if ((has(name, SAUNA_WORDS) || name.includes("岩盤浴")) && !/湯$/.test(name)) return ["sauna", "high", "名前"];
  const onsenLike = /onsen|hot_spring|thermal/.test(bt) || /温泉|鉱泉/.test(name);
  if (onsenLike) {
    if (large) return ["onsen", "high", "温泉＋大型"];
    if (small) return ["onsen_small", "high", "温泉＋小規模（共同浴場など）"];
    return ["onsen", "low", "温泉＋規模不明"];
  }
  const base = name.replace(/\s*[（(].*?[)）]\s*/g, "").replace(/[\s　]*(本店|.{1,6}店)$/, "").trim();
  const sentoLike = bt === "sento" || has(name, SENTO_WORDS) || /湯$/.test(base) || /^sento$/i.test(base);
  if (large) return ["super_sento", "low", sentoLike ? "銭湯名だが大型" : "大型施設"];
  // 町の銭湯で建物が600㎡を超えることは少ない。「〇〇の湯」で中規模なら日帰り施設の候補にする
  if (sentoLike && fp && fp >= 600 && /の湯$/.test(base)) return ["onsen", "low", "「〇〇の湯」＋中規模"];
  if (sentoLike) return ["sento", small ? "high" : "low", small ? "銭湯名＋小規模" : "銭湯名"];
  if (t.leisure === "sauna" || t.amenity === "sauna") return ["sauna", "low", "サウナタグ"];
  return ["unknown", "low", "判定材料なし"];
}

const TARGET = new Set(["super_sento", "onsen", "sauna"]);
const facilities = [...groups.values()].map((g) => {
  const rep = [...g].sort((a, b) => Object.keys(b.tags).length - Object.keys(a.tags).length)[0];
  const tags = Object.assign({}, ...[...g].reverse().map((b) => b.tags), rep.tags);
  const fps = g.map((b) => b.footprint).filter(Boolean);
  const m = {
    tags,
    footprint: fps.length ? Math.max(...fps) : null,
    maxParkingArea: Math.max(...g.map((b) => b.maxParkingArea)),
    parkingCapacity: Math.max(...g.map((b) => b.parkingCapacity)),
  };
  const [category, confidence, reason] = classify(m);
  return {
    osmIds: g.map((b) => b.key),
    name: tags.name || null,
    category,
    confidence,
    reason,
    inTarget: TARGET.has(category),
    lat: rep.c.lat,
    lng: rep.c.lng,
    footprint: m.footprint && Math.round(m.footprint),
    maxParkingArea: Math.round(m.maxParkingArea),
    parkingCapacity: m.parkingCapacity || null,
    hasParkingNearby: g.some((b) => b.hasParkingNearby),
    tags,
  };
});

await writeFile(new URL("../../data/osm/facilities.json", import.meta.url), JSON.stringify(facilities, null, 1));

// ---- 集計 ----
const tally = (arr, f) => arr.reduce((o, x) => ((o[f(x)] = (o[f(x)] || 0) + 1), o), {});
console.log(`元データ ${raw.elements.length} 件 → 統合後 ${facilities.length} 件（${raw.elements.length - facilities.length} 件を統合）`);
console.log("\n== 分類×確度 ==");
console.table(Object.entries(tally(facilities, (f) => `${f.category}/${f.confidence}`)).sort());
const tgt = facilities.filter((f) => f.inTarget);
console.log(`対象（スーパー銭湯・日帰り温泉・サウナ）: ${tgt.length} 件 うち要確認 ${tgt.filter((f) => f.confidence === "low").length} 件`);
console.log(`建物面積がわかる施設: ${facilities.filter((f) => f.footprint).length} / ${facilities.length}`);
