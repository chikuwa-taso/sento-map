// 施設の設備・特徴（あり／なし／不明の 3 状態）。並び順は絞り込みチップと詳細パネルで共通
export const ATTRIBUTES = [
  { key: "hasManga", label: "漫画" },
  { key: "hasOutlet", label: "コンセント" },
  { key: "hasParking", label: "駐車場" },
  { key: "hasWifi", label: "Wi-Fi" },
  { key: "hasWorkspace", label: "作業スペース" },
  { key: "hasSauna", label: "サウナ" },
  { key: "hasGanbanyoku", label: "岩盤浴" },
  { key: "hasRestaurant", label: "食事処" },
  { key: "isNaturalOnsen", label: "天然温泉" },
] as const;

export type AttributeKey = (typeof ATTRIBUTES)[number]["key"];
