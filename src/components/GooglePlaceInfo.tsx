"use client";

import { useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { useMapsLibrary } from "@vis.gl/react-google-maps";
import { api } from "../../convex/_generated/api";
import type { Doc } from "../../convex/_generated/dataModel";

// Google の規約上、place_id 以外は保存できない。開いている間だけメモリに持つ
type PlaceInfo = {
  name: string | null;
  status: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  hours: string[];
  rating: number | null;
  ratingCount: number | null;
  mapsUrl: string | null;
  parking: "free" | "paid" | "none" | null;
};

const DETAIL_FIELDS = [
  "displayName",
  "businessStatus",
  "formattedAddress",
  "nationalPhoneNumber",
  "websiteURI",
  "regularOpeningHours",
  "rating",
  "userRatingCount",
  "googleMapsURI",
  "parkingOptions",
];
const RETRY_AFTER_MS = 30 * 24 * 60 * 60 * 1000; // 見つからなかった施設は 30 日間は探し直さない
const MATCH_RADIUS_M = 400; // 地図上の位置からこの距離以内にある同名の施設だけを同じ施設とみなす

const cache = new Map<string, PlaceInfo>();

function distanceM(a: google.maps.LatLngLiteral, b: google.maps.LatLngLiteral) {
  const rad = Math.PI / 180;
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad);
  const y = (b.lat - a.lat) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

// 施設名と位置で Google 上の施設を探し、近いものの place_id を返す
async function findPlaceId(lib: google.maps.PlacesLibrary, f: Doc<"facilities">) {
  const here = { lat: f.lat, lng: f.lng };
  const { places } = await lib.Place.searchByText({
    textQuery: f.name,
    fields: ["id", "location"],
    locationBias: { center: here, radius: 1000 },
    maxResultCount: 5,
    language: "ja",
    region: "jp",
  });
  const near = places
    .filter((p) => p.location)
    .map((p) => ({ id: p.id, d: distanceM(here, p.location!.toJSON()) }))
    .filter((p) => p.d <= MATCH_RADIUS_M)
    .sort((a, b) => a.d - b.d);
  return near[0]?.id ?? null;
}

async function fetchDetails(lib: google.maps.PlacesLibrary, placeId: string): Promise<PlaceInfo> {
  const hit = cache.get(placeId);
  if (hit) return hit;
  const { place: p } = await new lib.Place({ id: placeId, requestedLanguage: "ja" }).fetchFields({
    fields: DETAIL_FIELDS,
  });
  const po = p.parkingOptions;
  const parking = !po
    ? null
    : po.hasFreeParkingLot || po.hasFreeGarageParking
      ? "free"
      : po.hasPaidParkingLot || po.hasPaidGarageParking || po.hasValetParking
        ? "paid"
        : po.hasFreeParkingLot === false && po.hasPaidParkingLot === false
          ? "none"
          : null;
  const info: PlaceInfo = {
    name: p.displayName ?? null,
    status: p.businessStatus ?? null,
    address: p.formattedAddress?.replace(/^日本、\s*/, "") ?? null,
    phone: p.nationalPhoneNumber ?? null,
    website: p.websiteURI ?? null,
    hours: p.regularOpeningHours?.weekdayDescriptions ?? [],
    rating: p.rating ?? null,
    ratingCount: p.userRatingCount ?? null,
    mapsUrl: p.googleMapsURI ?? null,
    parking,
  };
  cache.set(placeId, info);
  return info;
}

type Loaded = { key: string; info: PlaceInfo } | { key: string; error: string };

// 詳細パネルの基本情報。Google で見つからないときは fallback（OSM の情報）を出す
export function GooglePlaceInfo({ f, fallback }: { f: Doc<"facilities">; fallback: React.ReactNode }) {
  const lib = useMapsLibrary("places");
  const setPlace = useMutation(api.facilities.setGooglePlace);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [openedAt] = useState(() => Date.now());

  const recentlyNotFound =
    !f.googlePlaceId && f.googleLookupFailedAt !== undefined && openedAt - f.googleLookupFailedAt < RETRY_AFTER_MS;
  const key = `${f._id}:${f.googlePlaceId ?? ""}`;

  useEffect(() => {
    if (!lib || recentlyNotFound) return;
    let cancelled = false;
    const fail = (e: unknown) => {
      if (!cancelled) setLoaded({ key, error: e instanceof Error ? e.message : String(e) });
    };
    if (!f.googlePlaceId) {
      // 初回だけ施設を探して place_id を保存する。保存すると f が更新され、この effect が詳細取得でもう一度走る
      findPlaceId(lib, f)
        .then((placeId) => setPlace({ id: f._id, placeId }))
        .catch(fail);
    } else {
      fetchDetails(lib, f.googlePlaceId)
        .then((info) => !cancelled && setLoaded({ key, info }))
        .catch(fail);
    }
    return () => {
      cancelled = true;
    };
  }, [lib, f, key, recentlyNotFound, setPlace]);

  if (recentlyNotFound) return <>{fallback}</>;
  const current = loaded?.key === key ? loaded : null;
  if (!current) return <p className="text-gray-400">Google マップの情報を取得中…</p>;
  if ("error" in current) {
    return (
      <>
        <p className="text-xs text-amber-800" title={current.error}>
          Google マップの情報を取得できませんでした（Places API が有効か確認してください）
        </p>
        {fallback}
      </>
    );
  }

  const g = current.info;
  const today = g.hours.length === 7 ? g.hours[(new Date().getDay() + 6) % 7] : null; // weekdayDescriptions は月曜始まり
  return (
    <div className="space-y-2">
      {g.status === "CLOSED_PERMANENTLY" && (
        <p className="rounded bg-red-100 px-2 py-1 text-xs font-semibold text-red-800">Google 上では閉業となっています</p>
      )}
      {g.status === "CLOSED_TEMPORARILY" && (
        <p className="rounded bg-amber-100 px-2 py-1 text-xs font-semibold text-amber-900">Google 上では臨時休業中です</p>
      )}
      {g.rating !== null && (
        <Row label="評価">
          <span className="text-amber-600">★</span> {g.rating.toFixed(1)}
          {g.ratingCount !== null && <span className="text-gray-500">（{g.ratingCount.toLocaleString()} 件）</span>}
        </Row>
      )}
      {g.hours.length > 0 && (
        <Row label="営業時間">
          <details>
            <summary className="cursor-pointer">{today ?? "曜日ごとの営業時間"}</summary>
            <ul className="mt-1 space-y-0.5 text-gray-700">
              {g.hours.map((h) => (
                <li key={h}>{h}</li>
              ))}
            </ul>
          </details>
        </Row>
      )}
      {g.parking && (
        <Row label="駐車場">{g.parking === "free" ? "あり（無料）" : g.parking === "paid" ? "あり（有料）" : "なし"}</Row>
      )}
      {g.address && <Row label="住所">{g.address}</Row>}
      {g.phone && (
        <Row label="電話">
          <a className="text-blue-700 underline" href={`tel:${g.phone}`}>
            {g.phone}
          </a>
        </Row>
      )}
      {g.website && (
        <Row label="Web">
          <a className="break-all text-blue-700 underline" href={g.website} target="_blank" rel="noreferrer">
            {g.website}
          </a>
        </Row>
      )}
      <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-gray-500">
        <span>
          出典: Google マップ
          {g.name && g.name !== f.name && `（「${g.name}」）`}
        </span>
        {g.mapsUrl && (
          <a className="underline" href={g.mapsUrl} target="_blank" rel="noreferrer">
            口コミを見る
          </a>
        )}
        <button
          type="button"
          className="underline"
          onClick={() => setPlace({ id: f._id, placeId: null })}
          title="Google 上の別の施設と結びついているときに解除します"
        >
          別の施設なら解除
        </button>
      </p>
    </div>
  );
}

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="w-16 shrink-0 text-gray-500">{label}</span>
      <span className="min-w-0 flex-1">{children}</span>
    </div>
  );
}
