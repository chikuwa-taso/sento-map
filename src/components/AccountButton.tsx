"use client";

import { SignInButton, UserButton } from "@clerk/nextjs";
import { useConvexAuth } from "convex/react";
import { clerkEnabled } from "@/lib/auth";

// 画面上部のログイン／アカウントボタン。Clerk のキーが未設定なら何も出さない
export function AccountButton() {
  if (!clerkEnabled) return null;
  return <ClerkAccountButton />;
}

function ClerkAccountButton() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  if (isLoading) return <span className="size-7 shrink-0" />;
  if (isAuthenticated) return <UserButton />;
  return (
    <SignInButton mode="modal">
      <button
        type="button"
        className="shrink-0 rounded-lg border border-gray-300 px-2.5 py-1.5 text-xs font-medium hover:bg-gray-100"
      >
        ログイン
      </button>
    </SignInButton>
  );
}
