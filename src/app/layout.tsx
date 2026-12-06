import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import "./globals.css";
import { ConvexClientProvider } from "./ConvexClientProvider";
import { clerkEnabled } from "@/lib/auth";

export const metadata: Metadata = {
  title: "銭湯マップ",
  description: "スーパー銭湯・日帰り温泉・サウナの地図と訪問記録",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const app = <ConvexClientProvider>{children}</ConvexClientProvider>;
  return (
    <html lang="ja" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        {/* Clerk は Convex の外側に置く（Convex がログイン状態を Clerk から受け取る） */}
        {clerkEnabled ? <ClerkProvider>{app}</ClerkProvider> : app}
      </body>
    </html>
  );
}
