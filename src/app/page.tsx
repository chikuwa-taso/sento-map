"use client";

import { useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { APIProvider } from "@vis.gl/react-google-maps";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { FacilityMap, type MapFacility } from "@/components/FacilityMap";
import { FacilityPanel } from "@/components/FacilityPanel";
import { FilterBar } from "@/components/FilterBar";
import { applyFilters, DEFAULT_FILTERS, type Filters } from "@/lib/filters";

export default function Home() {
  const facilities = useQuery(api.facilities.listForMap);
  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);
  const [selectedId, setSelectedId] = useState<Id<"facilities"> | null>(null);
  const apiKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";

  const visible = useMemo(
    () => (facilities ? applyFilters(facilities, filters) : null),
    [facilities, filters],
  );
  // 選択中の施設は、編集で内容が変わっても最新のデータを指すよう ID から引き直す
  const selected = useMemo(
    () => (selectedId && facilities?.find((f) => f._id === selectedId)) || null,
    [facilities, selectedId],
  );
  const select = useMemo(
    () => (f: MapFacility | null) => setSelectedId(f?._id ?? null),
    [],
  );

  return (
    <APIProvider apiKey={apiKey} language="ja" region="JP">
      <main className="relative h-dvh w-full overflow-hidden">
        {visible ? (
          <FacilityMap
            facilities={visible}
            selected={selected}
            onSelect={select}
          />
        ) : (
          <div className="flex h-full items-center justify-center text-gray-500">
            施設データを読み込み中…
          </div>
        )}

        {/* PC では詳細パネル（右側 24rem）と重ならないよう、開いている間は右端を空ける */}
        <div
          className={
            "pointer-events-none absolute inset-x-0 top-0 z-10 p-2 sm:max-w-xl sm:p-3 " +
            (selectedId ? "sm:right-[25rem]" : "sm:right-auto")
          }
        >
          <FilterBar
            filters={filters}
            onChange={setFilters}
            shown={visible?.length ?? null}
            total={facilities?.length ?? null}
          />
        </div>

        {selectedId && (
          <FacilityPanel id={selectedId} onClose={() => setSelectedId(null)} />
        )}

        {!apiKey && (
          <p className="absolute inset-x-3 bottom-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 shadow">
            Google Maps の API キーが未設定です。.env.local に
            NEXT_PUBLIC_GOOGLE_MAPS_API_KEY を設定してください。
          </p>
        )}
      </main>
    </APIProvider>
  );
}
