import { steamAppId } from "@protonlog/catalog";
import { parseReportFilters } from "@protonlog/contracts";
import { catalogGames, communityRatingStats, gameGenres, gameStats, games, reports } from "@protonlog/d1";
import { fetchSteamMostPlayed, searchSteam } from "@protonlog/steam";
import { and, count, desc, eq, gt, isNull, max, ne, or, sum } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import type { App } from "../env";
import { activityFields, catalog, catalogCoverage, game, gamesByIds, isPublicReport, reportList } from "../services/catalog";
import { cachedGameMetadata } from "../services/steam-metadata";

export const catalogRoutes = new Hono<App>();

async function statsFor(db: D1Database, communityOnly: boolean) {
  if (communityOnly) {
    const totals = await drizzle(db)
      .select({ games: count(), reports: sum(communityRatingStats.reportCount), latest: max(communityRatingStats.latest) })
      .from(communityRatingStats)
      .where(gt(communityRatingStats.reportCount, 0))
      .get();
    return { games: totals?.games ?? 0, reports: Number(totals?.reports ?? 0), latest: totals?.latest?.getTime() ?? null };
  }
  const totals = await drizzle(db)
    .select({ games: count(), reports: sum(gameStats.count), latest: max(gameStats.latest) })
    .from(gameStats)
    .where(gt(gameStats.count, 0))
    .get();
  return { games: totals?.games ?? 0, reports: Number(totals?.reports ?? 0), latest: totals?.latest?.getTime() ?? null };
}

async function mostPlayedFor(db: D1Database, communityOnly: boolean) {
  const steamGames = await fetchSteamMostPlayed();
  const entries = await gamesByIds(db, steamGames.map((game) => game.appId), communityOnly);
  const tiers = new Map(entries.map((entry) => [entry.app_id, entry.tier]));
  return steamGames.map((game) => ({
    app_id: game.appId,
    title: game.title,
    tier: tiers.get(game.appId) ?? "unrated",
  }));
}

async function genreNames(db: D1Database) {
  const rows = await drizzle(db)
    .selectDistinct({ genre: gameGenres.genre })
    .from(gameGenres)
    .orderBy(gameGenres.genre)
    .limit(80);
  return rows.map(({ genre }) => genre);
}

function websiteReportQuery(query: Record<string, string>, preferredDevice?: string | null) {
  const filters: Record<string, string> = {};
  for (const [key, value] of Object.entries(query)) {
    if (key === "includeReports" || key === "lite") continue;
    filters[key] = value;
  }
  if (!filters.device && preferredDevice && preferredDevice !== "all") filters.device = preferredDevice;
  return filters;
}

catalogRoutes.get("/api/health", async (c) => {
  await drizzle(c.env.DB).select({ appId: games.appId }).from(games).limit(1);
  return c.json({ status: "ok" });
});
catalogRoutes.get("/api/catalog", async (c) => c.json(await catalog(c.env.DB, c.req.query())));
catalogRoutes.get("/api/explore", async (c) => {
  const q = (c.req.query("q") ?? "").trim().slice(0, 100);
  const includeSteam = c.req.query("includeSteam") === "1" && Boolean(q);
  const [page, genres, steam] = await Promise.all([
    catalog(c.env.DB, c.req.query()),
    genreNames(c.env.DB),
    includeSteam ? searchSteam(q).catch(() => null) : Promise.resolve(undefined),
  ]);
  return c.json({ ...page, genres, ...(steam !== undefined ? { steam } : {}) });
});
catalogRoutes.get("/api/home", async (c) => {
  const communityOnly = c.req.query("communityOnly") === "1";
  const base: Record<string, string> = communityOnly ? { communityOnly: "1" } : {};
  const [popular, recent, outOfBox, stats, mostPlayed] = await Promise.all([
    catalog(c.env.DB, base),
    catalog(c.env.DB, { ...base, sort: "recent" }),
    catalog(c.env.DB, { ...base, tier: "platinum" }),
    statsFor(c.env.DB, communityOnly),
    mostPlayedFor(c.env.DB, communityOnly).catch(() => []),
  ]);
  return c.json({
    popular: popular.items,
    recent: recent.items,
    outOfBox: outOfBox.items,
    stats,
    mostPlayed,
  });
});
catalogRoutes.get("/api/dashboard", async (c) => {
  const communityOnly = c.req.query("communityOnly") === "1";
  const base: Record<string, string> = communityOnly ? { communityOnly: "1" } : {};
  const [totals, coverage, games] = await Promise.all([
    statsFor(c.env.DB, communityOnly),
    catalogCoverage(c.env.DB, communityOnly),
    catalog(c.env.DB, { ...base, sort: "popular" }),
  ]);
  return c.json({ totals, coverage, games: games.items });
});
catalogRoutes.get("/api/search", async (c) => {
  const q = (c.req.query("q") ?? "").trim().slice(0, 100);
  if (!q) return c.json({ local: [], steam: [] });
  const communityOnly = c.req.query("communityOnly") === "1";
  const [local, steam] = await Promise.all([
    catalog(c.env.DB, { q, pageSize: "6", ...(communityOnly ? { communityOnly: "1" } : {}) }),
    searchSteam(q).catch(() => []),
  ]);
  return c.json({
    local: local.items.map(({ app_id, title, image_url }) => ({ appId: app_id, title, imageUrl: image_url })),
    steam,
  });
});
catalogRoutes.get("/api/genres", async (c) => c.json(await genreNames(c.env.DB)));
catalogRoutes.get("/api/games/:id", async (c) => {
  const id = steamAppId(c.req.param("id"));
  if (!id) return c.json({ error: "Invalid Steam App ID." }, 400);
  const communityOnly = c.req.query("communityOnly") === "1";
  const lite = c.req.query("lite") === "1";
  const includeReports = c.req.query("includeReports") === "1";
  const origin = new URL(c.req.url).origin;
  const pendingMetadata = lite ? null : cachedGameMetadata(id, origin).catch(() => null);
  const stored = await game(c.env.DB, id, communityOnly);
  const details =
    (await pendingMetadata) ??
    (lite && !stored ? await cachedGameMetadata(id, origin).catch(() => null) : null);
  if (!stored) {
    if (!details) return c.json({ error: "Game not found." }, 404);
    const tier = details.nativeLinux ? "native" : "unrated";
    const reports = includeReports
      ? await reportList(c.env.DB, id, websiteReportQuery(c.req.query(), c.get("viewer")?.preferred_device))
      : null;
    return c.json({
      game: {
        app_id: details.appId,
        title: details.title,
        image_url: details.imageUrl,
        tier,
        deck_status: details.deckStatus,
        release_date: details.releaseDate,
      },
      summary: null,
      steam: { ...details, tier },
      ...(reports ? { reports } : {}),
    });
  }

  const updates = {
    ...(details?.nativeLinux !== null && details?.nativeLinux !== undefined ? { nativeLinux: details.nativeLinux } : {}),
    ...(details?.deckStatus !== null && details?.deckStatus !== undefined ? { deckStatus: details.deckStatus } : {}),
  };
  let visibleTier = stored.game.tier;
  if (details && Object.keys(updates).length) {
    const db = drizzle(c.env.DB);
    const changed = [
      ...(details.nativeLinux !== null
        ? [or(isNull(games.nativeLinux), ne(games.nativeLinux, details.nativeLinux))]
        : []),
      ...(details.deckStatus !== null
        ? [or(isNull(games.deckStatus), ne(games.deckStatus, details.deckStatus))]
        : []),
    ];
    const [update, [entry]] = await db.batch([
      db
        .update(games)
        .set({ ...updates, platformsCheckedAt: new Date() })
        .where(and(eq(games.appId, id), or(...changed))),
      db.select({ tier: catalogGames.tier }).from(catalogGames).where(eq(catalogGames.appId, id)),
    ]);
    if (entry?.tier && !communityOnly) visibleTier = entry.tier;
    else if (communityOnly && details.nativeLinux !== null && stored.game.native_linux !== Number(details.nativeLinux)) {
      const refreshed = await game(c.env.DB, id, true);
      if (refreshed) visibleTier = refreshed.game.tier;
    }
    if (update.meta.changes > 0) {
      const cache = (caches as CacheStorage & { default: Cache }).default;
      const origin = new URL(c.req.url).origin;
      c.executionCtx.waitUntil(
        Promise.all(
          [
            `/api/games/${id}`,
            `/api/v1/games/${id}`,
            "/api/catalog",
            "/api/coverage",
            "/api/home",
            "/api/dashboard",
            "/api/steam/most-played",
          ].map((path) =>
            cache.delete(new URL(path, origin).href),
          ),
        ),
      );
    }
  }
  const steam = details
    ? { ...details, tier: visibleTier }
    : {
        deckStatus: stored.game.deck_status ?? null,
        deckChecks: [],
        nativePlatforms: [],
        requirements: [],
        tier: visibleTier,
      };
  const response = {
    ...stored,
    game: {
      ...stored.game,
      ...(updates.nativeLinux !== undefined ? { native_linux: Number(updates.nativeLinux) } : {}),
      ...(updates.deckStatus !== undefined ? { deck_status: updates.deckStatus } : {}),
      tier: visibleTier,
    },
    steam,
  };
  if (!includeReports) return c.json(response);
  const reports = await reportList(c.env.DB, id, websiteReportQuery(c.req.query(), c.get("viewer")?.preferred_device));
  return c.json({ ...response, reports });
});
catalogRoutes.get("/api/games/:id/reports", async (c) => {
  const id = steamAppId(c.req.param("id"));
  return id
    ? c.json(await reportList(c.env.DB, id, websiteReportQuery(c.req.query(), c.get("viewer")?.preferred_device)))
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
catalogRoutes.get("/api/stats", async (c) => c.json(await statsFor(c.env.DB, c.req.query("communityOnly") === "1")));
catalogRoutes.get("/api/coverage", async (c) => c.json(await catalogCoverage(c.env.DB, c.req.query("communityOnly") === "1")));
catalogRoutes.get("/api/steam/search", async (c) => {
  try {
    return c.json(await searchSteam((c.req.query("q") ?? "").slice(0, 100)));
  } catch {
    return c.json({ error: "Steam search is temporarily unavailable." }, 503);
  }
});
catalogRoutes.get("/api/steam/most-played", async (c) => {
  try {
    return c.json({ items: await mostPlayedFor(c.env.DB, c.req.query("communityOnly") === "1") });
  } catch {
    return c.json({ error: "Steam's most-played games are temporarily unavailable." }, 503);
  }
});
