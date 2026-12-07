import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import type { D1Database } from "@cloudflare/workers-types";
import { authSchema } from "@protonlog/d1";
import { betterAuth } from "better-auth/minimal";
import { admin } from "better-auth/plugins/admin";
import { adminAc, defaultAc, userAc } from "better-auth/plugins/admin/access";
import { steamOpenID } from "better-auth-steam";
import { drizzle } from "drizzle-orm/d1";
import { eq } from "drizzle-orm";
import { z } from "zod";

export const authCookiePrefix = "protonlog-edge";

export function appOrigin(value: string | undefined) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1")
      return null;
    return url.origin;
  } catch {
    return null;
  }
}

interface AuthBindings {
  DB: D1Database;
  APP_ORIGIN?: string;
  BETTER_AUTH_SECRET?: string;
  STEAM_WEB_API_KEY?: string;
}

export function authFor(env: AuthBindings) {
  const baseURL = appOrigin(env.APP_ORIGIN);
  if (!baseURL || !env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) return null;
  return betterAuth({
    appName: "ProtonLog",
    baseURL,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(drizzle(env.DB), { provider: "sqlite", schema: authSchema }),
    advanced: { database: { generateId: "uuid" }, cookiePrefix: authCookiePrefix },
    account: { accountLinking: { enabled: false } },
    databaseHooks: {
      user: {
        create: {
          before: async (user, context) => {
            // The Steam plugin uses this synthetic email only after verifying the callback.
            // Better Auth filters the plugin's read-only steamId from provider input.
            if (context?.path !== "/steam/callback") return;
            const steamId = /^steam_(\d{17})@steam\.invalid$/.exec(user.email)?.[1];
            if (!steamId) return false;
            return { data: { ...user, steamId } };
          },
        },
        update: {
          before: async (changes) => {
            // The plugin falls back to a synthetic name if Steam's profile API fails.
            // Keep the last good profile instead of replacing it on that sign-in.
            if (typeof changes.name === "string" && typeof changes.email === "string") {
              const steamId = /^steam_(\d{17})@steam\.invalid$/.exec(changes.email)?.[1];
              if (steamId && changes.name === `Steam User ${steamId}`) {
                const existing = await drizzle(env.DB)
                  .select({ name: authSchema.user.name, image: authSchema.user.image })
                  .from(authSchema.user)
                  .where(eq(authSchema.user.steamId, steamId))
                  .get();
                if (existing) return { data: { name: existing.name, image: existing.image } };
              }
            }
          },
        },
      },
    },
    rateLimit: { storage: "memory" },
    user: {
      additionalFields: {
        reportsMuted: { type: "boolean", required: false, defaultValue: false, input: false },
        reportsMuteExpiresAt: { type: "date", required: false, input: false },
        preferredDevice: {
          type: "string",
          required: false,
          validator: { input: z.enum(["desktop", "deck", "handheld"]).nullable() },
        },
        reducedEffects: {
          type: "boolean",
          required: false,
          defaultValue: false,
          validator: { input: z.boolean() },
        },
        includeProtondb: {
          type: "boolean",
          required: false,
          defaultValue: true,
          validator: { input: z.boolean() },
        },
        publicAuthor: {
          type: "boolean",
          required: false,
          defaultValue: true,
          validator: { input: z.boolean() },
        },
      },
    },
    session: {
      expiresIn: 30 * 24 * 3600,
      disableSessionRefresh: true,
      cookieCache: { enabled: true, maxAge: 60 },
    },
    plugins: [
      admin({
        roles: { user: userAc, moderator: defaultAc.newRole({ user: ["update"], session: [] }), admin: adminAc },
      }),
      steamOpenID({ apiKey: env.STEAM_WEB_API_KEY ?? "", overrideUserInfoOnSignIn: true }),
    ],
  });
}
