"use client";

import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs } from "convex/server";
import { api } from "../../convex/_generated/api";
import type { Doc, Id } from "../../convex/_generated/dataModel";
import { ATTRIBUTES, type AttributeKey } from "@/lib/attributes";
import { CATEGORY_META, type Category } from "@/lib/categories";
import { GooglePlaceInfo, Row } from "./GooglePlaceInfo";

type Props = { id: Id<"facilities">; onClose: () => void };

// 施設の詳細。スマホでは下から出るシート、PC では右側のパネル
export function FacilityPanel({ id, onClose }: Props) {
  const facility = useQuery(api.facilities.get, { id });
  const update = useMutation(api.facilities.update);

  return (
    <aside
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-20 flex max-h-[62dvh] flex-col rounded-t-2xl bg-white text-gray-900 shadow-[0_-4px_16px_rgba(0,0,0,0.15)] sm:inset-x-auto sm:top-3 sm:right-3 sm:bottom-3 sm:max-h-none sm:w-96 sm:rounded-2xl sm:shadow-lg"
      aria-label="施設の詳細"
    >
      {facility === undefined ? (
        <p className="p-4 text-sm text-gray-500">読み込み中…</p>
      ) : facility === null ? (
        <p className="p-4 text-sm text-gray-500">施設が見つかりません。</p>
      ) : (
        <Details
          key={facility._id}
          f={facility}
          onClose={onClose}
          save={(patch) => update({ id, patch })}
        />
      )}
    </aside>
  );
}

type Patch = FunctionArgs<typeof api.facilities.update>["patch"];

function Details({ f, onClose, save }: { f: Doc<"facilities">; onClose: () => void; save: (p: Patch) => void }) {
  const meta = CATEGORY_META[f.category];
  const gmaps = `https://www.google.com/maps/search/?api=1&query=${f.lat},${f.lng}`;

  return (
    <>
      <header className="flex items-start gap-2 border-b border-gray-200 p-4 pb-3">
        <div className="min-w-0 flex-1">
          <h2 className="text-lg leading-snug font-bold break-words">{f.name}</h2>
          <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-gray-600">
            <span className="inline-block size-2.5 rounded-full" style={{ background: meta.color }} />
            {meta.label}
            {f.confidence === "low" && (
              <span className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900">分類は要確認</span>
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="閉じる"
          className="-mt-1 -mr-1 rounded-full p-2 text-gray-500 hover:bg-gray-100"
        >
          <svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M5 5l10 10M15 5L5 15" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <section>
          <h3 className="mb-2 text-xs font-semibold text-gray-500">設備・特徴</h3>
          <ul className="space-y-1.5">
            {ATTRIBUTES.map((a) => {
              // 手入力がなければ公式サイトからの自動判定を表示する（ボタンを押すと手入力として保存）
              const auto = f[a.key] === undefined ? f.auto?.attributes[a.key] : undefined;
              return (
                <li key={a.key}>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm">
                      {a.label}
                      {auto && <span className="ml-1.5 rounded bg-sky-100 px-1 py-0.5 text-[10px] text-sky-800">自動</span>}
                    </span>
                    <TriState
                      value={f[a.key] ?? auto?.value}
                      onChange={(v) => save({ [a.key]: v } as Record<AttributeKey, boolean | null>)}
                    />
                  </div>
                  {auto && (
                    <p className="mt-0.5 truncate text-[11px] text-gray-500" title={auto.evidence}>
                      「{auto.evidence}」
                      <a className="ml-1 underline" href={auto.url} target="_blank" rel="noreferrer">
                        出典
                      </a>
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="space-y-2 text-sm">
          <h3 className="text-xs font-semibold text-gray-500">基本情報</h3>
          <GooglePlaceInfo
            f={f}
            fallback={
              <>
                {f.address && <Row label="住所">{f.address}</Row>}
                {f.phone && (
                  <Row label="電話">
                    <a className="text-blue-700 underline" href={`tel:${f.phone}`}>
                      {f.phone}
                    </a>
                  </Row>
                )}
                {f.website && (
                  <Row label="Web">
                    <a className="break-all text-blue-700 underline" href={f.website} target="_blank" rel="noreferrer">
                      {f.website}
                    </a>
                  </Row>
                )}
              </>
            }
          />
          <EditableText
            label="料金"
            value={f.priceText ?? f.auto?.priceText}
            auto={!f.priceText && !!f.auto?.priceText}
            onSave={(v) => save({ priceText: v })}
          />
          <EditableText
            label="時間メモ"
            value={f.hoursText ?? f.auto?.hoursText}
            auto={!f.hoursText && !!f.auto?.hoursText}
            onSave={(v) => save({ hoursText: v })}
          />
        </section>

        <section className="space-y-2 text-sm">
          <h3 className="text-xs font-semibold text-gray-500">分類</h3>
          <select
            value={f.category}
            onChange={(e) => save({ category: e.target.value as Category })}
            className="w-full rounded-lg border border-gray-300 bg-white px-2 py-1.5"
            aria-label="分類を修正"
          >
            {(Object.keys(CATEGORY_META) as Category[]).map((c) => (
              <option key={c} value={c}>
                {CATEGORY_META[c].label}
              </option>
            ))}
          </select>
          <p className="text-xs text-gray-500">
            {f.classifyReason ? `判定理由: ${f.classifyReason}` : null}
            {f.footprint ? `（建物 約${f.footprint.toLocaleString()}㎡）` : null}
            <br />
            町の銭湯・不明・小規模温泉にすると地図から消えます。
          </p>
        </section>

        <section className="flex flex-wrap gap-2 pb-2 text-sm">
          <a
            href={gmaps}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg border border-gray-300 px-3 py-1.5 hover:bg-gray-50"
          >
            Googleマップで開く
          </a>
          {f.osmIds[0] && (
            <a
              href={`https://www.openstreetmap.org/${f.osmIds[0]}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-gray-300 px-3 py-1.5 hover:bg-gray-50"
            >
              OSMで見る
            </a>
          )}
        </section>
      </div>
    </>
  );
}

const TRI = [
  { v: true, label: "あり" },
  { v: false, label: "なし" },
  { v: null, label: "不明" },
] as const;

function TriState({ value, onChange }: { value: boolean | undefined; onChange: (v: boolean | null) => void }) {
  const current = value ?? null;
  return (
    <div className="flex overflow-hidden rounded-lg border border-gray-300 text-xs" role="radiogroup">
      {TRI.map((o) => {
        const on = current === o.v;
        return (
          <button
            key={o.label}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => !on && onChange(o.v)}
            className={
              "px-2.5 py-1 not-first:border-l not-first:border-gray-300 " +
              (on
                ? o.v === true
                  ? "bg-emerald-600 text-white"
                  : o.v === false
                    ? "bg-gray-600 text-white"
                    : "bg-gray-200 text-gray-800"
                : "bg-white text-gray-600 hover:bg-gray-50")
            }
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// クリックで編集、フォーカスが外れたら保存（Enter でも保存、Esc で取り消し）
function EditableText({
  label,
  value,
  auto = false,
  onSave,
}: {
  label: string;
  value: string | undefined;
  auto?: boolean; // 公式サイトからの自動判定の値を表示しているか
  onSave: (v: string | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft !== null && draft.trim() !== (value ?? "")) onSave(draft.trim() || null);
    setDraft(null);
  };
  return (
    <Row label={label}>
      {draft === null ? (
        <button
          type="button"
          onClick={() => setDraft(value ?? "")}
          className="w-full rounded text-left hover:bg-gray-50"
          title="クリックして編集"
        >
          {value || <span className="text-gray-400">未入力（クリックで入力）</span>}
          {auto && <span className="ml-1.5 rounded bg-sky-100 px-1 py-0.5 text-[10px] text-sky-800">自動</span>}
        </button>
      ) : (
        <input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape") setDraft(null);
          }}
          className="w-full rounded border border-gray-400 px-1.5 py-0.5"
        />
      )}
    </Row>
  );
}
