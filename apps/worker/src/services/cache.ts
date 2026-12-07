import { appOrigin } from "@protonlog/auth";
import { platforms } from "@protonlog/catalog";
import type { Context } from "hono";
import type { App, Env } from "../env";
import { game } from "./catalog";

const publicPaths = [
  "/api/catalog",
  "/api/activity",
  "/api/stats",
  "/api/coverage",
  "/api/genres",
  "/api/steam/most-played",
  ...Object.keys(platforms).map((device) => `/api/activity?device=${device}`),
];

// Report content is deliberately not shared-cached. A hidden or deleted report
// must stop being served immediately, and query variants cannot be reliably
// invalidated. Only aggregate summaries are cached, and only under canonical
// URLs (no arbitrary query strings).
export function cacheable(url: URL) {
  if (url.search) return publicPaths.includes(url.pathname + url.search);
  return (
    /^\/api\/v1\/games\/\d+$/.test(url.pathname) ||
    publicPaths.includes(url.pathname) ||
    /^\/api\/games\/\d+$/.test(url.pathname)
  );
}

export async function refreshPublicCache(env: Env, origin: string, appId: number) {
  const urls = [
    ...publicPaths,
    `/api/games/${appId}`,
    `/api/v1/games/${appId}`,
  ].map((path) => new URL(path, origin).href);
  const cache = (caches as CacheStorage & { default: Cache }).default;
  const invalidations: Promise<unknown>[] = urls.map((url) => cache.delete(url));
  if (env.CACHE_ZONE_ID && env.CACHE_PURGE_TOKEN) {
    invalidations.push(
      fetch(`https://api.cloudflare.com/client/v4/zones/${encodeURIComponent(env.CACHE_ZONE_ID)}/purge_cache`, {
        method: "POST",
        headers: { authorization: `Bearer ${env.CACHE_PURGE_TOKEN}`, "content-type": "application/json" },
        body: JSON.stringify({ files: urls }),
      }).then((response) => {
        if (!response.ok) throw new Error(`Cloudflare cache purge failed: ${response.status}`);
      }),
    );
  }
  for (const result of await Promise.allSettled(invalidations)) {
    if (result.status === "rejected")
      console.error(
        "Public cache invalidation failed",
        result.reason instanceof Error ? result.reason.name : "UnknownError",
      );
  }
  const summary = await game(env.DB, appId);
  if (summary)
    await cache.put(
      new URL(`/api/games/${appId}`, origin).href,
      Response.json(summary, { headers: { "cache-control": "public, max-age=0, s-maxage=60" } }),
    );
}

export function recacheReport(c: Context<App>, appId: number) {
  const origin = appOrigin(c.env.APP_ORIGIN) ?? new URL(c.req.url).origin;
  c.executionCtx.waitUntil(refreshPublicCache(c.env, origin, appId));
}
