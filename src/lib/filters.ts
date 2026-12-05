import type { AttributeKey } from "./attributes";
import { MAP_CATEGORIES, type Category } from "./categories";

export type Filters = {
  categories: Category[]; // 表示する分類
  includeLowConfidence: boolean; // 分類が要確認の施設も出すか
  attributes: AttributeKey[]; // 「あり」で絞り込む設備（すべて満たすもの）
  query: string; // 施設名の部分一致
};

export const DEFAULT_FILTERS: Filters = {
  categories: [...MAP_CATEGORIES],
  includeLowConfidence: true,
  attributes: [],
  query: "",
};

type Filterable = {
  name: string;
  category: Category;
  confidence: "high" | "low";
} & Partial<Record<AttributeKey, boolean>>;

export function applyFilters<T extends Filterable>(items: T[], f: Filters): T[] {
  const q = f.query.trim().normalize("NFKC").toLowerCase();
  return items.filter(
    (x) =>
      f.categories.includes(x.category) &&
      (f.includeLowConfidence || x.confidence === "high") &&
      f.attributes.every((a) => x[a] === true) &&
      (!q || x.name.normalize("NFKC").toLowerCase().includes(q)),
  );
}

export function toggle<T>(list: T[], item: T): T[] {
  return list.includes(item) ? list.filter((x) => x !== item) : [...list, item];
}
