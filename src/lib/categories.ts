// 施設の分類ごとの表示名と色（地図のピン・凡例で共通に使う）
export const CATEGORY_META = {
  super_sento: { label: "スーパー銭湯", color: "#d62728" },
  onsen: { label: "日帰り温泉", color: "#ef7d1a" },
  sauna: { label: "サウナ", color: "#1f6fb4" },
  onsen_small: { label: "小規模温泉", color: "#9a9a12" },
  sento: { label: "町の銭湯", color: "#2a9a2a" },
  unknown: { label: "不明", color: "#7f7f7f" },
} as const;

export type Category = keyof typeof CATEGORY_META;

// 地図に出す分類（凡例の並び順）
export const MAP_CATEGORIES: Category[] = ["super_sento", "onsen", "sauna"];
