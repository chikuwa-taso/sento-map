// 次に調査する施設をバッチごとに表示する（取りまとめ役がサブエージェントへの指示を作るときに使う）
//   node scripts/enrich/next-batches.mjs <region> <バッチ数> [1 バッチの件数=8]
// 表示した施設は data/enrich/<region>/assigned.json に「割り当て済み」として記録し、
// 2 時間以内に割り当てたものは（結果がまだ無くても）二重に割り当てない。LOCK の時刻も更新する。
import fs from "node:fs";
import path from "node:path";

const [region, count = "4", size = "8"] = process.argv.slice(2);
const N = Number(size);
const dir = path.join("data/enrich", region);
const assignedFile = path.join(dir, "assigned.json");
const queue = JSON.parse(fs.readFileSync(path.join(dir, "queue.json"), "utf8"));
const assigned = fs.existsSync(assignedFile) ? JSON.parse(fs.readFileSync(assignedFile, "utf8")) : {};
const now = Date.now();
const TTL = 2 * 60 * 60 * 1000;

const done = (q) => fs.existsSync(path.join(dir, "results", `${q.id}.json`));
const todo = queue.filter((q) => !done(q));
const inFlight = todo.filter((q) => assigned[q.id] && now - assigned[q.id] < TTL);
const free = todo.filter((q) => !(assigned[q.id] && now - assigned[q.id] < TTL));
console.log(`完了 ${queue.length - todo.length} / ${queue.length} 件（調査中 ${inFlight.length} 件、未着手 ${free.length} 件）`);

for (let b = 0; b < Number(count); b++) {
  const batch = free.slice(b * N, b * N + N);
  if (!batch.length) break;
  console.log(`--- batch ${b + 1}`);
  for (const q of batch) {
    assigned[q.id] = now;
    console.log(`- ${q.id} / ${q.name.replace(/;/g, " ")} / ${q.prefecture} / ${q.town ?? "-"} / ${q.website ?? "-"}`);
  }
}
fs.writeFileSync(assignedFile, JSON.stringify(assigned));
fs.writeFileSync(path.join(dir, "LOCK"), new Date().toISOString());
