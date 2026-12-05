"use client";

import { useEffect, useState } from "react";
import { APIProvider, InfoWindow, Map, useMap, useMapsLibrary } from "@vis.gl/react-google-maps";
import { MarkerClusterer } from "@googlemaps/markerclusterer";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../../convex/_generated/api";
import { CATEGORY_META } from "@/lib/categories";

export type MapFacility = FunctionReturnType<typeof api.facilities.listForMap>[number];

const API_KEY = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";
// 高度なマーカーには Map ID が必要。未設定の間は Google が用意している開発用 ID を使う
const MAP_ID = process.env.NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID";
const JAPAN_CENTER = { lat: 36.2, lng: 138.25 };

export function FacilityMap({ facilities }: { facilities: MapFacility[] }) {
  const [selected, setSelected] = useState<MapFacility | null>(null);

  return (
    <APIProvider apiKey={API_KEY} language="ja" region="JP">
      <Map
        className="h-full w-full"
        mapId={MAP_ID}
        defaultCenter={JAPAN_CENTER}
        defaultZoom={5}
        minZoom={4}
        gestureHandling="greedy"
        disableDefaultUI
        zoomControl
        clickableIcons={false}
        onClick={() => setSelected(null)}
      >
        <ClusteredMarkers facilities={facilities} onSelect={setSelected} />
        {selected && (
          <InfoWindow
            position={{ lat: selected.lat, lng: selected.lng }}
            pixelOffset={[0, -30]}
            onCloseClick={() => setSelected(null)}
            headerContent={<span className="font-semibold text-gray-900">{selected.name}</span>}
          >
            <p className="text-sm text-gray-800">
              {CATEGORY_META[selected.category].label}
              {selected.confidence === "low" && <span className="text-gray-500">（分類は要確認）</span>}
            </p>
          </InfoWindow>
        )}
      </Map>
    </APIProvider>
  );
}

// まとめ表示の丸。分類の色と混同しないよう、件数に関係なく濃いグレー 1 色にする
function renderCluster({ count, position }: { count: number; position: google.maps.LatLng }) {
  const size = count < 10 ? 30 : count < 100 ? 38 : 46;
  const el = document.createElement("div");
  el.textContent = String(count);
  el.style.cssText =
    `width:${size}px;height:${size}px;border-radius:50%;background:rgba(55,65,81,.88);color:#fff;` +
    "display:flex;align-items:center;justify-content:center;font:600 12px system-ui,sans-serif;" +
    "border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.35);transform:translateY(50%)";
  return new google.maps.marker.AdvancedMarkerElement({
    position,
    content: el,
    title: `${count} 件`,
    zIndex: 1000 + count,
  });
}

// 数千件のピンを React コンポーネントにせず、マーカーを直接作ってクラスタリングに渡す
function ClusteredMarkers({
  facilities,
  onSelect,
}: {
  facilities: MapFacility[];
  onSelect: (f: MapFacility) => void;
}) {
  const map = useMap();
  const markerLib = useMapsLibrary("marker");
  // クラスタラーの作成と破棄を同じ effect で行う
  // （StrictMode の再マウントで地図から外れたままにならないように。施設データが変わったときも作り直す）
  useEffect(() => {
    if (!map || !markerLib) return;
    const markers = facilities.map((f) => {
      const { color } = CATEGORY_META[f.category];
      const confident = f.confidence === "high";
      const pin = new markerLib.PinElement({
        background: confident ? color : "#ffffff",
        borderColor: color,
        glyphColor: confident ? "#ffffff" : color,
        scale: 0.9,
      });
      const marker = new markerLib.AdvancedMarkerElement({
        position: { lat: f.lat, lng: f.lng },
        content: pin.element,
        title: f.name,
      });
      marker.addListener("click", () => onSelect(f));
      return marker;
    });
    const clusterer = new MarkerClusterer({ map, markers, renderer: { render: renderCluster } });
    return () => {
      clusterer.clearMarkers();
      clusterer.setMap(null);
    };
  }, [map, markerLib, facilities, onSelect]);

  return null;
}
