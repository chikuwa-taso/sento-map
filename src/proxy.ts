// Clerk のリクエスト処理（Next.js 16 では middleware.ts ではなく proxy.ts）。
// どのページもログインなしで閲覧できる。書き込みは Convex 側でログインを確かめる
import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";

const clerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY && process.env.CLERK_SECRET_KEY);

// キー未設定のあいだは Clerk を通さない（ログイン機能なしで動かす）
export default clerkConfigured ? clerkMiddleware() : () => NextResponse.next();

export const config = {
  matcher: [
    // Next.js の内部ファイルと静的ファイルは除く
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // API ルートでは常に動かす
    "/(api|trpc)(.*)",
  ],
};
