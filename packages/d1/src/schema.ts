import { minimumContributors, minimumRatedReports, type ReportDetails, strongMajority } from "@protonlog/catalog";
import { sql } from "drizzle-orm";
import { check, index, integer, sqliteTable, sqliteView, text, unique } from "drizzle-orm/sqlite-core";
import { user } from "./auth-schema";

export { account, authSchema, session, user, verification } from "./auth-schema";

const platform = (name?: string) =>
  name
    ? text(name, { enum: ["deck", "desktop", "handheld", "unknown"] })
    : text({ enum: ["deck", "desktop", "handheld", "unknown"] });
const runner = (name?: string) =>
  name
    ? text(name, { enum: ["official", "experimental", "ge", "native", "custom", "unknown"] })
    : text({ enum: ["official", "experimental", "ge", "native", "custom", "unknown"] });
const outcome = (name?: string) =>
  name
    ? text(name, { enum: ["works", "tweaks", "issues", "blocked", "unknown"] })
    : text({ enum: ["works", "tweaks", "issues", "blocked", "unknown"] });
const visibility = (name?: string) =>
  name
    ? text(name, { enum: ["public", "hidden", "author-deleted"] })
    : text({ enum: ["public", "hidden", "author-deleted"] });
const reportSource = (name?: string) =>
  name ? text(name, { enum: ["protondb", "community"] }) : text({ enum: ["protondb", "community"] });
const deckStatus = (name?: string) =>
  name
    ? text(name, { enum: ["verified", "playable", "unsupported", "unknown"] })
    : text({ enum: ["verified", "playable", "unsupported", "unknown"] });
const confidence = (name?: string) =>
  name
    ? text(name, { enum: ["inadequate", "low", "moderate", "good", "strong"] })
    : text({ enum: ["inadequate", "low", "moderate", "good", "strong"] });
const trendDirection = (name?: string) =>
  name
    ? text(name, { enum: ["up", "down", "stable", "unknown"] })
    : text({ enum: ["up", "down", "stable", "unknown"] });
const compatibilityTier = (name?: string) =>
  name
    ? text(name, {
        enum: ["native", "platinum", "gold", "silver", "bronze", "borked", "pending", "outdated", "unrated"],
      })
    : text({
        enum: ["native", "platinum", "gold", "silver", "bronze", "borked", "pending", "outdated", "unrated"],
      });

export const games = sqliteTable(
  "games",
  {
    appId: integer("app_id").primaryKey(),
    title: text().notNull(),
    description: text(),
    imageUrl: text("image_url"),
    genres: text({ mode: "json" }).$type<string[]>().notNull().default([]),
    nativeLinux: integer("native_linux", { mode: "boolean" }),
    antiCheat: integer("anti_cheat", { mode: "boolean" }),
    deckStatus: deckStatus("deck_status"),
    releaseDate: text("release_date"),
    metadataAt: integer("metadata_at", { mode: "timestamp_ms" }),
    platformsCheckedAt: integer("platforms_checked_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).default(sql`(unixepoch() * 1000)`).notNull(),
  },
  (table) => [
    index("games_title_idx").on(table.title),
    index("games_platforms_checked_idx").on(table.platformsCheckedAt),
    index("games_title_nocase_idx").on(sql`${sql.identifier(table.title.name)} COLLATE NOCASE`, table.title),
    index("games_release_title_idx").on(sql`${sql.identifier(table.releaseDate.name)} DESC`, table.title),
    index("games_deck_title_idx").on(
      table.deckStatus,
      sql`${sql.identifier(table.title.name)} COLLATE NOCASE`,
      table.title,
    ),
    check("positive_app_id", sql`${table.appId} > 0`),
  ],
);

export const devices = sqliteTable(
  "devices",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text().notNull(),
    platform: platform().notNull(),
    distro: text(),
    kernel: text(),
    gpuDriver: text("gpu_driver"),
    cpu: text(),
    gpu: text(),
    ram: text(),
  },
  (table) => [index("devices_user_idx").on(table.userId)],
);

export const reports = sqliteTable(
  "reports",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    shortId: text("short_id").unique(),
    appId: integer("app_id")
      .notNull()
      .references(() => games.appId),
    authorId: text("author_id").references(() => user.id, { onDelete: "cascade" }),
    source: reportSource().notNull(),
    visibility: visibility().notNull().default("public"),
    testedAt: integer("tested_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).default(sql`(unixepoch() * 1000)`).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).default(sql`(unixepoch() * 1000)`).notNull(),
    platform: platform().notNull(),
    runner: runner().notNull(),
    outcome: outcome().notNull(),
    protonVersion: text("proton_version"),
    gameVersion: text("game_version"),
    distro: text(),
    cpu: text(),
    gpu: text(),
    ram: text(),
    notes: text(),
    launchOptions: text("launch_options"),
    fps: integer(),
    details: text({ mode: "json" }).$type<ReportDetails>(),
  },
  (table) => [
    index("reports_game_public_test_idx")
      .on(table.appId, table.testedAt, table.id)
      .where(sql`${table.visibility} = 'public'`),
    index("reports_public_date_idx").on(table.testedAt, table.id).where(sql`${table.visibility} = 'public'`),
    index("reports_author_idx").on(table.authorId, table.createdAt).where(sql`${table.authorId} IS NOT NULL`),
    check(
      "report_source_fields",
      sql`(${table.source} = 'protondb' AND ${table.authorId} IS NULL) OR (${table.source} = 'community' AND ${table.authorId} IS NOT NULL)`,
    ),
  ],
);

export const reportCreations = sqliteTable(
  "report_creations",
  {
    id: text().primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    appId: integer("app_id").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" })
      .default(sql`(unixepoch() * 1000)`)
      .notNull(),
  },
  (table) => [index("report_creations_user_idx").on(table.userId, table.createdAt)],
);

export const gameStats = sqliteTable(
  "game_stats",
  {
    appId: integer("app_id")
      .primaryKey()
      .references(() => games.appId, { onDelete: "cascade" }),
    count: integer("total").notNull(),
    works: integer().notNull(),
    tweaks: integer().notNull(),
    issues: integer().notNull(),
    blocked: integer().notNull(),
    unknown: integer().notNull(),
    latest: integer({ mode: "timestamp_ms" }),
  },
  (table) => [index("game_stats_count_idx").on(table.count), index("game_stats_latest_idx").on(table.latest)],
);

export const ratingStats = sqliteTable(
  "rating_stats",
  {
    appId: integer("app_id")
      .primaryKey()
      .references(() => games.appId, { onDelete: "cascade" }),
    total: integer().notNull(),
    works: integer().notNull(),
    tweaks: integer().notNull(),
    issues: integer().notNull(),
    blocked: integer().notNull(),
    unknown: integer().notNull(),
    contributors: integer().notNull().default(0),
    nextExpiry: integer("next_expiry"),
    score: integer().notNull().default(0),
    confidence: confidence().notNull().default("inadequate"),
    confidenceScore: integer("confidence_score").notNull().default(0),
    trendingTier: compatibilityTier("trending_tier").notNull().default("unrated"),
    trend: trendDirection().notNull().default("unknown"),
    recent: integer().notNull().default(0),
    devices: integer().notNull().default(0),
    sources: integer().notNull().default(0),
    insightsUpdatedAt: integer("insights_updated_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("rating_stats_expiry_idx").on(table.nextExpiry)],
);

export const communityRatingStats = sqliteTable(
  "community_rating_stats",
  {
    appId: integer("app_id")
      .primaryKey()
      .references(() => games.appId, { onDelete: "cascade" }),
    total: integer().notNull(),
    works: integer().notNull(),
    tweaks: integer().notNull(),
    issues: integer().notNull(),
    blocked: integer().notNull(),
    unknown: integer().notNull(),
    contributors: integer().notNull().default(0),
    reportCount: integer("report_count").notNull(),
    hasHistory: integer("has_history").notNull(),
    latest: integer({ mode: "timestamp_ms" }),
    nextExpiry: integer("next_expiry"),
    score: integer().notNull().default(0),
    confidence: confidence().notNull().default("inadequate"),
    confidenceScore: integer("confidence_score").notNull().default(0),
    trendingTier: compatibilityTier("trending_tier").notNull().default("unrated"),
    trend: trendDirection().notNull().default("unknown"),
    recent: integer().notNull().default(0),
    devices: integer().notNull().default(0),
    sources: integer().notNull().default(0),
    insightsUpdatedAt: integer("insights_updated_at", { mode: "timestamp_ms" }),
  },
  (table) => [index("community_rating_stats_expiry_idx").on(table.nextExpiry)],
);

export const flags = sqliteTable(
  "report_flags",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    reportId: text("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    reason: text().notNull(),
    detail: text().notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).default(sql`(unixepoch() * 1000)`).notNull(),
    resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
  },
  (table) => [unique().on(table.reportId, table.userId)],
);

export const moderationHistory = sqliteTable(
  "moderation_history",
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    actorId: text("actor_id").references(() => user.id, { onDelete: "set null" }),
    targetUserId: text("target_user_id").references(() => user.id, { onDelete: "set null" }),
    reportId: text("report_id"),
    appId: integer("app_id"),
    action: text().notNull(),
    reason: text(),
    flagsSnapshot: text("flags_snapshot"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).default(sql`(unixepoch() * 1000)`).notNull(),
  },
  (table) => [index("moderation_history_target_idx").on(table.targetUserId, table.createdAt)],
);

export const cacheState = sqliteTable("cache_state", {
  key: text().primaryKey().notNull(),
  value: integer().notNull(),
});

export const importRuns = sqliteTable("import_runs", {
  version: text().primaryKey(),
  archive: text().notNull(),
  status: text().notNull(),
  added: integer().notNull().default(0),
  skipped: integer().notNull().default(0),
  rejected: integer().notNull().default(0),
  startedAt: integer("started_at", { mode: "timestamp_ms" }).default(sql`(unixepoch() * 1000)`).notNull(),
  finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
});

// Static SQLite calculations can be queried like other schema objects.
const ratedReports = sql`coalesce(${ratingStats.total} - ${ratingStats.unknown}, 0)`;
const positiveReports = sql`coalesce(${ratingStats.works} + ${ratingStats.tweaks}, 0)`;
const catalogTier = sql`CASE
  WHEN ${games.nativeLinux} = 1 THEN 'native'
  WHEN ${ratedReports} = 0 AND coalesce(${gameStats.count} - ${gameStats.unknown}, 0) > 0 THEN 'outdated'
  WHEN ${ratedReports} = 0 THEN 'unrated'
  WHEN ${ratedReports} < ${minimumRatedReports} THEN 'pending'
  WHEN coalesce(${ratingStats.contributors}, 0) < ${minimumContributors} THEN 'pending'
  WHEN ${ratingStats.works} * 100 >= ${ratedReports} * ${strongMajority} AND ${ratingStats.blocked} = 0 THEN 'platinum'
  WHEN ${positiveReports} * 100 >= ${ratedReports} * ${strongMajority} THEN 'gold'
  WHEN ${positiveReports} * 2 >= ${ratedReports} THEN 'silver'
  WHEN ${ratingStats.blocked} * 2 <= ${ratedReports} THEN 'bronze' ELSE 'borked' END`;

export const catalogGames = sqliteView("catalog_games", {
  appId: integer("app_id").notNull(),
  title: text().notNull(),
  description: text(),
  imageUrl: text("image_url"),
  genres: text().notNull(),
  nativeLinux: integer("native_linux"),
  antiCheat: integer("anti_cheat"),
  deckStatus: deckStatus("deck_status"),
  releaseDate: text("release_date"),
  metadataAt: integer("metadata_at"),
  createdAt: integer("created_at").notNull(),
  reportCount: integer("report_count").notNull(),
  latestReport: integer("latest_report"),
  tier: text().notNull(),
  score: integer().notNull(),
  confidence: confidence().notNull(),
  confidenceScore: integer("confidence_score").notNull(),
  trendingTier: compatibilityTier("trending_tier").notNull(),
  trend: trendDirection().notNull(),
  recent: integer().notNull(),
  devices: integer().notNull(),
  sources: integer().notNull(),
  sortTitle: text("sort_title").notNull(),
  sortReportCount: integer("sort_report_count"),
  sortRecommended: integer("sort_recommended"),
  sortBlocked: integer("sort_blocked"),
  sortTier: integer("sort_tier").notNull(),
  recommended: integer().notNull(),
  recommendedBucket: integer("recommended_bucket").notNull(),
  playable: integer({ mode: "boolean" }).notNull(),
  hasIssues: integer("has_issues", { mode: "boolean" }),
}).as(sql`SELECT ${games}.*,
  coalesce(${gameStats.count}, 0) AS report_count,
  ${gameStats.latest} AS latest_report,
  ${catalogTier} AS tier,
  coalesce(${ratingStats.score}, 0) AS score,
  coalesce(${ratingStats.confidence}, 'inadequate') AS confidence,
  coalesce(${ratingStats.confidenceScore}, 0) AS confidence_score,
  coalesce(${ratingStats.trendingTier}, 'unrated') AS trending_tier,
  coalesce(${ratingStats.trend}, 'unknown') AS trend,
  coalesce(${ratingStats.recent}, 0) AS recent,
  coalesce(${ratingStats.devices}, 0) AS devices,
  coalesce(${ratingStats.sources}, 0) AS sources,
  ${games.title} COLLATE NOCASE AS sort_title,
  ${gameStats.count} AS sort_report_count,
  ${positiveReports} AS sort_recommended,
  coalesce(${ratingStats.blocked}, 0) AS sort_blocked,
  instr('|native|platinum|gold|silver|bronze|borked|pending|outdated|unrated|', '|' || (${catalogTier}) || '|') AS sort_tier,
  ${positiveReports} AS recommended,
  min(3, ${positiveReports}) AS recommended_bucket,
  ${positiveReports} * 2 > ${ratedReports} AS playable,
  (coalesce(${ratingStats.issues}, 0) + coalesce(${ratingStats.blocked}, 0)) * 2 > ${ratedReports} AS has_issues
  FROM ${games} LEFT JOIN ${gameStats} ON ${gameStats.appId} = ${games.appId} LEFT JOIN ${ratingStats} ON ${ratingStats.appId} = ${games.appId}`);

export const gameGenres = sqliteView("game_genres", {
  appId: integer("app_id").notNull(),
  genre: text().notNull(),
}).as(sql`SELECT ${games.appId} AS app_id, value AS genre FROM ${games}, json_each(${games.genres})`);
