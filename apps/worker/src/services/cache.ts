const publicReadPaths = [
  /^\/api\/catalog$/,
  /^\/api\/explore$/,
  /^\/api\/home$/,
  /^\/api\/dashboard$/,
  /^\/api\/search$/,
  /^\/api\/stats$/,
  /^\/api\/coverage$/,
  /^\/api\/genres$/,
  /^\/api\/activity$/,
  /^\/api\/steam\/search$/,
  /^\/api\/steam\/most-played$/,
  /^\/api\/games\/\d+$/,
  /^\/api\/games\/\d+\/reports$/,
  /^\/api\/contributors\/\d+$/,
  /^\/api\/v1\/games\/\d+$/,
  /^\/api\/v1\/games\/\d+\/reports$/,
  /^\/api\/v1\/reports$/,
];

const longCachePaths = new Set([
  "/api/home",
  "/api/dashboard",
  "/api/stats",
  "/api/coverage",
  "/api/genres",
  "/api/steam/most-played",
]);

export function cacheable(url: URL) {
  return publicReadPaths.some((pattern) => pattern.test(url.pathname));
}

export function cacheTtl(url: URL) {
  return longCachePaths.has(url.pathname) ? 300 : 60;
}

export function publicCacheKey(url: URL, version: number) {
  const key = new URL(url);
  key.searchParams.sort();
  return `${key.origin}/__cache/v${version}${key.pathname}${key.search}`;
}

export async function getContentVersion(db: D1Database) {
  const result = await db
    .prepare("SELECT value FROM cache_state WHERE key = 'content'")
    .bind()
    .all<{ value: number }>();
  return result.results?.[0]?.value ?? 0;
}

export async function bumpContentVersion(db: D1Database) {
  await db.prepare("UPDATE cache_state SET value = value + 1 WHERE key = 'content'").bind().run();
}
