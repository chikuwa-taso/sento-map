"use client";

import { ATTRIBUTES } from "@/lib/attributes";
import { AccountButton } from "./AccountButton";
import { CATEGORY_META, MAP_CATEGORIES } from "@/lib/categories";
import { DEFAULT_FILTERS, toggle, type Filters } from "@/lib/filters";

type Props = {
  filters: Filters;
  onChange: (f: Filters) => void;
  shown: number | null;
  total: number | null;
};

export function FilterBar({ filters, onChange, shown, total }: Props) {
  const set = (patch: Partial<Filters>) => onChange({ ...filters, ...patch });
  const isDefault = JSON.stringify(filters) === JSON.stringify(DEFAULT_FILTERS);

  return (
    <div className="pointer-events-auto rounded-xl bg-white/95 p-2 text-gray-900 shadow-md backdrop-blur sm:p-3">
      <div className="flex items-center gap-2">
        <h1 className="shrink-0 text-base font-bold">銭湯マップ</h1>
        <input
          type="search"
          value={filters.query}
          onChange={(e) => set({ query: e.target.value })}
          placeholder="施設名で検索"
          aria-label="施設名で検索"
          className="min-w-0 flex-1 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-sm outline-none focus:border-gray-500"
        />
        <span className="shrink-0 text-xs tabular-nums text-gray-600">
          {shown === null ? "…" : `${shown.toLocaleString()} / ${total?.toLocaleString()} 件`}
        </span>
        <AccountButton />
      </div>

      <div className="-mx-2 mt-2 flex gap-1.5 overflow-x-auto px-2 pb-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
        {MAP_CATEGORIES.map((c) => (
          <Chip
            key={c}
            on={filters.categories.includes(c)}
            onClick={() => set({ categories: toggle(filters.categories, c) })}
          >
            <span className="inline-block size-2.5 rounded-full" style={{ background: CATEGORY_META[c].color }} />
            {CATEGORY_META[c].label}
          </Chip>
        ))}
        <Chip
          on={filters.includeLowConfidence}
          onClick={() => set({ includeLowConfidence: !filters.includeLowConfidence })}
          title="分類が自動判定で確定していない施設（白抜きのピン）も表示する"
        >
          <span className="inline-block size-2.5 rounded-full border-2 border-gray-500 bg-white" />
          要確認も表示
        </Chip>
        <span className="mx-0.5 w-px shrink-0 self-stretch bg-gray-300" aria-hidden />
        {ATTRIBUTES.map((a) => (
          <Chip
            key={a.key}
            on={filters.attributes.includes(a.key)}
            onClick={() => set({ attributes: toggle(filters.attributes, a.key) })}
            title={`${a.label}「あり」の施設だけを表示`}
          >
            {a.label}
          </Chip>
        ))}
        {!isDefault && (
          <button
            type="button"
            onClick={() => onChange(DEFAULT_FILTERS)}
            className="shrink-0 px-2 text-xs text-gray-600 underline underline-offset-2"
          >
            リセット
          </button>
        )}
      </div>
    </div>
  );
}

function Chip({
  on,
  onClick,
  title,
  children,
}: {
  on: boolean;
  onClick: () => void;
  title?: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={on}
      className={
        "flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors " +
        (on ? "border-gray-800 bg-gray-800 text-white" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-100")
      }
    >
      {children}
    </button>
  );
}
