import { query } from "./_generated/server";

// 地図に出す対象施設を、地図表示に必要な項目だけ返す（数千件なので全件返して画面側で絞り込む）
export const listForMap = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("facilities")
      .withIndex("by_inTarget", (q) => q.eq("inTarget", true))
      .collect();
    return rows.map((f) => ({
      _id: f._id,
      name: f.name,
      category: f.category,
      confidence: f.confidence,
      lat: f.lat,
      lng: f.lng,
      hasManga: f.hasManga,
      hasOutlet: f.hasOutlet,
      hasParking: f.hasParking,
      hasWifi: f.hasWifi,
      hasWorkspace: f.hasWorkspace,
      hasSauna: f.hasSauna,
      hasGanbanyoku: f.hasGanbanyoku,
      hasRestaurant: f.hasRestaurant,
      isNaturalOnsen: f.isNaturalOnsen,
    }));
  },
});

// 取り込み結果の確認用：分類×確度ごとの件数
export const stats = query({
  args: {},
  handler: async (ctx) => {
    const all = await ctx.db.query("facilities").collect();
    const byCategory: Record<string, { high: number; low: number }> = {};
    for (const f of all) {
      byCategory[f.category] ??= { high: 0, low: 0 };
      byCategory[f.category][f.confidence]++;
    }
    return {
      total: all.length,
      inTarget: all.filter((f) => f.inTarget).length,
      byCategory,
    };
  },
});
