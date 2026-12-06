import type { QueryCtx } from "../_generated/server";

// ログイン中のユーザーを識別する文字列（Clerk のユーザーごとに一意）。未ログインなら null
export async function currentUserKey(ctx: QueryCtx): Promise<string | null> {
  const identity = await ctx.auth.getUserIdentity();
  return identity?.tokenIdentifier ?? null;
}

// ログインしていなければエラーにする（書き込み系の関数の先頭で呼ぶ）
export async function requireUserKey(ctx: QueryCtx): Promise<string> {
  const key = await currentUserKey(ctx);
  if (!key) throw new Error("ログインが必要です");
  return key;
}
