import { gameStats, games } from "@protonlog/d1";
import { desc, eq, gt } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import type { App } from "../env";
import { getContentVersion, publicCacheKey } from "../services/cache";

const publicPaths = [
  { path: "/", changefreq: "daily", priority: "1.0" },
  { path: "/explore", changefreq: "daily", priority: "0.9" },
  { path: "/activity", changefreq: "hourly", priority: "0.7" },
  { path: "/dashboard", changefreq: "daily", priority: "0.6" },
  { path: "/help", changefreq: "monthly", priority: "0.4" },
  { path: "/about", changefreq: "monthly", priority: "0.4" },
];

export const seoRoutes = new Hono<App>();

seoRoutes.get("/robots.txt", (c) => {
  const origin = new URL(c.req.url).origin;
  const body = [
    "User-agent: *",
    "Allow: /",
    "Disallow: /admin",
    "Disallow: /moderation",
    "Disallow: /settings",
    "Disallow: /profile",
    "Disallow: /library",
    "Disallow: /contribute",
    "Disallow: /reports/",
    "",
    `Sitemap: ${origin}/sitemap.xml`,
    "",
  ].join("\n");
  return c.body(body, 200, {
    "content-type": "text/plain; charset=utf-8",
    "cache-control": "public, max-age=0, s-maxage=3600",
  });
});

seoRoutes.get("/sitemap.xml", async (c) => {
  const origin = new URL(c.req.url).origin;
  const cache = typeof caches === "undefined" ? undefined : (caches as CacheStorage & { default: Cache }).default;
  const cacheKey = publicCacheKey(new URL("/sitemap.xml", origin), await getContentVersion(c.env.DB));
  if (cache) {
    const hit = await cache.match(cacheKey).catch(() => undefined);
    if (hit) return hit;
  }
  const topGames = await drizzle(c.env.DB)
    .select({ appId: games.appId })
    .from(gameStats)
    .innerJoin(games, eq(games.appId, gameStats.appId))
    .where(gt(gameStats.count, 0))
    .orderBy(desc(gameStats.count))
    .limit(500);
  const urls = [
    ...publicPaths.map((entry) => ({
      loc: `${origin}${entry.path}`,
      changefreq: entry.changefreq,
      priority: entry.priority,
    })),
    ...topGames.map((entry) => ({
      loc: `${origin}/games/${entry.appId}`,
      changefreq: "weekly",
      priority: "0.6",
    })),
  ];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((entry) => `  <url><loc>${entry.loc}</loc><changefreq>${entry.changefreq}</changefreq><priority>${entry.priority}</priority></url>`).join("\n")}
</urlset>
`;
  const response = new Response(xml, {
    status: 200,
    headers: {
      "content-type": "application/xml; charset=utf-8",
      "cache-control": "public, max-age=0, s-maxage=3600",
    },
  });
  if (cache) c.executionCtx.waitUntil(cache.put(cacheKey, response.clone()));
  return response;
});
