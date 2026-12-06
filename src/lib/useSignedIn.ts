"use client";

import { useConvexAuth } from "convex/react";
import { clerkEnabled } from "./auth";

// ログインしているか。Clerk 未設定のときは常に false（useConvexAuth は認証プロバイダーがないと使えない）
function useSignedInWithClerk() {
  return useConvexAuth().isAuthenticated;
}
const useSignedOut = () => false;

export const useSignedIn = clerkEnabled ? useSignedInWithClerk : useSignedOut;
