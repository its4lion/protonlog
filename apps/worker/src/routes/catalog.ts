import { steamAppId } from "@protonlog/catalog";
import { parseReportFilters } from "@protonlog/contracts";
import { catalogGames, communityRatingStats, gameGenres, gameStats, games, importRuns, reports } from "@protonlog/d1";
import { storedValue } from "@protonlog/d1/sqlite";
import { fetchGameMetadata, fetchSteamMostPlayed, searchSteam } from "@protonlog/steam";
import { and, count, desc, eq, gt, inArray, isNull, max, ne, or, sum } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import type { App } from "../env";
import { activityFields, catalog, catalogCoverage, game, gamesByIds, isPublicReport, reportList } from "../services/catalog";

export const catalogRoutes = new Hono<App>();

catalogRoutes.get("/api/health", async (c) => {
  await drizzle(c.env.DB).select({ appId: games.appId }).from(games).limit(1);
  return c.json({ status: "ok" });
});
catalogRoutes.get("/api/catalog", async (c) => c.json(await catalog(c.env.DB, c.req.query())));
catalogRoutes.get("/api/genres", async (c) => {
  return c.json(
    await drizzle(c.env.DB)
      .selectDistinct({ genre: gameGenres.genre })
      .from(gameGenres)
      .orderBy(gameGenres.genre)
      .limit(80),
  );
});
catalogRoutes.get("/api/games/:id", async (c) => {
  const id = steamAppId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid Steam App ID." }, 400);
  const stored = await game(c.env.DB, id, c.req.query("communityOnly") === "1");
  if (stored) return c.json(stored);
  const steam = await fetchGameMetadata(id).catch(() => null);
  return steam
    ? c.json({
        game: {
          app_id: steam.appId,
          title: steam.title,
          image_url: steam.imageUrl,
          tier: steam.nativeLinux ? "native" : "unrated",
          deck_status: steam.deckStatus,
          release_date: steam.releaseDate,
        },
        summary: null,
      })
    : c.json({ error: "Game not found." }, 404);
});
catalogRoutes.get("/api/games/:id/steam", async (c) => {
  const id = steamAppId(c.req.param("id"));
  if (!id) return c.json({ error: "Steam details unavailable." }, 404);
  const details = await fetchGameMetadata(id).catch(() => null);
  if (!details) return c.json({ error: "Steam details unavailable." }, 404);
  if (details.nativeLinux === null) return c.json(details);

  const db = drizzle(c.env.DB);
  const [update, [entry]] = await db.batch([
    db
      .update(games)
      .set({ nativeLinux: details.nativeLinux, platformsCheckedAt: new Date() })
      .where(and(eq(games.appId, id), or(isNull(games.nativeLinux), ne(games.nativeLinux, details.nativeLinux)))),
    db.select({ tier: catalogGames.tier }).from(catalogGames).where(eq(catalogGames.appId, id)),
  ]);
  if (update.meta.changes > 0) {
    const cache = (caches as CacheStorage & { default: Cache }).default;
    const origin = new URL(c.req.url).origin;
    c.executionCtx.waitUntil(
      Promise.all(
        [`/api/games/${id}`, `/api/v1/games/${id}`, "/api/catalog", "/api/coverage"].map((path) =>
          cache.delete(new URL(path, origin).href),
        ),
      ),
    );
  }
  const visibleTier = c.req.query("communityOnly") === "1" ? (await game(c.env.DB, id, true))?.game.tier : entry?.tier;
  return c.json({ ...details, tier: visibleTier ?? (details.nativeLinux ? "native" : "unrated") });
});
catalogRoutes.get("/api/games/:id/reports", async (c) => {
  const id = steamAppId(c.req.param("id"));
  return id
    ? c.json(await reportList(c.env.DB, id, c.req.query()))
    : c.json({ error: "Invalid Steam App ID." }, 400);
});

catalogRoutes.get("/api/activity", async (c) => {
  const { device } = parseReportFilters(c.req.query());
  return c.json(
    await drizzle(c.env.DB)
      .select({ ...activityFields, title: games.title, proton_version: reports.protonVersion })
      .from(reports)
      .innerJoin(games, eq(games.appId, reports.appId))
      .where(and(isPublicReport, device === "all" ? undefined : eq(reports.platform, device), c.req.query("communityOnly") === "1" ? eq(reports.source, "community") : undefined))
      .orderBy(desc(reports.testedAt), reports.id)
      .limit(30),
  );
});
catalogRoutes.get("/api/stats", async (c) => {
  if (c.req.query("communityOnly") === "1") {
    const totals = await drizzle(c.env.DB).select({ games: count(), reports: sum(communityRatingStats.reportCount), latest: max(communityRatingStats.latest) }).from(communityRatingStats).where(gt(communityRatingStats.reportCount, 0)).get();
    return c.json({ games: totals?.games ?? 0, reports: Number(totals?.reports ?? 0), latest: totals?.latest?.getTime() ?? null });
  }
  const totals = await drizzle(c.env.DB)
    .select({
      games: count(),
      reports: sum(gameStats.count),
      latest: max(gameStats.latest),
    })
    .from(gameStats)
    .where(gt(gameStats.count, 0))
    .get();
  return c.json({
    games: totals?.games ?? 0,
    reports: Number(totals?.reports ?? 0),
    latest: totals?.latest?.getTime() ?? null,
  });
});
catalogRoutes.get("/api/coverage", async (c) => c.json(await catalogCoverage(c.env.DB, c.req.query("communityOnly") === "1")));
catalogRoutes.get("/api/imports", async (c) =>
  c.json(
    await drizzle(c.env.DB)
      .select({
        version: importRuns.version,
        finished_at: storedValue<number | null>(importRuns.finishedAt),
        added: importRuns.added,
      })
      .from(importRuns)
      .where(eq(importRuns.status, "ok"))
      .orderBy(desc(importRuns.finishedAt))
      .limit(12),
  ),
);
catalogRoutes.get("/api/steam/search", async (c) => {
  try {
    return c.json(await searchSteam((c.req.query("q") ?? "").slice(0, 100)));
  } catch {
    return c.json({ error: "Steam search is temporarily unavailable." }, 503);
  }
});
catalogRoutes.get("/api/steam/most-played", async (c) => {
  try {
    const steamGames = await fetchSteamMostPlayed();
    const entries = await gamesByIds(c.env.DB, steamGames.map((game) => game.appId), c.req.query("communityOnly") === "1");
    const tiers = new Map(entries.map((entry) => [entry.app_id, entry.tier]));
    return c.json({ items: steamGames.map((game) => ({ app_id: game.appId, title: game.title, tier: tiers.get(game.appId) ?? "unrated" })) });
  } catch {
    return c.json({ error: "Steam's most-played games are temporarily unavailable." }, 503);
  }
});
