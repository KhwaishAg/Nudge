import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { pool } from "./db";

type Opts = { next: boolean };

export function makeAuth({ next }: Opts) {
  return betterAuth({
    database: pool(),
    secret: process.env.SESSION_SECRET || process.env.BETTER_AUTH_SECRET,
    baseURL: process.env.APP_URL || undefined,
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      autoSignIn: true,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 14,
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    // nextCookies lets server actions set the session cookie. Scripts (seed/setup) run without it.
    plugins: next ? [nextCookies()] : [],
  });
}

type AuthInstance = ReturnType<typeof makeAuth>;
const g = globalThis as unknown as { __nudgeAuth?: AuthInstance };

export function getAuth(): AuthInstance {
  if (!g.__nudgeAuth) g.__nudgeAuth = makeAuth({ next: true });
  return g.__nudgeAuth;
}
