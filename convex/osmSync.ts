import { internalMutation, internalQuery } from "./_generated/server";
import { v } from "convex/values";
import { category } from "./schema";

// OSM から作った施設データを、既存のデータを消さずに反映する（scripts/osm/sync-convex.mjs から呼ぶ）
//
// - OSM 由来の項目（名前・位置・住所・Web サイトなど）は OSM の値で更新する
// - 分類は、手で直したもの（classifyReason が「手動で修正」）なら変えない
// - 営業時間・料金・設備は手入力と区別できないので、空のときだけ OSM の値で埋める
// - 自動判定（auto）・閉業の印（closure）・Google の place_id などには触らない

const MANUAL_REASON = "手動で修正";

const osmRow = v.object({
  name: v.string(),
  category,
  confidence: v.union(v.literal("high"), v.literal("low")),
  classifyReason: v.optional(v.string()),
  inTarget: v.boolean(),
  lat: v.number(),
  lng: v.number(),
  address: v.optional(v.string()),
  prefecture: v.optional(v.string()),
  website: v.optional(v.string()),
  phone: v.optional(v.string()),
  hoursText: v.optional(v.string()),
  priceText: v.optional(v.string()),
  footprint: v.optional(v.number()),
  osmIds: v.array(v.string()),
  source: v.literal("osm"),
  hasSauna: v.optional(v.boolean()),
  hasWifi: v.optional(v.boolean()),
  isNaturalOnsen: v.optional(v.boolean()),
});

// 照合用：OSM 由来の施設の id と OSM の ID 一覧
export const listOsmKeys = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("facilities").take(20000);
    return rows.filter((f) => f.source === "osm").map((f) => ({ _id: f._id, osmIds: f.osmIds }));
  },
});

export const upsertBatch = internalMutation({
  args: { rows: v.array(v.object({ id: v.optional(v.id("facilities")), data: osmRow })) },
  handler: async (ctx, { rows }) => {
    let inserted = 0;
    let updated = 0;
    for (const { id, data } of rows) {
      const cur = id ? await ctx.db.get("facilities", id) : null;
      if (!cur) {
        await ctx.db.insert("facilities", data);
        inserted++;
        continue;
      }
      const patch: Record<string, unknown> = {
        name: data.name,
        lat: data.lat,
        lng: data.lng,
        address: data.address,
        prefecture: data.prefecture,
        website: data.website,
        phone: data.phone,
        footprint: data.footprint,
        osmIds: data.osmIds,
      };
      if (cur.classifyReason !== MANUAL_REASON) {
        patch.category = data.category;
        patch.confidence = data.confidence;
        patch.classifyReason = data.classifyReason;
        patch.inTarget = data.inTarget;
      }
      for (const key of ["hoursText", "priceText", "hasSauna", "hasWifi", "isNaturalOnsen"] as const) {
        if (cur[key] === undefined && data[key] !== undefined) patch[key] = data[key];
      }
      await ctx.db.patch("facilities", cur._id, patch);
      updated++;
    }
    return { inserted, updated };
  },
});
