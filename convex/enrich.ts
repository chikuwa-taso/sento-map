import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { autoJudgment } from "./schema";

// 公式サイトからの自動判定（scripts/enrich）専用。CLI の `npx convex run` から呼ぶ内部関数

// 判定の対象候補：地図に出す施設のうち、公式サイトの URL が分かっていてまだ判定していないもの
export const listJudgeCandidates = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("facilities")
      .withIndex("by_inTarget", (q) => q.eq("inTarget", true))
      .take(10000);
    return rows
      .filter((f) => f.website && !f.auto)
      .map((f) => ({
        _id: f._id,
        name: f.name,
        category: f.category,
        prefecture: f.prefecture ?? null,
        address: f.address ?? null,
        website: f.website!,
      }));
  },
});

// 地域ごとの判定用：地図に出す施設すべての位置と基本項目（判定済みかどうかも返す）
export const listAllTargets = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("facilities")
      .withIndex("by_inTarget", (q) => q.eq("inTarget", true))
      .take(10000);
    return rows.map((f) => ({
      _id: f._id,
      name: f.name,
      category: f.category,
      confidence: f.confidence,
      lat: f.lat,
      lng: f.lng,
      prefecture: f.prefecture ?? null,
      address: f.address ?? null,
      website: f.website ?? null,
      judged: Boolean(f.auto),
    }));
  },
});

// 閉業・休業の印を付ける（地図に出さなくなる）。closure を null にすると印を外す
export const saveClosures = internalMutation({
  args: {
    items: v.array(
      v.object({
        id: v.id("facilities"),
        closure: v.union(
          v.object({ note: v.string(), sourceUrls: v.array(v.string()), checkedAt: v.number() }),
          v.null(),
        ),
      }),
    ),
  },
  handler: async (ctx, { items }) => {
    for (const { id, closure } of items) {
      await ctx.db.patch("facilities", id, { closure: closure ?? undefined });
    }
    return items.length;
  },
});

// 重複・一般向けでない浴場などを地図から外す印を付ける。excluded を null にすると印を外す
export const saveExclusions = internalMutation({
  args: {
    items: v.array(
      v.object({
        id: v.id("facilities"),
        excluded: v.union(
          v.object({
            reason: v.union(v.literal("duplicate"), v.literal("not_public")),
            note: v.string(),
            duplicateOf: v.optional(v.id("facilities")),
          }),
          v.null(),
        ),
      }),
    ),
  },
  handler: async (ctx, { items }) => {
    for (const { id, excluded } of items) {
      await ctx.db.patch("facilities", id, { excluded: excluded ?? undefined });
    }
    return items.length;
  },
});

// 判定結果を保存する。手入力の値（トップレベルの各項目）には触らない
export const saveJudgments = internalMutation({
  args: { items: v.array(v.object({ id: v.id("facilities"), auto: autoJudgment })) },
  handler: async (ctx, { items }) => {
    for (const { id, auto } of items) {
      await ctx.db.patch("facilities", id, { auto });
    }
    return items.length;
  },
});
