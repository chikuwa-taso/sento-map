"use client";

import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { FacilityMap } from "@/components/FacilityMap";
import { CATEGORY_META, MAP_CATEGORIES } from "@/lib/categories";

export default function Home() {
  const facilities = useQuery(api.facilities.listForMap);
  const hasKey = Boolean(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);

  return (
    <main className="relative h-dvh w-full">
      {facilities ? (
        <FacilityMap facilities={facilities} />
      ) : (
        <div className="flex h-full items-center justify-center text-gray-500">施設データを読み込み中…</div>
      )}

      <header className="pointer-events-none absolute inset-x-0 top-0 flex flex-wrap items-start justify-between gap-2 p-3">
        <div className="pointer-events-auto rounded-lg bg-white/95 px-3 py-2 text-gray-900 shadow">
          <h1 className="text-base font-bold">銭湯マップ</h1>
          <p className="text-xs text-gray-600">
            {facilities ? `${facilities.length.toLocaleString()} 件` : "…"}
          </p>
        </div>
        <ul className="pointer-events-auto space-y-1 rounded-lg bg-white/95 px-3 py-2 text-xs text-gray-900 shadow">
          {MAP_CATEGORIES.map((c) => (
            <li key={c} className="flex items-center gap-2">
              <span className="inline-block size-3 rounded-full" style={{ background: CATEGORY_META[c].color }} />
              {CATEGORY_META[c].label}
            </li>
          ))}
          <li className="flex items-center gap-2 text-gray-600">
            <span className="inline-block size-3 rounded-full border-2 border-gray-500 bg-white" />
            分類は要確認
          </li>
        </ul>
      </header>

      {!hasKey && (
        <p className="absolute inset-x-3 bottom-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow">
          Google Maps の API キーが未設定のため、開発用の表示になっています。.env.local に
          NEXT_PUBLIC_GOOGLE_MAPS_API_KEY を設定してください。
        </p>
      )}
    </main>
  );
}
