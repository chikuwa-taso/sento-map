// data/convex/facilities.jsonl を Convex に反映する。既存の施設は OSM の ID で照合して更新し、新しい施設だけ追加する。
// 判定結果・閉業の印・手入力の値は消さない（ルールは convex/osmSync.ts）。OSM から消えた施設は削除せず、件数だけ表示する。
//   node scripts/osm/sync-convex.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";

function convexRun(fn, args) {
  // Windows で CLI がまれに異常終了する（0xC0000409）ので、3 回まで送り直す
  for (let attempt = 1; ; attempt++) {
    try {
      const out = execFileSync(process.execPath, ["node_modules/convex/bin/main.js", "run", fn, JSON.stringify(args)], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
      });
      return JSON.parse(out);
    } catch (e) {
      if (attempt >= 3) throw e;
    }
  }
}

const rows = fs
  .readFileSync("data/convex/facilities.jsonl", "utf8")
  .split("\n")
  .filter(Boolean)
  .map((l) => JSON.parse(l));

const existing = convexRun("osmSync:listOsmKeys", {});
const byOsmId = new Map();
for (const f of existing) for (const o of f.osmIds) byOsmId.set(o, f._id);

const used = new Set();
const items = rows.map((data) => {
  const id = data.osmIds.map((o) => byOsmId.get(o)).find((x) => x && !used.has(x));
  if (id) used.add(id);
  return id ? { id, data } : { data };
});

let inserted = 0;
let updated = 0;
const BATCH = 40; // コマンドラインの長さ制限に収まる件数
for (let i = 0; i < items.length; i += BATCH) {
  const r = convexRun("osmSync:upsertBatch", { rows: items.slice(i, i + BATCH) });
  inserted += r.inserted;
  updated += r.updated;
  if ((i / BATCH) % 20 === 0) console.log(`${i + BATCH} / ${items.length} 件…`);
}
const gone = existing.filter((f) => !used.has(f._id)).length;
console.log(`更新 ${updated} 件・追加 ${inserted} 件。OSM に見当たらなくなった施設 ${gone} 件（削除はしていない）`);
