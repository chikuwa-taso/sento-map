// 手順5: facilities.json を Convex 取り込み用の JSONL（data/convex/facilities.jsonl）に変換する
// 使い方: node scripts/osm/export-convex.mjs
//        node scripts/osm/sync-convex.mjs（既存データを消さずに反映する。--replace での import は判定結果などが消えるので使わない）
import { readFile, writeFile, mkdir } from "node:fs/promises";

const f = JSON.parse(await readFile(new URL("../../data/osm/facilities.json", import.meta.url), "utf8"));

const yesNo = (v) => (v === "yes" ? true : v === "no" ? false : undefined);
const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== ""));

function address(t) {
  if (t["addr:full"]) return t["addr:full"];
  const parts = [t["addr:province"], t["addr:city"], t["addr:county"], t["addr:suburb"], t["addr:quarter"],
    t["addr:neighbourhood"], t["addr:block_number"], t["addr:housenumber"]].filter(Boolean);
  return parts.length >= 2 ? parts.join("") : undefined;
}

const rows = f
  .filter((x) => x.category !== "exclude" && x.lat && x.lng)
  .map((x) => {
    const t = x.tags;
    const bt = t["bath:type"] || "";
    return clean({
      name: x.name || "(名前なし)",
      category: x.category,
      confidence: x.confidence,
      classifyReason: x.reason,
      inTarget: x.inTarget,
      lat: x.lat,
      lng: x.lng,
      address: address(t),
      prefecture: t["addr:province"],
      website: t.website || t["contact:website"],
      phone: t.phone || t["contact:phone"],
      hoursText: t.opening_hours,
      priceText: t.charge || (t.fee && t.fee !== "yes" && t.fee !== "no" ? t.fee : undefined),
      footprint: x.footprint || undefined,
      osmIds: x.osmIds,
      source: "osm",
      hasSauna: t.leisure === "sauna" || t.amenity === "sauna" ? true : yesNo(t.sauna),
      hasWifi: t.internet_access ? t.internet_access !== "no" : undefined,
      isNaturalOnsen: /onsen|hot_spring/.test(bt) || /天然温泉/.test(x.name || "") ? true : undefined,
    });
  });

await mkdir(new URL("../../data/convex/", import.meta.url), { recursive: true });
await writeFile(new URL("../../data/convex/facilities.jsonl", import.meta.url), rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
console.log("rows:", rows.length, "inTarget:", rows.filter((r) => r.inTarget).length);
