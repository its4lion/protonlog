import type { D1Database } from "@cloudflare/workers-types";
import type { CompatibilityTier, ConfidenceLevel, TrendDirection } from "@protonlog/catalog";

export const ratingWindowMs = 365 * 24 * 60 * 60 * 1000;
const insightWindowMs = 180 * 24 * 60 * 60 * 1000;
const trendWindowMs = 90 * 24 * 60 * 60 * 1000;
const evidenceReports = 15;
const recentReports = 5;
const trendThreshold = 8;

// Imported ProtonDB exports have no author id, so each imported report counts as
// one independent contributor. Community authors count once across all devices.
const refreshSql = `
INSERT INTO rating_stats (app_id, total, works, tweaks, issues, blocked, unknown, contributors, next_expiry)
SELECT ?, count(*), coalesce(sum(outcome = 'works'), 0), coalesce(sum(outcome = 'tweaks'), 0),
  coalesce(sum(outcome = 'issues'), 0), coalesce(sum(outcome = 'blocked'), 0),
  coalesce(sum(outcome = 'unknown'), 0),
  count(DISTINCT CASE WHEN outcome != 'unknown' THEN
    CASE WHEN source = 'community' THEN author_id ELSE 'protondb:' || id END END),
  min(tested_at) + ?
FROM (
  SELECT outcome, tested_at, source, id, author_id, row_number() OVER (
    PARTITION BY source, CASE WHEN source = 'community' THEN author_id ELSE id END,
      CASE WHEN source = 'community' THEN platform ELSE '' END
    ORDER BY tested_at DESC, updated_at DESC, id DESC
  ) AS row_num
  FROM reports WHERE app_id = ? AND visibility = 'public' AND tested_at > ?
) WHERE row_num = 1
ON CONFLICT(app_id) DO UPDATE SET total = excluded.total, works = excluded.works,
  tweaks = excluded.tweaks, issues = excluded.issues, blocked = excluded.blocked,
  unknown = excluded.unknown, contributors = excluded.contributors, next_expiry = excluded.next_expiry`;

function ratingStatement(db: D1Database, appId: number, now: number) {
  return db.prepare(refreshSql).bind(appId, ratingWindowMs, appId, now - ratingWindowMs);
}

// A single author's desktop, deck, and handheld reports remain separate votes,
// but the author contributes only once to the distinct-contributor gate.
const communitySql = `
INSERT INTO community_rating_stats (app_id,total,works,tweaks,issues,blocked,unknown,contributors,report_count,has_history,latest,next_expiry)
SELECT ?, coalesce(sum(CASE WHEN rn=1 AND tested_at > ? THEN 1 ELSE 0 END),0),
  coalesce(sum(CASE WHEN rn=1 AND tested_at > ? AND outcome='works' THEN 1 ELSE 0 END),0),
  coalesce(sum(CASE WHEN rn=1 AND tested_at > ? AND outcome='tweaks' THEN 1 ELSE 0 END),0),
  coalesce(sum(CASE WHEN rn=1 AND tested_at > ? AND outcome='issues' THEN 1 ELSE 0 END),0),
  coalesce(sum(CASE WHEN rn=1 AND tested_at > ? AND outcome='blocked' THEN 1 ELSE 0 END),0),
  coalesce(sum(CASE WHEN rn=1 AND tested_at > ? AND outcome='unknown' THEN 1 ELSE 0 END),0),
  count(DISTINCT CASE WHEN rn=1 AND tested_at > ? AND outcome != 'unknown' THEN author_id END),
  count(*), coalesce(max(CASE WHEN outcome != 'unknown' THEN 1 ELSE 0 END),0), max(tested_at),
  min(CASE WHEN rn=1 AND tested_at > ? THEN tested_at + ? END)
FROM (SELECT tested_at, outcome, author_id, row_number() OVER (PARTITION BY author_id,platform ORDER BY tested_at DESC,updated_at DESC,id DESC) AS rn
  FROM reports WHERE app_id=? AND source='community' AND visibility='public')
WHERE true
ON CONFLICT(app_id) DO UPDATE SET total=excluded.total,works=excluded.works,tweaks=excluded.tweaks,
  issues=excluded.issues,blocked=excluded.blocked,unknown=excluded.unknown,contributors=excluded.contributors,
  report_count=excluded.report_count,has_history=excluded.has_history,latest=excluded.latest,next_expiry=excluded.next_expiry`;

function communityStatement(db: D1Database, appId: number, now: number) {
  const cutoff = now - ratingWindowMs;
  return db
    .prepare(communitySql)
    .bind(appId, cutoff, cutoff, cutoff, cutoff, cutoff, cutoff, cutoff, cutoff, ratingWindowMs, appId);
}

type Counts = {
  total: number;
  works: number;
  tweaks: number;
  issues: number;
  blocked: number;
  unknown: number;
  recent: number;
  devices: number;
  sources: number;
};

type WindowCounts = {
  total: number;
  works: number;
  tweaks: number;
  issues: number;
  blocked: number;
  unknown: number;
  contributors: number;
};

const emptyCounts = (): Counts => ({
  total: 0,
  works: 0,
  tweaks: 0,
  issues: 0,
  blocked: 0,
  unknown: 0,
  recent: 0,
  devices: 0,
  sources: 0,
});

const emptyWindow = (): WindowCounts => ({
  total: 0,
  works: 0,
  tweaks: 0,
  issues: 0,
  blocked: 0,
  unknown: 0,
  contributors: 0,
});

const rated = (counts: Pick<Counts, "total" | "unknown">) => Math.max(0, Number(counts.total) - Number(counts.unknown));

function compatibilityScore(counts: Pick<Counts, "total" | "works" | "tweaks" | "issues" | "unknown">) {
  const total = rated(counts);
  if (!total) return 0;
  return Math.round((Number(counts.works) * 100 + Number(counts.tweaks) * 75 + Number(counts.issues) * 30) / total);
}

function confidenceFor(counts: Counts) {
  const total = rated(counts);
  if (!total)
    return { confidence: "inadequate" as const, confidenceScore: 0 };

  const top = Math.max(counts.works, counts.tweaks, counts.issues, counts.blocked);
  const evidence = Math.min(1, total / evidenceReports);
  const recency = Math.min(1, Number(counts.recent) / recentReports);
  const agreement = Math.min(1, top / total);
  const diversity =
    Math.min(1, Number(counts.devices) / 3) * 0.5 + Math.min(1, Number(counts.sources) / 2) * 0.5;
  const confidenceScore = Math.round(
    100 * (0.4 * evidence + 0.3 * recency + 0.2 * agreement + 0.1 * diversity),
  );
  const confidence: ConfidenceLevel =
    confidenceScore >= 90
      ? "strong"
      : confidenceScore >= 75
        ? "good"
        : confidenceScore >= 60
          ? "moderate"
          : confidenceScore >= 40
            ? "low"
            : "inadequate";
  return { confidence, confidenceScore };
}

function tierFor(counts: WindowCounts): CompatibilityTier {
  const total = rated(counts);
  if (counts.total === 0) return "unrated";
  if (total < 3) return "pending";
  if (counts.contributors < 3) return "pending";
  if (counts.works * 100 >= total * 75 && counts.blocked === 0) return "platinum";
  if ((counts.works + counts.tweaks) * 100 >= total * 75) return "gold";
  if ((counts.works + counts.tweaks) * 2 >= total) return "silver";
  if (counts.blocked * 2 <= total) return "bronze";
  return "borked";
}

function trendFor(recent: WindowCounts, previous: WindowCounts): TrendDirection {
  if (recent.contributors < 3 || previous.contributors < 3) return "unknown";
  if (rated(recent) < 3 || rated(previous) < 3) return "unknown";
  const difference = compatibilityScore(recent) - compatibilityScore(previous);
  if (difference >= trendThreshold) return "up";
  if (difference <= -trendThreshold) return "down";
  return "stable";
}

const insightSql = (communityOnly: boolean) => `
WITH deduped AS (
  SELECT outcome, tested_at, platform, source
  FROM (
    SELECT outcome, tested_at, platform, source, row_number() OVER (
      PARTITION BY source, CASE WHEN source = 'community' THEN author_id ELSE id END,
        CASE WHEN source = 'community' THEN platform ELSE '' END
      ORDER BY tested_at DESC, updated_at DESC, id DESC
    ) AS row_num
    FROM reports
    WHERE app_id = ? AND visibility = 'public' AND tested_at > ?
      ${communityOnly ? "AND source = 'community'" : ""}
  )
  WHERE row_num = 1
)
SELECT count(*) AS total,
  coalesce(sum(CASE WHEN outcome = 'works' THEN 1 ELSE 0 END), 0) AS works,
  coalesce(sum(CASE WHEN outcome = 'tweaks' THEN 1 ELSE 0 END), 0) AS tweaks,
  coalesce(sum(CASE WHEN outcome = 'issues' THEN 1 ELSE 0 END), 0) AS issues,
  coalesce(sum(CASE WHEN outcome = 'blocked' THEN 1 ELSE 0 END), 0) AS blocked,
  coalesce(sum(CASE WHEN outcome = 'unknown' THEN 1 ELSE 0 END), 0) AS unknown,
  coalesce(sum(CASE WHEN outcome != 'unknown' AND tested_at > ? THEN 1 ELSE 0 END), 0) AS recent,
  count(DISTINCT platform) AS devices,
  count(DISTINCT source) AS sources
FROM deduped`;

const windowSql = (communityOnly: boolean) => `
WITH windowed AS (
  SELECT outcome, tested_at, source, id, author_id,
    CASE WHEN tested_at > ? THEN 'recent' ELSE 'previous' END AS bucket,
    row_number() OVER (
      PARTITION BY CASE WHEN tested_at > ? THEN 'recent' ELSE 'previous' END, source,
        CASE WHEN source = 'community' THEN author_id ELSE id END,
        CASE WHEN source = 'community' THEN platform ELSE '' END
      ORDER BY tested_at DESC, updated_at DESC, id DESC
    ) AS row_num
  FROM reports
  WHERE app_id = ? AND visibility = 'public' AND tested_at > ?
    ${communityOnly ? "AND source = 'community'" : ""}
)
SELECT bucket, count(*) AS total,
  coalesce(sum(CASE WHEN outcome = 'works' THEN 1 ELSE 0 END), 0) AS works,
  coalesce(sum(CASE WHEN outcome = 'tweaks' THEN 1 ELSE 0 END), 0) AS tweaks,
  coalesce(sum(CASE WHEN outcome = 'issues' THEN 1 ELSE 0 END), 0) AS issues,
  coalesce(sum(CASE WHEN outcome = 'blocked' THEN 1 ELSE 0 END), 0) AS blocked,
  coalesce(sum(CASE WHEN outcome = 'unknown' THEN 1 ELSE 0 END), 0) AS unknown,
  count(DISTINCT CASE WHEN outcome != 'unknown' THEN
    CASE WHEN source = 'community' THEN author_id ELSE 'protondb:' || id END END) AS contributors
FROM windowed WHERE row_num = 1 GROUP BY bucket`;

async function countsFor(db: D1Database, appId: number, now: number, communityOnly: boolean) {
  const result = await db
    .prepare(insightSql(communityOnly))
    .bind(appId, now - ratingWindowMs, now - insightWindowMs)
    .all<Counts>();
  const row = result.results?.[0];
  return row ? { ...emptyCounts(), ...row } : emptyCounts();
}

async function windowsFor(db: D1Database, appId: number, now: number, communityOnly: boolean) {
  const result = await db
    .prepare(windowSql(communityOnly))
    .bind(now - trendWindowMs, now - trendWindowMs, appId, now - insightWindowMs)
    .all<WindowCounts & { bucket: string }>();
  const recent = result.results?.find((row) => row.bucket === "recent") ?? emptyWindow();
  const previous = result.results?.find((row) => row.bucket === "previous") ?? emptyWindow();
  return { recent, previous };
}

async function insightsFor(db: D1Database, appId: number, now: number, communityOnly: boolean) {
  const counts = await countsFor(db, appId, now, communityOnly);
  const windows = await windowsFor(db, appId, now, communityOnly);
  const { confidence, confidenceScore } = confidenceFor(counts);
  return {
    score: compatibilityScore(counts),
    confidence,
    confidenceScore,
    trendingTier: tierFor(windows.recent),
    trend: trendFor(windows.recent, windows.previous),
    recent: counts.recent,
    devices: counts.devices,
    sources: counts.sources,
  };
}

export async function refreshRating(db: D1Database, appId: number, now = Date.now()) {
  await db.batch([ratingStatement(db, appId, now), communityStatement(db, appId, now)]);
  await refreshInsights(db, appId, now);
}

export async function refreshInsights(db: D1Database, appId: number, now = Date.now()) {
  const [overall, community] = await Promise.all([
    insightsFor(db, appId, now, false),
    insightsFor(db, appId, now, true),
  ]);
  await db.batch([
    db
      .prepare(
        `UPDATE rating_stats SET score = ?, confidence = ?, confidence_score = ?, trending_tier = ?, trend = ?, recent = ?, devices = ?, sources = ?, insights_updated_at = ? WHERE app_id = ?`,
      )
      .bind(
        overall.score,
        overall.confidence,
        overall.confidenceScore,
        overall.trendingTier,
        overall.trend,
        overall.recent,
        overall.devices,
        overall.sources,
        now,
        appId,
      ),
    db
      .prepare(
        `UPDATE community_rating_stats SET score = ?, confidence = ?, confidence_score = ?, trending_tier = ?, trend = ?, recent = ?, devices = ?, sources = ?, insights_updated_at = ? WHERE app_id = ?`,
      )
      .bind(
        community.score,
        community.confidence,
        community.confidenceScore,
        community.trendingTier,
        community.trend,
        community.recent,
        community.devices,
        community.sources,
        now,
        appId,
      ),
  ]);
}

export async function expireRatings(db: D1Database, now = Date.now()) {
  const due = await db
    .prepare(
      "SELECT app_id FROM rating_stats WHERE next_expiry <= ? OR insights_updated_at IS NULL ORDER BY next_expiry LIMIT 200",
    )
    .bind(now)
    .all<{ app_id: number }>();
  if (!due.results.length) return 0;
  await db.batch(
    due.results.flatMap(({ app_id }) => [ratingStatement(db, app_id, now), communityStatement(db, app_id, now)]),
  );
  for (const { app_id } of due.results) await refreshInsights(db, app_id, now);
  return due.results.length;
}
