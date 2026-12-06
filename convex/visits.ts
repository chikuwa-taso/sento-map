import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { currentUserKey, requireUserKey } from "./lib/auth";

// 自分の訪問状態（行った／行きたい）の一覧。未ログインなら空
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const userId = await currentUserKey(ctx);
    if (!userId) return [];
    const rows = await ctx.db
      .query("visits")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(5000);
    return rows.map((r) => ({ facilityId: r.facilityId, status: r.status }));
  },
});

// 訪問状態を設定する。status を null にすると「未訪問」に戻す
export const set = mutation({
  args: {
    facilityId: v.id("facilities"),
    status: v.union(v.literal("visited"), v.literal("want"), v.null()),
  },
  handler: async (ctx, { facilityId, status }) => {
    const userId = await requireUserKey(ctx);
    const existing = await ctx.db
      .query("visits")
      .withIndex("by_user_facility", (q) => q.eq("userId", userId).eq("facilityId", facilityId))
      .unique();
    if (status === null) {
      if (existing) await ctx.db.delete("visits", existing._id);
    } else if (existing) {
      await ctx.db.patch("visits", existing._id, { status });
    } else {
      await ctx.db.insert("visits", { userId, facilityId, status });
    }
    return null;
  },
});
