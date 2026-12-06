// 手で決めた「地図から外す施設」を Convex に反映する（何度実行してもよい）
//   node scripts/enrich/apply-exclusions.mjs
// scripts/enrich/exclusions.json の reason:
//   duplicate（重複。duplicateOf に残す方の id）/ not_public（一般向けでない・浴場でない）/ closed（閉業・休業）
import { execFileSync } from "node:child_process";
import fs from "node:fs";

function convexRun(fn, args) {
  for (let attempt = 1; ; attempt++) {
    try {
      return execFileSync(process.execPath, ["node_modules/convex/bin/main.js", "run", fn, JSON.stringify(args)], {
        encoding: "utf8",
      });
    } catch (e) {
      if (attempt >= 3) throw e; // Windows で CLI がまれに異常終了するので送り直す
    }
  }
}

const list = JSON.parse(fs.readFileSync("scripts/enrich/exclusions.json", "utf8"));
const excluded = list
  .filter((x) => x.reason !== "closed")
  .map(({ id, reason, note, duplicateOf }) => ({ id, excluded: { reason, note, ...(duplicateOf && { duplicateOf }) } }));
const closed = list
  .filter((x) => x.reason === "closed")
  .map(({ id, note }) => ({ id, closure: { note, sourceUrls: [], checkedAt: Date.now() } }));

for (let i = 0; i < excluded.length; i += 10) convexRun("enrich:saveExclusions", { items: excluded.slice(i, i + 10) });
for (let i = 0; i < closed.length; i += 10) convexRun("enrich:saveClosures", { items: closed.slice(i, i + 10) });
console.log(`地図から外す印 ${excluded.length} 件・閉業の印 ${closed.length} 件を反映しました`);
