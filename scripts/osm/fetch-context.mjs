// 手順2: raw.json の各施設について、判定材料を取得して data/osm/context.json に保存する
//  - way/relation の施設自身の形状（延床面積の目安）
//  - 点で登録された施設の周り25m以内の建物の形状（点を含む建物を後で探す）
//  - 施設の周り150m以内の駐車場（形状と収容台数タグ）
// 使い方: node scripts/osm/fetch-context.mjs
import { readFile, writeFile } from "node:fs/promises";
import { overpass } from "./overpass.mjs";

const raw = JSON.parse(await readFile(new URL("../../data/osm/raw.json", import.meta.url), "utf8"));
const CHUNK = 400;
const out = new Map();

for (let i = 0; i < raw.elements.length; i += CHUNK) {
  const part = raw.elements.slice(i, i + CHUNK);
  const ids = (type) => part.filter((e) => e.type === type).map((e) => e.id).join(",");
  const n = ids("node"), w = ids("way"), r = ids("relation");
  const q = `[out:json][timeout:180];
(${n ? `node(id:${n});` : ""})->.bn;
(${w ? `way(id:${w});` : ""})->.bw;
(${r ? `relation(id:${r});` : ""})->.br;
.bw out geom;
.br out geom;
way(around.bn:25)["building"]->.bld;
.bld out geom;
(
  way(around.bn:150)["amenity"="parking"];
  way(around.bw:150)["amenity"="parking"];
  way(around.br:150)["amenity"="parking"];
  node(around.bn:150)["amenity"="parking"];
  node(around.bw:150)["amenity"="parking"];
);
out geom;`;
  const json = await overpass(q);
  for (const e of json.elements) out.set(`${e.type}/${e.id}`, e);
  console.log(`${Math.min(i + CHUNK, raw.elements.length)}/${raw.elements.length} -> total ${out.size}`);
  await new Promise((r) => setTimeout(r, 2000));
}

await writeFile(new URL("../../data/osm/context.json", import.meta.url), JSON.stringify([...out.values()]));
console.log("saved", out.size);
