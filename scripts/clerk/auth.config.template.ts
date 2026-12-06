// Clerk の設定が済んだら convex/auth.config.ts にコピーして使う（CLERK_JWT_ISSUER_DOMAIN を Convex に設定してから）
export default { providers: [{ domain: process.env.CLERK_JWT_ISSUER_DOMAIN, applicationID: "convex" }] };
