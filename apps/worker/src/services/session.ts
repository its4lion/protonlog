import { authCookiePrefix, authFor } from "@protonlog/auth";
import { user as users } from "@protonlog/d1";
import { storedValue } from "@protonlog/d1/sqlite";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import type { Context } from "hono";
import type { App } from "../env";

export const userFields = {
  id: users.id,
  steam_id: users.steamId,
  display_name: sql<string>`${users.name}`.as("display_name"),
  role: users.role,
  banned: storedValue<number>(users.banned),
  ban_expires: storedValue<number | null>(users.banExpires),
  reports_muted: storedValue<number | null>(users.reportsMuted),
  reports_mute_expires_at: storedValue<number | null>(users.reportsMuteExpiresAt),
  public_author: storedValue<number>(users.publicAuthor),
};
export const profileFields = {
  ...userFields,
  avatar: users.image,
};

export async function viewer(c: Context<App>, _fresh = false) {
  if (!c.req.header("cookie")?.includes(`${authCookiePrefix}.`)) return null;
  const auth = authFor(c.env);
  const result = await auth?.api.getSession({
    headers: c.req.raw.headers,
    query: { disableCookieCache: true },
    returnHeaders: true,
  });
  const session = result?.response;
  if (!session) return null;
  for (const cookie of result.headers.getSetCookie()) c.header("set-cookie", cookie, { append: true });
  const user = await drizzle(c.env.DB)
    .select(profileFields)
    .from(users)
    .where(eq(users.id, session.user.id))
    .get();
  return user && (!user.banned || (user.ban_expires && user.ban_expires <= Date.now()))
    ? {
        ...user,
        reports_muted: Number(
          Boolean(
            user.reports_muted && (!user.reports_mute_expires_at || user.reports_mute_expires_at > Date.now()),
          ),
        ),
        preferred_device: session.user.preferredDevice ?? null,
        reduced_effects: Number(session.user.reducedEffects ?? false),
        include_protondb: Number(session.user.includeProtondb ?? true),
      }
    : null;
}
