// 手順1: OSM (Overpass API) から日本国内の入浴・サウナ系施設を取得して data/osm/raw.json に保存する
// 使い方: node scripts/osm/fetch.mjs  （続けて fetch-context.mjs で判定材料を取得する）
import { writeFile, mkdir } from "node:fs/promises";
import { overpass, JP_BATHS } from "./overpass.mjs";

const json = await overpass(`[out:json][timeout:300];${JP_BATHS}.b out center tags;`);
await mkdir(new URL("../../data/osm/", import.meta.url), { recursive: true });
await writeFile(new URL("../../data/osm/raw.json", import.meta.url), JSON.stringify(json));
console.log("elements:", json.elements.length, "osm_base:", json.osm3s?.timestamp_osm_base);
