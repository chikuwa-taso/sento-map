"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import type { ReactNode } from "react";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
const convex = url ? new ConvexReactClient(url) : null;

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  if (!convex) {
    return (
      <div className="m-6 rounded border border-amber-400 bg-amber-50 p-4 text-sm text-amber-900">
        NEXT_PUBLIC_CONVEX_URL が設定されていません。ターミナルで <code>npx convex dev</code> を実行して
        Convex の開発環境を作成してください（.env.local に自動で書き込まれます）。
      </div>
    );
  }
  return <ConvexProvider client={convex}>{children}</ConvexProvider>;
}
