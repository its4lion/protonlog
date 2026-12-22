import { Hono } from "hono";
import type { App } from "./env";
import { accountRoutes } from "./routes/account";
import { authRoutes } from "./routes/auth";
import { catalogRoutes } from "./routes/catalog";
import { moderationRoutes } from "./routes/moderation";
import { publicRoutes } from "./routes/public";
import { reportsRoutes } from "./routes/reports";
import { seoRoutes } from "./routes/seo";
import { bumpContentVersion, cacheable, cacheTtl, getContentVersion, publicCacheKey } from "./services/cache";
import { syncSteamPlatforms } from "./services/steam-platforms";
import { expireRatings } from "./services/rating";
import { appOrigin, authCookiePrefix } from "@protonlog/auth";
import { viewer } from "./services/session";

const app = new Hono<App>();
app.use("*", async (c, next) => {
  await next();
  // Responses returned by some runtimes are immutable; copy before adding headers.
  c.res = new Response(c.res.body, c.res);
  const headers = c.res.headers;
  const set = (name: string, value: string) => {
    if (!headers.has(name)) headers.set(name, value);
  };
  set("x-content-type-options", "nosniff");
  set("x-frame-options", "DENY");
  set("referrer-policy", "strict-origin-when-cross-origin");
  set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  // Keep the inline theme-script hash in sync with apps/web/index.html.
  set(
    "content-security-policy",
    "default-src 'self'; script-src 'self' 'sha256-A1D4FuD7CTlQohQbJ6cHkEjbnhWTLDFGG7OR448PW3c='; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'",
  );
  if (new URL(c.req.url).protocol === "https:")
    set("strict-transport-security", "max-age=31536000; includeSubDomains");
});
app.use("/api/*", async (c, next) => {
  const url = new URL(c.req.url);
  // Hono routes on the decoded path; classify limits/personalization the same
  // way so percent-encoded segments cannot select a weaker bucket.
  const path = c.req.path;
  const key = c.req.header("CF-Connecting-IP") ?? "unknown";
  // Steam auth has side effects / outbound requests, so it uses the write limiter
  // even on GET. Game metadata refreshes stay on the read bucket to avoid making
  // normal game-page browsing share the 20/min write limit.
  const steamWrite = path === "/api/steam/login" || path.startsWith("/api/auth/steam/");
  const limiter = path.startsWith("/api/v1/")
    ? c.env.PUBLIC_API_LIMIT
    : c.req.method === "GET" && !steamWrite
      ? c.env.READ_LIMIT
      : c.env.WRITE_LIMIT;
  if (limiter && !(await limiter.limit({ key })).success)
    return c.json({ error: "Too many requests. Try again shortly." }, 429, { "Retry-After": "60" });
  if (!["GET", "HEAD", "OPTIONS"].includes(c.req.method)) {
    const contentLength = Number(c.req.header("content-length"));
    if (Number.isFinite(contentLength) && contentLength > 1_000_000)
      return c.json({ error: "Request body too large." }, 413);
    const expectedOrigin = appOrigin(c.env.APP_ORIGIN);
    if (!expectedOrigin) return c.json({ error: "Server origin is not configured." }, 503);
    if (c.req.header("origin") !== expectedOrigin)
      return c.json({ error: "Invalid request origin." }, 403);
  }
  const personalCatalog =
    c.req.method === "GET" &&
    (/^\/api\/games\/\d+(?:\/reports)?$/.test(path) ||
      [
        "/api/catalog",
        "/api/explore",
        "/api/home",
        "/api/dashboard",
        "/api/search",
        "/api/library",
        "/api/stats",
        "/api/coverage",
        "/api/activity",
        "/api/steam/most-played",
      ].includes(path));
  const hasSession = Boolean(c.req.header("cookie")?.includes(`${authCookiePrefix}.`));
  if (personalCatalog && hasSession) {
    const user = await viewer(c);
    if (user) {
      c.set("viewer", user);
      let normalized = false;
      if (!user.include_protondb) {
        url.searchParams.set("communityOnly", "1");
        normalized = true;
      }
      const reportDefaults =
        /^\/api\/games\/\d+\/reports$/.test(path) ||
        (/^\/api\/games\/\d+$/.test(path) && url.searchParams.get("includeReports") === "1");
      if (
        reportDefaults &&
        !url.searchParams.has("device") &&
        user.preferred_device &&
        user.preferred_device !== "all"
      ) {
        url.searchParams.set("device", user.preferred_device);
        normalized = true;
      }
      if (normalized) c.req.raw = new Request(url, c.req.raw);
    }
  }
  const contributorProfile = /^\/api\/contributors\/\d+$/.test(path);
  const eligible =
    c.req.method === "GET" &&
    !(contributorProfile && hasSession) &&
    cacheable(url);
  let cacheKey: string | undefined;
  if (eligible) {
    url.searchParams.sort();
    cacheKey = publicCacheKey(url, await getContentVersion(c.env.DB));
  }
  const cache = (caches as CacheStorage & { default: Cache }).default;
  if (eligible && cacheKey) {
    const hit = await cache.match(cacheKey);
    if (hit) {
      if (hasSession) {
        const prepared = c.res.headers;
        if (prepared.has("set-cookie")) {
          c.res = hit;
          c.res.headers.set("cache-control", "no-store");
          return c.res;
        }
      }
      const response = new Response(hit.body, hit);
      response.headers.set("cache-control", "no-store");
      return response;
    }
  }
  await next();
  if (eligible && cacheKey && c.res.ok) {
    const ttl = `public, max-age=0, s-maxage=${cacheTtl(url)}`;
    const headers = new Headers(c.res.headers);
    const hasSetCookie = headers.has("set-cookie");
    headers.delete("set-cookie");
    headers.set("cache-control", ttl);
    const cached = new Response(c.res.clone().body, {
      status: c.res.status,
      statusText: c.res.statusText,
      headers,
    });
    c.executionCtx.waitUntil(cache.put(cacheKey, cached));
    if (hasSetCookie) {
      if (!c.res.headers.has("cache-control")) c.res.headers.set("cache-control", "no-store");
    } else {
      c.res.headers.set("cache-control", ttl);
    }
  } else if (!c.res.headers.has("cache-control")) c.res.headers.set("cache-control", "no-store");
});
app.route("/", seoRoutes);
app.route("/", authRoutes);
app.route("/", catalogRoutes);
app.route("/", publicRoutes);
app.route("/", accountRoutes);
app.route("/", reportsRoutes);
app.route("/", moderationRoutes);
app.all("/api/*", (c) => c.json({ error: "Endpoint not found." }, 404));
app.get("*", (c) => c.env.ASSETS.fetch(c.req.raw));
app.onError((error, c) => {
  // Log routing/error type only; full errors can contain SQL, URLs, or user data.
  console.error("Request failed", {
    method: c.req.method,
    path: c.req.path,
    name: error instanceof Error ? error.name : "UnknownError",
  });
  return c.json({ error: "The request could not be completed." }, 500);
});
export default {
  fetch: app.fetch,
  async scheduled(controller, env) {
    await Promise.all([
      syncSteamPlatforms(env.DB, new Date(controller.scheduledTime)),
      purgeDeletedReports(env.DB, controller.scheduledTime),
      purgeFlagPii(env.DB, controller.scheduledTime),
      purgeReportCreations(env.DB, controller.scheduledTime),
      (async () => {
        let expired = 0;
        for (let batch = 0; batch < 10; batch++) {
          const count = await expireRatings(env.DB, controller.scheduledTime);
          expired += count;
          if (count < 200) break;
        }
        if (expired > 0) await bumpContentVersion(env.DB);
      })(),
    ]);
  },
} satisfies ExportedHandler<App["Bindings"]>;

export async function purgeReportCreations(db: D1Database, now: number) {
  // The creation ledger only needs to cover the current quota window; keep a
  // month for abuse review and discard older rows.
  await db
    .prepare("DELETE FROM report_creations WHERE created_at <= ?")
    .bind(now - 30 * 86400000)
    .run();
}

export async function purgeFlagPii(db: D1Database, now: number) {
  // Free-text flag details can contain personal information. Redact them after
  // 90 days and remove the flagger link entirely after a year.
  await db.batch([
    db
      .prepare("UPDATE report_flags SET detail = '' WHERE resolved_at IS NOT NULL AND resolved_at <= ?")
      .bind(now - 90 * 86400000),
    db
      .prepare("DELETE FROM report_flags WHERE resolved_at IS NOT NULL AND resolved_at <= ?")
      .bind(now - 365 * 86400000),
  ]);
}

export async function purgeDeletedReports(db: D1Database, now: number) {
  // The expiration marker is cleared in the same batch as deletion, preserving the audit entry.
  await db.batch([
    db
      .prepare(
        `DELETE FROM report_flags WHERE report_id IN (SELECT id FROM reports WHERE visibility = 'hidden' AND id IN (SELECT report_id FROM moderation_history WHERE action IN ('report-delete', 'report-delete-pending') AND expires_at IS NOT NULL AND expires_at <= ?))`,
      )
      .bind(now),
    db
      .prepare(
        `DELETE FROM reports WHERE visibility = 'hidden' AND id IN (SELECT report_id FROM moderation_history WHERE action IN ('report-delete', 'report-delete-pending') AND expires_at IS NOT NULL AND expires_at <= ?)`,
      )
      .bind(now),
    db
      .prepare(
        `UPDATE moderation_history SET expires_at = NULL WHERE action IN ('report-delete', 'report-delete-pending') AND expires_at IS NOT NULL AND expires_at <= ?`,
      )
      .bind(now),
  ]);
}
