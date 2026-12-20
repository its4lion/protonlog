import { fetchGameMetadata } from "@protonlog/steam";

const metadataTtl = 6 * 60 * 60;
const failureTtl = 10 * 60;

export async function cachedGameMetadata(appId: number, origin: string) {
  const cache = typeof caches === "undefined" ? undefined : (caches as CacheStorage & { default: Cache }).default;
  const key = `${origin}/__steam_metadata/${appId}`;
  if (cache) {
    try {
      const hit = await cache.match(key);
      if (hit) return (await hit.json()) as Awaited<ReturnType<typeof fetchGameMetadata>>;
    } catch {}
  }
  const metadata = await fetchGameMetadata(appId);
  if (cache) {
    try {
      await cache.put(
        key,
        Response.json(metadata, {
          headers: { "cache-control": `public, max-age=${metadata ? metadataTtl : failureTtl}` },
        }),
      );
    } catch {}
  }
  return metadata;
}
