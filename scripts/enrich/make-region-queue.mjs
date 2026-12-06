// 地域を指定して、Web 調査で設備を判定する対象のキューを作る
//   node scripts/enrich/make-region-queue.mjs --region kanto
// 出力: data/enrich/<region>/queue.json（すでにあれば、未登録の施設だけ追記する）
//
// 都道府県は OSM にほとんど入っていないので、座標から国土地理院の逆ジオコーダで市区町村コードを引いて決める
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const REGIONS = {
  // 都道府県コード（市区町村コードの先頭 2 桁）と、事前に絞り込むための大まかな範囲
  kanto: { prefCodes: ["08", "09", "10", "11", "12", "13", "14"], bbox: [34.85, 138.35, 37.2, 140.95] },
  kansai: { prefCodes: ["25", "26", "27", "28", "29", "30"], bbox: [33.4, 134.2, 35.8, 136.5] },
};
const PREF_NAMES = {
  "08": "茨城県", "09": "栃木県", "10": "群馬県", "11": "埼玉県", "12": "千葉県", "13": "東京都", "14": "神奈川県",
  "25": "滋賀県", "26": "京都府", "27": "大阪府", "28": "兵庫県", "29": "奈良県", "30": "和歌山県",
};

const args = process.argv.slice(2);
const regionName = args[args.indexOf("--region") + 1];
const region = REGIONS[regionName];
if (!region) throw new Error(`--region は ${Object.keys(REGIONS).join(", ")} のどれか`);

const dir = path.join("data/enrich", regionName);
const queueFile = path.join(dir, "queue.json");
const cacheFile = path.join("data/enrich", "muni-cache.json");
fs.mkdirSync(path.join(dir, "results"), { recursive: true });

const out = execFileSync(process.execPath, ["node_modules/convex/bin/main.js", "run", "enrich:listAllTargets", "{}"], {
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
});
const all = JSON.parse(out);
const [s, w, n, e] = region.bbox;
const inBox = all.filter((f) => f.lat > s && f.lat < n && f.lng > w && f.lng < e);

const cache = fs.existsSync(cacheFile) ? JSON.parse(fs.readFileSync(cacheFile, "utf8")) : {};
let looked = 0;
for (const f of inBox) {
  if (cache[f._id]) continue;
  const url = `https://mreversegeocoder.gsi.go.jp/reverse-geocoder/LonLatToAddress?lat=${f.lat}&lon=${f.lng}`;
  const res = await fetch(url, { headers: { "User-Agent": "sento-map-prototype/0.1 (personal research script)" } });
  const json = await res.json().catch(() => ({}));
  cache[f._id] = { muniCd: json.results?.muniCd ?? null, town: json.results?.lv01Nm ?? null };
  if (++looked % 50 === 0) {
    console.log(`逆ジオコーディング ${looked} 件…`);
    fs.writeFileSync(cacheFile, JSON.stringify(cache));
  }
  await new Promise((r) => setTimeout(r, 150)); // 公共 API なので間隔をあける
}
fs.writeFileSync(cacheFile, JSON.stringify(cache));

const queue = fs.existsSync(queueFile) ? JSON.parse(fs.readFileSync(queueFile, "utf8")) : [];
const queued = new Set(queue.map((q) => q.id));
let added = 0;
for (const f of inBox) {
  const code = cache[f._id]?.muniCd?.padStart(5, "0").slice(0, 2);
  if (!code || !region.prefCodes.includes(code) || queued.has(f._id)) continue;
  queue.push({
    id: f._id,
    name: f.name,
    category: f.category,
    confidence: f.confidence,
    prefecture: PREF_NAMES[code],
    town: cache[f._id].town,
    lat: f.lat,
    lng: f.lng,
    address: f.address,
    website: f.website,
  });
  added++;
}
fs.writeFileSync(queueFile, JSON.stringify(queue, null, 2));
const byPref = {};
for (const q of queue) byPref[q.prefecture] = (byPref[q.prefecture] ?? 0) + 1;
console.log(`範囲内 ${inBox.length} 件 → キューに ${added} 件追加（合計 ${queue.length} 件）`, byPref);
