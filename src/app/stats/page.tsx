"use client";

import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";

const LABELS: Record<string, string> = {
  super_sento: "スーパー銭湯",
  onsen: "日帰り温泉",
  sauna: "サウナ",
  onsen_small: "小規模温泉（共同浴場など）",
  sento: "町の銭湯",
  unknown: "不明",
};

// フェーズ2の確認用ページ：Convex に取り込んだ施設の件数を表示する（フェーズ3で地図に置き換える）
export default function StatsPage() {
  const stats = useQuery(api.facilities.stats);

  return (
    <main className="mx-auto w-full max-w-xl p-4 sm:p-8">
      <h1 className="text-2xl font-bold">取り込みデータの件数</h1>
      <p className="mt-1 text-sm text-gray-600">Convex に取り込んだ施設データの件数</p>

      {stats === undefined ? (
        <p className="mt-6 text-gray-500">読み込み中…</p>
      ) : stats.total === 0 ? (
        <p className="mt-6 rounded bg-amber-50 p-3 text-sm text-amber-900">
          まだ施設データがありません。<code>npx convex import --table facilities --replace data/convex/facilities.jsonl</code>{" "}
          を実行してください。
        </p>
      ) : (
        <>
          <dl className="mt-6 grid grid-cols-2 gap-3">
            <div className="rounded border p-3">
              <dt className="text-xs text-gray-500">全施設</dt>
              <dd className="text-2xl font-semibold tabular-nums">{stats.total.toLocaleString()}</dd>
            </div>
            <div className="rounded border p-3">
              <dt className="text-xs text-gray-500">地図に出す対象</dt>
              <dd className="text-2xl font-semibold tabular-nums">{stats.inTarget.toLocaleString()}</dd>
            </div>
          </dl>
          <table className="mt-6 w-full text-sm">
            <thead>
              <tr className="border-b text-left text-gray-500">
                <th className="py-2 font-normal">分類</th>
                <th className="py-2 text-right font-normal">自信あり</th>
                <th className="py-2 text-right font-normal">要確認</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(stats.byCategory).map(([cat, c]) => (
                <tr key={cat} className="border-b">
                  <td className="py-2">{LABELS[cat] ?? cat}</td>
                  <td className="py-2 text-right tabular-nums">{c.high.toLocaleString()}</td>
                  <td className="py-2 text-right tabular-nums">{c.low.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </main>
  );
}
