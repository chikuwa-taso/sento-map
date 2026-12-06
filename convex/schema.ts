import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// 属性は optional boolean。未設定＝「不明」、true/false＝あり/なし
export const attributeFields = {
  hasManga: v.optional(v.boolean()),
  hasOutlet: v.optional(v.boolean()),
  hasParking: v.optional(v.boolean()),
  hasWifi: v.optional(v.boolean()),
  hasWorkspace: v.optional(v.boolean()),
  hasSauna: v.optional(v.boolean()),
  hasGanbanyoku: v.optional(v.boolean()),
  hasRestaurant: v.optional(v.boolean()),
  isNaturalOnsen: v.optional(v.boolean()),
};

// AI が公式サイトから判定した設備 1 項目。value は「あり/なし」、evidence はサイトからの引用
const autoAttribute = v.optional(v.object({ value: v.boolean(), evidence: v.string(), url: v.string() }));

// 公式サイトからの自動判定結果。手入力（トップレベルの各項目）とは分けて持ち、表示では手入力を優先する
export const autoJudgment = v.object({
  judgedAt: v.number(),
  model: v.string(),
  sourceUrls: v.array(v.string()),
  hoursText: v.optional(v.string()),
  priceText: v.optional(v.string()),
  attributes: v.object({
    hasManga: autoAttribute,
    hasOutlet: autoAttribute,
    hasParking: autoAttribute,
    hasWifi: autoAttribute,
    hasWorkspace: autoAttribute,
    hasSauna: autoAttribute,
    hasGanbanyoku: autoAttribute,
    hasRestaurant: autoAttribute,
    isNaturalOnsen: autoAttribute,
  }),
});

export const category = v.union(
  v.literal("super_sento"),
  v.literal("onsen"),
  v.literal("sauna"),
  v.literal("onsen_small"),
  v.literal("sento"),
  v.literal("unknown"),
);

export default defineSchema({
  facilities: defineTable({
    name: v.string(),
    category,
    confidence: v.union(v.literal("high"), v.literal("low")),
    classifyReason: v.optional(v.string()),
    inTarget: v.boolean(), // 地図に出す対象（スーパー銭湯・日帰り温泉・サウナ）
    lat: v.number(),
    lng: v.number(),
    address: v.optional(v.string()),
    prefecture: v.optional(v.string()),
    website: v.optional(v.string()),
    phone: v.optional(v.string()),
    hoursText: v.optional(v.string()),
    priceText: v.optional(v.string()),
    footprint: v.optional(v.number()), // 建物面積 ㎡（OSM から推定）
    osmIds: v.array(v.string()),
    // Google の規約上、保存してよいのは place_id だけ。中身は表示のたびに取得する
    googlePlaceId: v.optional(v.string()),
    googleLookupFailedAt: v.optional(v.number()), // Google 上で見つからなかった日時（しばらく再検索しない）
    auto: v.optional(autoJudgment), // 公式サイトからの自動判定
    // 閉業・休業が分かった施設。あれば地図に出さない（データは消さずに残す）
    closure: v.optional(v.object({ note: v.string(), sourceUrls: v.array(v.string()), checkedAt: v.number() })),
    // 地図から外す施設（重複・一般向けでない浴場など）。データは消さずに残す
    excluded: v.optional(
      v.object({
        reason: v.union(v.literal("duplicate"), v.literal("not_public")),
        note: v.string(),
        duplicateOf: v.optional(v.id("facilities")),
      }),
    ),
    source: v.union(v.literal("osm"), v.literal("manual")),
    ...attributeFields,
  })
    .index("by_inTarget", ["inTarget"])
    .index("by_category", ["category"]),

  // 訪問状態（記録がない＝未訪問）。userId はログインユーザーの tokenIdentifier（convex/lib/auth.ts）
  visits: defineTable({
    userId: v.string(),
    facilityId: v.id("facilities"),
    status: v.union(v.literal("visited"), v.literal("want")),
  })
    .index("by_user", ["userId"])
    .index("by_user_facility", ["userId", "facilityId"]),

  // 経路の出発地点として登録する場所（自宅・職場など）
  savedPlaces: defineTable({
    userId: v.string(),
    name: v.string(),
    lat: v.number(),
    lng: v.number(),
  }).index("by_user", ["userId"]),

  // 施設の写真（実体は Cloudflare R2、フェーズ7）
  facilityPhotos: defineTable({
    facilityId: v.id("facilities"),
    r2Key: v.string(),
    uploadedBy: v.string(),
  }).index("by_facility", ["facilityId"]),
});
