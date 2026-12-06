import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { category } from "./schema";
import { currentUserKey, requireUserKey } from "./lib/auth";

const TARGET_CATEGORIES = new Set(["super_sento", "onsen", "sauna"]);

// 地図に出す対象施設を、地図表示と絞り込みに必要な項目だけ返す（数千件なので全件返して画面側で絞り込む）
export const listForMap = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("facilities")
      .withIndex("by_inTarget", (q) => q.eq("inTarget", true))
      .collect();
    // 閉業・休業が分かっている施設と、重複などで外した施設は出さない
    return rows.filter((f) => !f.closure && !f.excluded).map((f) => {
      // 絞り込みは「手入力 → 公式サイトからの自動判定」の順で決まった値を使う
      const a = f.auto?.attributes;
      return {
        _id: f._id,
        name: f.name,
        category: f.category,
        confidence: f.confidence,
        lat: f.lat,
        lng: f.lng,
        hasManga: f.hasManga ?? a?.hasManga?.value,
        hasOutlet: f.hasOutlet ?? a?.hasOutlet?.value,
        hasParking: f.hasParking ?? a?.hasParking?.value,
        hasWifi: f.hasWifi ?? a?.hasWifi?.value,
        hasWorkspace: f.hasWorkspace ?? a?.hasWorkspace?.value,
        hasSauna: f.hasSauna ?? a?.hasSauna?.value,
        hasGanbanyoku: f.hasGanbanyoku ?? a?.hasGanbanyoku?.value,
        hasRestaurant: f.hasRestaurant ?? a?.hasRestaurant?.value,
        isNaturalOnsen: f.isNaturalOnsen ?? a?.isNaturalOnsen?.value,
      };
    });
  },
});

// 詳細パネル用：施設 1 件の全項目
export const get = query({
  args: { id: v.id("facilities") },
  handler: async (ctx, { id }) => {
    return await ctx.db.get(id);
  },
});

// 属性は true/false で設定、null で「不明」に戻す
const triState = v.optional(v.union(v.boolean(), v.null()));
const optText = v.optional(v.union(v.string(), v.null()));

// 詳細パネルからの編集（ログイン必須）。分類を手で直したら確度は high にし、地図に出すかどうかも分類から決め直す
export const update = mutation({
  args: {
    id: v.id("facilities"),
    patch: v.object({
      category: v.optional(category),
      hoursText: optText,
      priceText: optText,
      hasManga: triState,
      hasOutlet: triState,
      hasParking: triState,
      hasWifi: triState,
      hasWorkspace: triState,
      hasSauna: triState,
      hasGanbanyoku: triState,
      hasRestaurant: triState,
      isNaturalOnsen: triState,
    }),
  },
  handler: async (ctx, { id, patch }) => {
    await requireUserKey(ctx);
    const fields: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(patch)) {
      if (value === undefined) continue;
      // null と空文字はフィールドを消して「不明」に戻す
      fields[key] = value === null || value === "" ? undefined : typeof value === "string" ? value.trim() : value;
    }
    if (patch.category) {
      fields.confidence = "high";
      fields.classifyReason = "手動で修正";
      fields.inTarget = TARGET_CATEGORIES.has(patch.category);
    }
    await ctx.db.patch("facilities", id, fields);
    return null;
  },
});

// 詳細パネルで Google 上の施設を探した結果を記録する（place_id のみ保存。見つからなければ日時だけ残す）
// 未ログインのときは何もしない（閲覧だけの人の操作でデータが書き換わらないように）
export const setGooglePlace = mutation({
  args: { id: v.id("facilities"), placeId: v.union(v.string(), v.null()) },
  handler: async (ctx, { id, placeId }) => {
    if (!(await currentUserKey(ctx))) return null;
    await ctx.db.patch(
      "facilities",
      id,
      placeId
        ? { googlePlaceId: placeId, googleLookupFailedAt: undefined }
        : { googlePlaceId: undefined, googleLookupFailedAt: Date.now() },
    );
    return null;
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
      judged: all.filter((f) => f.auto).length,
      closed: all.filter((f) => f.closure).length,
      excluded: all.filter((f) => f.excluded).length,
      googleLinked: all.filter((f) => f.googlePlaceId).length,
      manuallyClassified: all.filter((f) => f.classifyReason === "手動で修正").length,
      byCategory,
    };
  },
});
