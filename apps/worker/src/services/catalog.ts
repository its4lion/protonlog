import {
  explorePageSize,
  pageSize,
  parseCatalogFilters,
  readFilterValues,
  parseReportFilters,
  reportPageSize,
} from "@protonlog/contracts";
import { compatibilityTiers, deckStatuses, minimumContributors } from "@protonlog/catalog";
import { catalogGames, communityRatingStats, gameGenres, gameStats, games, reports, user as users } from "@protonlog/d1";
import {
  excluded,
  gameSearchIndex,
  hasReportIssue,
  includesReportText,
  includesText,
  insertValue,
  matchesGameTitle,
  reportVisibility,
  scalar,
  steamLibraryIds,
  steamLibraryPlaytime,
  storedValue,
  zeroIfMissing,
} from "@protonlog/d1/sqlite";
import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gte,
  gt,
  inArray,
  isNotNull,
  isNull,
  max,
  or,
  type SQL,
  sum,
  sql,
} from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { alias } from "drizzle-orm/sqlite-core";

type Filters = Record<string, string>;

const byTitle = catalogGames.sortTitle;

const gameFields = {
  app_id: catalogGames.appId,
  title: catalogGames.title,
  description: catalogGames.description,
  image_url: catalogGames.imageUrl,
  genres: catalogGames.genres,
  native_linux: catalogGames.nativeLinux,
  anti_cheat: catalogGames.antiCheat,
  deck_status: catalogGames.deckStatus,
  release_date: catalogGames.releaseDate,
  metadata_at: catalogGames.metadataAt,
  created_at: catalogGames.createdAt,
  reportCount: catalogGames.reportCount,
  latestReport: catalogGames.latestReport,
  tier: catalogGames.tier,
  score: catalogGames.score,
  confidence: catalogGames.confidence,
  confidenceScore: catalogGames.confidenceScore,
  trendingTier: catalogGames.trendingTier,
  trend: catalogGames.trend,
  recent: catalogGames.recent,
  devices: catalogGames.devices,
  sources: catalogGames.sources,
};

export const activityFields = {
  id: reports.id,
  short_id: reports.shortId,
  app_id: reports.appId,
  source: reports.source,
  tested_at: storedValue<number>(reports.testedAt),
  platform: reports.platform,
  runner: reports.runner,
  outcome: reports.outcome,
};
export const reportFields = {
  ...activityFields,
  proton_version: reports.protonVersion,
  game_version: reports.gameVersion,
  distro: reports.distro,
  cpu: reports.cpu,
  gpu: reports.gpu,
  ram: reports.ram,
  notes: reports.notes,
  launch_options: reports.launchOptions,
  fps: reports.fps,
  details: storedValue<string | null>(reports.details),
};
const authorReports = alias(reports, "author_reports");
const outcomeCounts = {
  blocked: gameStats.blocked,
  issues: gameStats.issues,
  tweaks: gameStats.tweaks,
  unknown: gameStats.unknown,
  works: gameStats.works,
};
export const isPublicReport = reportVisibility("public");

const communityValue = (column: SQL) => sql<number>`coalesce((select ${column} from ${communityRatingStats} where ${communityRatingStats.appId} = ${catalogGames.appId}), 0)`;
const communityTotal = communityValue(sql`${communityRatingStats.total}`);
const communityWorks = communityValue(sql`${communityRatingStats.works}`);
const communityTweaks = communityValue(sql`${communityRatingStats.tweaks}`);
const communityBlocked = communityValue(sql`${communityRatingStats.blocked}`);
const communityIssues = communityValue(sql`${communityRatingStats.issues}`);
const communityUnknown = communityValue(sql`${communityRatingStats.unknown}`);
const communityCount = communityValue(sql`${communityRatingStats.reportCount}`);
const communityHistory = communityValue(sql`${communityRatingStats.hasHistory}`);
const communityLatest = sql<number | null>`(select ${communityRatingStats.latest} from ${communityRatingStats} where ${communityRatingStats.appId} = ${catalogGames.appId})`;
const communityScore = communityValue(sql`${communityRatingStats.score}`);
const communityConfidence = sql<string>`coalesce((select ${communityRatingStats.confidence} from ${communityRatingStats} where ${communityRatingStats.appId} = ${catalogGames.appId}), 'inadequate')`;
const communityConfidenceScore = communityValue(sql`${communityRatingStats.confidenceScore}`);
const communityTrendingTier = sql<string>`coalesce((select ${communityRatingStats.trendingTier} from ${communityRatingStats} where ${communityRatingStats.appId} = ${catalogGames.appId}), 'unrated')`;
const communityTrend = sql<string>`coalesce((select ${communityRatingStats.trend} from ${communityRatingStats} where ${communityRatingStats.appId} = ${catalogGames.appId}), 'unknown')`;
const communityRecent = communityValue(sql`${communityRatingStats.recent}`);
const communityDevices = communityValue(sql`${communityRatingStats.devices}`);
const communitySources = communityValue(sql`${communityRatingStats.sources}`);
const communityRated = sql<number>`(${communityTotal} - ${communityUnknown})`;
const communityPositive = sql<number>`(${communityWorks} + ${communityTweaks})`;
const communityContributors = communityValue(sql`${communityRatingStats.contributors}`);
const communityTier = sql<string>`CASE WHEN ${catalogGames.nativeLinux} = 1 THEN 'native'
  WHEN ${communityRated} = 0 AND ${communityHistory} > 0 THEN 'outdated'
  WHEN ${communityRated} = 0 THEN 'unrated' WHEN ${communityRated} < 3 THEN 'pending'
  WHEN ${communityContributors} < ${minimumContributors} THEN 'pending'
  WHEN ${communityWorks} * 100 >= ${communityRated} * 75 AND ${communityBlocked} = 0 THEN 'platinum'
  WHEN ${communityPositive} * 100 >= ${communityRated} * 75 THEN 'gold'
  WHEN ${communityPositive} * 2 >= ${communityRated} THEN 'silver'
  WHEN ${communityBlocked} * 2 <= ${communityRated} THEN 'bronze' ELSE 'borked' END`;

function gameQuery(db: ReturnType<typeof drizzle>, communityOnly = false) {
  return db.select({
    ...gameFields,
    ...(communityOnly
      ? {
          tier: communityTier.as("tier"),
          reportCount: communityCount.as("reportCount"),
          latestReport: communityLatest.as("latestReport"),
          score: communityScore.as("score"),
          confidence: communityConfidence.as("confidence"),
          confidenceScore: communityConfidenceScore.as("confidenceScore"),
          trendingTier: communityTrendingTier.as("trendingTier"),
          trend: communityTrend.as("trend"),
          recent: communityRecent.as("recent"),
          devices: communityDevices.as("devices"),
          sources: communitySources.as("sources"),
        }
      : {}),
  }).from(catalogGames);
}

export async function gamesByIds(binding: D1Database, ids: number[], communityOnly = false) {
  if (!ids.length) return [];
  return gameQuery(drizzle(binding), communityOnly).where(inArray(catalogGames.appId, ids));
}

export async function catalog(binding: D1Database, query: Filters, owned?: { appId: number; minutes?: number }[]) {
  const db = drizzle(binding);
  const filters = parseCatalogFilters(query);
  const communityOnly = query.communityOnly === "1";
  const requestedSize = Number(query.pageSize);
  const size =
    !owned && (requestedSize === explorePageSize || (filters.q && requestedSize === 6)) ? requestedSize : pageSize;
  const conditions: (SQL | undefined)[] = [];
  const library = owned ? JSON.stringify(owned) : undefined;
  if (library) conditions.push(inArray(catalogGames.appId, steamLibraryIds(library)));
  if (filters.q) {
    const id = /^\d{1,10}$/.test(filters.q) ? Number(filters.q) : null;
    const terms = filters.q.match(/[\p{L}\p{N}]+/gu)?.slice(0, 10);
    if (id) conditions.push(eq(catalogGames.appId, id));
    else if (terms?.length) {
      const match = terms.map((term) => `"${term}"*`).join(" AND ");
      conditions.push(
        inArray(
          catalogGames.appId,
          db.select({ id: gameSearchIndex.rowid }).from(gameSearchIndex).where(matchesGameTitle(match)),
        ),
      );
    } else conditions.push(includesText(catalogGames.title, filters.q));
  }
  const decks = readFilterValues(query.deck).filter((value): value is keyof typeof deckStatuses => Object.hasOwn(deckStatuses, value));
  if (decks.length) conditions.push(or(inArray(catalogGames.deckStatus, decks), decks.includes("unknown") ? isNull(catalogGames.deckStatus) : undefined));
  if (filters.native !== "all") conditions.push(eq(catalogGames.nativeLinux, Number(filters.native === "native")));
  if (filters.antiCheat === "present") conditions.push(eq(catalogGames.antiCheat, 1));
  if (filters.antiCheat === "absent") conditions.push(or(eq(catalogGames.antiCheat, 0), isNull(catalogGames.antiCheat)));
  const genres = readFilterValues(query.genre);
  if (genres.length) conditions.push(exists(db.select({ id: gameGenres.appId }).from(gameGenres).where(and(eq(gameGenres.appId, catalogGames.appId), inArray(gameGenres.genre, genres)))));
  const tiers = readFilterValues(query.tier).filter((value): value is keyof typeof compatibilityTiers => Object.hasOwn(compatibilityTiers, value));
  if (tiers.length) conditions.push(communityOnly ? inArray(communityTier, tiers) : inArray(catalogGames.tier, tiers));
  if (filters.compatibility === "playable") conditions.push(communityOnly ? sql`${communityPositive} * 2 > ${communityRated}` : eq(catalogGames.playable, true));
  if (filters.compatibility === "issues") conditions.push(communityOnly ? sql`(${communityIssues} + ${communityBlocked}) * 2 > ${communityRated}` : eq(catalogGames.hasIssues, true));
  if (filters.compatibility === "unreported") conditions.push(communityOnly ? eq(communityCount, 0) : eq(catalogGames.reportCount, 0));
  if (filters.minRecommended !== "0")
    conditions.push(communityOnly ? gte(communityPositive, Number(filters.minRecommended)) : gte(catalogGames.recommended, Number(filters.minRecommended)));
  const order = {
    title: byTitle,
    popular: desc(communityOnly ? communityCount : catalogGames.sortReportCount),
    recent: desc(communityOnly ? communityLatest : catalogGames.latestReport),
    release: desc(catalogGames.releaseDate),
    match: byTitle,
    recommended: desc(communityOnly ? communityPositive : catalogGames.sortRecommended),
    mostBlocked: desc(communityOnly ? communityBlocked : catalogGames.sortBlocked),
    rating: communityOnly ? sql`instr('|native|platinum|gold|silver|bronze|borked|pending|outdated|unrated|', '|' || (${communityTier}) || '|')` : catalogGames.sortTier,
    playtime: library ? desc(steamLibraryPlaytime(catalogGames.appId, library)) : byTitle,
  };
  const offset = (filters.page - 1) * size;
  const items = await (async () => {
    // Ordering by the underlying indexed stats columns avoids scanning the
    // whole catalog view (and sorting it) for the common unfiltered views.
    if (!communityOnly && !library && conditions.length === 0 && (filters.sort === "popular" || filters.sort === "recent")) {
      const ranked = db
        .select({ appId: games.appId })
        .from(gameStats)
        .innerJoin(games, eq(games.appId, gameStats.appId))
        .where(filters.sort === "recent" ? isNotNull(gameStats.latest) : undefined)
        .orderBy(
          filters.sort === "recent" ? desc(gameStats.latest) : desc(gameStats.count),
          asc(games.title),
          asc(games.appId),
        )
        .limit(size + 1)
        .offset(offset)
        .as("ranked");
      const rankedItems = await gameQuery(db, false)
        .innerJoin(ranked, eq(catalogGames.appId, ranked.appId))
        .orderBy(order[filters.sort], catalogGames.title, catalogGames.appId);
      // Games without a stats row sort after reported games; fall back to the
      // complete query when the requested page reaches that tail.
      if (rankedItems.length > size) return rankedItems;
    }
    return gameQuery(db, communityOnly)
      .where(and(...conditions))
      .orderBy(order[filters.sort], catalogGames.title, catalogGames.appId)
      .limit(size + 1)
      .offset(offset);
  })();
  const total = query.includeTotal === "1"
    ? conditions.length === 0
      ? (await db.select({ count: count() }).from(games).get())?.count ?? 0
      : (await db.select({ count: count() }).from(catalogGames).where(and(...conditions)).get())?.count ?? 0
    : undefined;
  return { items: items.slice(0, size), hasNext: items.length > size, ...(total !== undefined ? { total } : {}) };
}

export async function game(binding: D1Database, appId: number, communityOnly = false) {
  const db = drizzle(binding);
  const [[entry], [summary]] = await db.batch([
    gameQuery(db, communityOnly).where(eq(catalogGames.appId, appId)),
    db
      .select({
        app_id: gameStats.appId,
        total: gameStats.count,
        ...outcomeCounts,
        latest: storedValue<number | null>(gameStats.latest),
      })
      .from(gameStats)
      .where(eq(gameStats.appId, appId)),
  ]);
  return entry ? { game: entry, summary: communityOnly ? null : summary ?? null } : null;
}

export async function catalogCoverage(binding: D1Database, communityOnly = false) {
  const groups = await drizzle(binding)
    .select({
      tier: communityOnly ? communityTier.as("tier") : catalogGames.tier,
      deck: catalogGames.deckStatus,
      total: count(),
      recommended: communityOnly ? sql<number>`min(3, ${communityPositive})`.as("recommended") : catalogGames.recommendedBucket,
    })
    .from(catalogGames)
    .groupBy(communityOnly ? communityTier : catalogGames.tier, catalogGames.deckStatus, communityOnly ? sql`min(3, ${communityPositive})` : catalogGames.recommendedBucket);
  const tiers: Record<string, number> = {};
  const deck: Record<string, number> = {};
  const recommended = { 1: 0, 2: 0, 3: 0 };
  for (const group of groups) {
    tiers[group.tier] = (tiers[group.tier] ?? 0) + group.total;
    const deckStatus = group.deck ?? "unknown";
    deck[deckStatus] = (deck[deckStatus] ?? 0) + group.total;
    for (const threshold of [1, 2, 3] as const)
      if (group.recommended >= threshold) recommended[threshold] += group.total;
  }
  return { tiers, deck, recommended };
}

export const exportFields = {
  id: reports.id,
  short_id: reports.shortId,
  app_id: reports.appId,
  title: games.title,
  source: reports.source,
  tested_at: storedValue<number>(reports.testedAt),
  platform: reports.platform,
  runner: reports.runner,
  outcome: reports.outcome,
  proton_version: reports.protonVersion,
  game_version: reports.gameVersion,
  distro: reports.distro,
  cpu: reports.cpu,
  gpu: reports.gpu,
  ram: reports.ram,
  notes: reports.notes,
  launch_options: reports.launchOptions,
  fps: reports.fps,
  details: storedValue<string | null>(reports.details),
};

export async function reportExport(binding: D1Database, after: string | undefined, limit: number) {
  const db = drizzle(binding);
  let cursor: { timestamp: Date; id: string } | undefined;
  if (after) {
    const split = after.indexOf("_");
    const timestamp = Number(after.slice(0, split));
    const id = after.slice(split + 1);
    const testedAt = new Date(timestamp);
    if (
      split < 1 ||
      !Number.isSafeInteger(timestamp) ||
      !Number.isFinite(testedAt.getTime()) ||
      testedAt.getTime() !== timestamp ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    )
      throw new RangeError("Invalid cursor.");
    cursor = { timestamp: testedAt, id };
  }
  const where = cursor
    ? and(
        isPublicReport,
        or(
          gt(reports.testedAt, cursor.timestamp),
          and(eq(reports.testedAt, cursor.timestamp), gt(reports.id, cursor.id)),
        ),
      )
    : isPublicReport;
  const rows = await db
    .select(exportFields)
    .from(reports)
    .innerJoin(games, eq(games.appId, reports.appId))
    .where(where)
    .orderBy(asc(reports.testedAt), asc(reports.id))
    .limit(limit + 1);
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return {
    items,
    nextCursor: rows.length > limit && last ? `${last.tested_at}_${last.id}` : null,
  };
}

export async function reportList(binding: D1Database, appId: number, query: Filters) {  const db = drizzle(binding);
  const filters = parseReportFilters(query);
  const forGame = and(eq(reports.appId, appId), isPublicReport);
  const filtersApplied = [
    query.communityOnly === "1" && eq(reports.source, "community"),
    filters.device !== "all" && eq(reports.platform, filters.device),
    filters.runner !== "all" && eq(reports.runner, filters.runner),
    filters.outcome !== "all" && eq(reports.outcome, filters.outcome),
    filters.origin !== "all" && eq(reports.source, filters.origin),
    ...(
      [
        [reports.gpu, filters.gpu],
        [reports.cpu, filters.cpu],
        [reports.distro, filters.distro],
        [reports.protonVersion, filters.version],
      ] as const
    ).map(([column, value]) => value && includesText(column, value)),
    filters.age !== "all" && gte(reports.testedAt, new Date(Date.now() - Number(filters.age) * 86400000)),
    filters.q && includesReportText(filters.q),
    filters.issue !== "all" && hasReportIssue(filters.issue),
  ].filter((condition): condition is SQL => Boolean(condition));
  const where = and(forGame, ...filtersApplied);
  const selectReports = () =>
    db
      .select({
        ...reportFields,
        author_name: sql<string | null>`CASE WHEN ${users.name} = 'Steam User ' || ${users.steamId} THEN NULL ELSE ${users.name} END`,
        author_avatar: users.image,
        author_steam_id: users.steamId,
        author_report_count: scalar<number>(
          db
            .select({ total: count() })
            .from(authorReports)
            .where(
              and(
                eq(authorReports.authorId, users.id),
                eq(authorReports.visibility, "public"),
              ),
            ),
        ).as("author_report_count"),
      })
      .from(reports)
      .leftJoin(users, eq(users.id, reports.authorId));
  const list = selectReports()
    .where(where)
    .orderBy(filters.sort === "oldest" ? asc(reports.testedAt) : desc(reports.testedAt), reports.id)
    .limit(reportPageSize)
    .offset((filters.page - 1) * reportPageSize);
  const countMatches = db
    .select({ outcome: reports.outcome, total: count() })
    .from(reports)
    .where(where)
    .groupBy(reports.outcome);
  const stats = db.select(outcomeCounts).from(gameStats).where(eq(gameStats.appId, appId));
  const linked = query.report
    ? ([selectReports().where(and(forGame, query.communityOnly === "1" ? eq(reports.source, "community") : undefined, eq(reports.shortId, query.report)))] as const)
    : [];
  if (filtersApplied.length) {
    const [items, counts, pinned] = await db.batch([list, countMatches, ...linked]);
    return { items, counts, linked: pinned?.[0] ?? null };
  }
  const [items, [summary], pinned] = await db.batch([list, stats, ...linked]);
  const counts = summary
    ? Object.entries(summary)
        .filter(([, total]) => total > 0)
        .map(([outcome, total]) => ({ outcome, total }))
    : await countMatches;
  return { items, counts, linked: pinned?.[0] ?? null };
}

export function refreshStats(db: ReturnType<typeof drizzle>, appId: number) {
  const byOutcome = db.$with("outcome_totals").as(
    db
      .select({
        outcome: reports.outcome,
        total: count().as("outcome_count"),
        latest: max(reports.testedAt).as("outcome_latest"),
      })
      .from(reports)
      .where(and(eq(reports.appId, appId), isPublicReport))
      .groupBy(reports.outcome),
  );
  const totals = db
    .select({
      total: zeroIfMissing(sum(byOutcome.total)).as("report_total"),
      latest: max(byOutcome.latest).as("latest_test"),
    })
    .from(byOutcome)
    .as("totals");
  const countFor = (outcome: typeof reports.$inferSelect.outcome) =>
    zeroIfMissing(
      scalar(db.select({ total: byOutcome.total }).from(byOutcome).where(eq(byOutcome.outcome, outcome))),
    ).as(outcome);
  const summary = db
    .select({
      appId: insertValue(gameStats.appId, appId),
      count: totals.total,
      works: countFor("works"),
      tweaks: countFor("tweaks"),
      issues: countFor("issues"),
      blocked: countFor("blocked"),
      unknown: countFor("unknown"),
      latest: totals.latest,
    })
    .from(totals)
    .where(gte(totals.total, 0));
  return db
    .with(byOutcome)
    .insert(gameStats)
    .select(summary)
    .onConflictDoUpdate({
      target: gameStats.appId,
      set: {
        count: excluded(gameStats.count),
        works: excluded(gameStats.works),
        tweaks: excluded(gameStats.tweaks),
        issues: excluded(gameStats.issues),
        blocked: excluded(gameStats.blocked),
        unknown: excluded(gameStats.unknown),
        latest: excluded(gameStats.latest),
      },
    });
}
