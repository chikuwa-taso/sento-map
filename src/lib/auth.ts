// Clerk のキーが設定されているか（未設定ならログイン機能を出さずに閲覧だけで動かす）
export const clerkEnabled = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);
