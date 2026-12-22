import { authFor } from "@protonlog/auth";
import { flags, games, moderationHistory, reports, user as users } from "@protonlog/d1";
import { storedValue } from "@protonlog/d1/sqlite";
import { and, asc, count, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { alias } from "drizzle-orm/sqlite-core";
import { Hono } from "hono";
import type { App } from "../env";
import { body } from "../lib/request";
import { bumpContentVersion } from "../services/cache";
import { refreshStats } from "../services/catalog";
import { refreshRating } from "../services/rating";
import { ownedReportFields } from "../services/report-fields";
import { userFields, viewer } from "../services/session";

const moderates = (user: Awaited<ReturnType<typeof viewer>>) =>
  user?.role === "admin" || user?.role === "moderator";

const flagIdentityFields = ["user_id", "user_name", "user_avatar", "user_steam_id"] as const;

// Flagger identities are only revealed to admins; moderators see the reason and
// detail so they can judge the flag without exposing who submitted it.
function redactFlags(raw: string) {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return raw;
    return JSON.stringify(
      parsed.map((flag) => {
        if (!flag || typeof flag !== "object" || Array.isArray(flag)) return flag;
        const rest = { ...(flag as Record<string, unknown>) };
        for (const field of flagIdentityFields) delete rest[field];
        return { ...rest, redacted: true };
      }),
    );
  } catch {
    return raw;
  }
}
const redactFlagsOrNull = (raw: string | null) => (raw === null ? null : redactFlags(raw));

export const moderationRoutes = new Hono<App>();

moderationRoutes.get("/api/moderation", async (c) => {
  const actor = await viewer(c, true);
  if (!moderates(actor)) return c.json({ error: "Moderator access required." }, 403);
  const db = drizzle(c.env.DB);
  const view = c.req.query("view") ?? "all";
  if (!["all", "flagged", "deleted"].includes(view))
    return c.json({ error: "Invalid queue view." }, 400);
  const rawPage = Number(c.req.query("page") ?? "1");
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 && rawPage <= 10000 ? rawPage : 1;
  const reason = c.req.query("reason") ?? "all";
  const age = c.req.query("age") ?? "all";
  const sort = c.req.query("sort") ?? "oldest";
  if (
    !["all", "spam", "harassment", "privacy", "wrong-game", "other"].includes(reason) ||
    !["all", "day", "week", "month"].includes(age) ||
    !["oldest", "newest", "most-flags"].includes(sort)
  )
    return c.json({ error: "Invalid filter or sort." }, 400);
  const flagged = and(
    sql`${reports.visibility} != 'hidden'`,
    inArray(reports.id, db.select({ id: flags.reportId }).from(flags).where(isNull(flags.resolvedAt))),
  );
  const deleted = and(
    eq(reports.visibility, "hidden"),
    inArray(
      reports.id,
      db
        .select({ id: moderationHistory.reportId })
        .from(moderationHistory)
        .where(
          and(
            inArray(moderationHistory.action, ["report-delete", "report-delete-pending"]),
            sql`${moderationHistory.expiresAt} > ${Date.now()}`,
          ),
        ),
    ),
  );
  const queue = flagged;
  const flagFilter =
    reason !== "all" || age !== "all"
      ? inArray(
          reports.id,
          db
            .select({ id: flags.reportId })
            .from(flags)
            .where(
              and(
                isNull(flags.resolvedAt),
                reason !== "all" ? eq(flags.reason, reason) : undefined,
                age !== "all"
                  ? sql`${flags.createdAt} >= ${Date.now() - (age === "day" ? 1 : age === "week" ? 7 : 30) * 86400000}`
                  : undefined,
              ),
            ),
        )
      : undefined;
  const selected = and(
    view === "deleted" ? deleted : queue,
    view === "deleted" ? undefined : flagFilter,
  );
  const flagCount = sql<number>`(SELECT count(*) FROM report_flags WHERE report_id = ${reports.id} AND resolved_at IS NULL)`;
  const [items, selectedTotal, totals] = await db.batch([
    db
      .select({
        ...ownedReportFields,
        title: games.title,
        flags:
          sql<string>`(SELECT json_group_array(json_object('id', f.id, 'reason', f.reason, 'detail', f.detail, 'created_at', f.created_at, 'user_id', u.id, 'user_name', u.name, 'user_avatar', u.image, 'user_steam_id', u.steam_id)) FROM report_flags f LEFT JOIN user u ON u.id = f.user_id WHERE f.report_id = ${reports.id} AND f.resolved_at IS NULL)`.as(
            "flags",
          ),
        author_id: reports.authorId,
        author_steam_id: users.steamId,
        author_avatar: users.image,
        deleted_at: sql<
          number | null
        >`(SELECT h.created_at FROM moderation_history h WHERE h.report_id = ${reports.id} AND h.action IN ('report-delete','report-delete-pending') AND h.expires_at IS NOT NULL ORDER BY h.created_at DESC, h.id DESC LIMIT 1)`,
        delete_expires_at: sql<
          number | null
        >`(SELECT h.expires_at FROM moderation_history h WHERE h.report_id = ${reports.id} AND h.action IN ('report-delete','report-delete-pending') AND h.expires_at IS NOT NULL ORDER BY h.created_at DESC, h.id DESC LIMIT 1)`,
        delete_reason: sql<
          string | null
        >`(SELECT h.reason FROM moderation_history h WHERE h.report_id = ${reports.id} AND h.action IN ('report-delete','report-delete-pending') AND h.expires_at IS NOT NULL ORDER BY h.created_at DESC, h.id DESC LIMIT 1)`,
        deleted_by: sql<
          string | null
        >`(SELECT u.name FROM moderation_history h LEFT JOIN user u ON u.id = h.actor_id WHERE h.report_id = ${reports.id} AND h.action IN ('report-delete','report-delete-pending') AND h.expires_at IS NOT NULL ORDER BY h.created_at DESC, h.id DESC LIMIT 1)`,
        author_name: sql<string | null>`${users.name}`.as("author_name"),
      })
      .from(reports)
      .innerJoin(games, eq(games.appId, reports.appId))
      .leftJoin(users, eq(users.id, reports.authorId))
      .where(selected)
      .orderBy(
        sort === "most-flags"
          ? desc(flagCount)
          : sort === "newest"
            ? desc(reports.updatedAt)
            : asc(reports.updatedAt),
        asc(reports.id),
      )
      .limit(10)
      .offset((page - 1) * 10),
    db.select({ value: count() }).from(reports).where(selected),
    db
      .select({
        total: count(),
        flagged: sql<number>`coalesce(sum(case when ${flagged} then 1 else 0 end), 0)`,
      })
      .from(reports)
      .where(queue),
  ]);
  const counts = totals[0];
  const visibleItems =
    actor?.role === "admin"
      ? items
      : items.map((item) => ({ ...item, flags: redactFlags(item.flags) }));
  return c.json({ items: visibleItems, counts, page, pageSize: 10, total: selectedTotal[0].value });
});
moderationRoutes.get("/api/moderation/history", async (c) => {
  const actor = await viewer(c, true);
  if (!moderates(actor)) return c.json({ error: "Moderator access required." }, 403);
  const page = Math.max(1, Math.min(10000, Number.parseInt(c.req.query("page") ?? "1", 10) || 1));
  const db = drizzle(c.env.DB);
  const target = alias(users, "history_target");
  const action = c.req.query("action") ?? "all";
  const age = c.req.query("age") ?? "all";
  const field = c.req.query("field") ?? "all";
  const query = (c.req.query("q") ?? "").trim().slice(0, 100);
  if (!['all', 'delete', 'restore', 'dismiss', 'permanent', 'public'].includes(action) || !['all', '7', '30', '90'].includes(age) || !['all', 'game', 'moderator', 'contributor'].includes(field)) return c.json({ error: "Invalid history filter." }, 400);
  const term = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
  const gameMatch = sql`${games.title} LIKE ${term} ESCAPE '\\' OR CAST(${moderationHistory.appId} AS TEXT) LIKE ${term} ESCAPE '\\'`;
  const actorMatch = sql`${users.name} LIKE ${term} ESCAPE '\\' OR ${users.steamId} LIKE ${term} ESCAPE '\\'`;
  const targetMatch = sql`${target.name} LIKE ${term} ESCAPE '\\' OR ${target.steamId} LIKE ${term} ESCAPE '\\'`;
  const matches = and(
    sql`${moderationHistory.action} LIKE 'report-%'`,
    action === 'delete' ? inArray(moderationHistory.action, ['report-delete', 'report-delete-pending', 'report-author-delete']) : action !== 'all' ? eq(moderationHistory.action, `report-${action}`) : undefined,
    age !== 'all' ? sql`${moderationHistory.createdAt} >= ${Date.now() - Number(age) * 86400000}` : undefined,
    query ? field === 'game' ? gameMatch : field === 'moderator' ? actorMatch : field === 'contributor' ? targetMatch : or(gameMatch, actorMatch, targetMatch) : undefined,
  );
  const [items, totals] = await db.batch([
    db
      .select({
        id: moderationHistory.id,
        action: moderationHistory.action,
        reason: moderationHistory.reason,
        report_id: moderationHistory.reportId,
        report_short_id: reports.shortId,
        report_source: reports.source,
        target_user_id: sql<string | null>`${target.id}`.as("target_user_id"),
        target_steam_id: sql<string | null>`${target.steamId}`.as("target_steam_id"),
        target_name: sql<string | null>`${target.name}`.as("target_name"),
        target_avatar: sql<string | null>`${target.image}`.as("target_avatar"),
        app_id: moderationHistory.appId,
        game_title: games.title,
        report_visibility: reports.visibility,
        created_at: storedValue<number>(moderationHistory.createdAt),
        actor_name: sql<string | null>`${users.name}`.as("actor_name"),
        actor_id: sql<string | null>`${users.id}`.as("actor_id"),
        actor_steam_id: sql<string | null>`${users.steamId}`.as("actor_steam_id"),
        actor_avatar: sql<string | null>`${users.image}`.as("actor_avatar"),
        flags_snapshot: moderationHistory.flagsSnapshot,
        retained_flags: sql<string>`(SELECT json_group_array(json_object('id', f.id, 'reason', f.reason, 'detail', f.detail, 'created_at', f.created_at, 'resolved_at', f.resolved_at, 'user_id', f.user_id, 'user_name', f.user_name, 'user_steam_id', f.user_steam_id)) FROM (SELECT rf.id, rf.reason, rf.detail, rf.created_at, rf.resolved_at, u.id AS user_id, u.name AS user_name, u.steam_id AS user_steam_id FROM report_flags rf LEFT JOIN user u ON u.id = rf.user_id WHERE rf.report_id = ${moderationHistory.reportId} ORDER BY rf.created_at DESC LIMIT 10) f)`,
      })
      .from(moderationHistory)
      .leftJoin(users, eq(users.id, moderationHistory.actorId))
      .leftJoin(target, eq(target.id, moderationHistory.targetUserId))
      .leftJoin(games, eq(games.appId, moderationHistory.appId))
      .leftJoin(reports, eq(reports.id, moderationHistory.reportId))
      .where(matches)
      .orderBy(desc(moderationHistory.createdAt), desc(moderationHistory.id))
      .limit(10)
      .offset((page - 1) * 10),
    db.select({ value: count() }).from(moderationHistory)
      .leftJoin(users, eq(users.id, moderationHistory.actorId))
      .leftJoin(target, eq(target.id, moderationHistory.targetUserId))
      .leftJoin(games, eq(games.appId, moderationHistory.appId))
      .where(matches),
  ]);
  // Older snapshots only contain internal IDs. Resolve them against existing accounts
  // so their historical flaggers can still link to the Steam-ID moderation page.
  const snapshots = items.map((item) => {
    try {
      const value: unknown = JSON.parse(item.flags_snapshot ?? "null");
      return Array.isArray(value) ? value as Record<string, unknown>[] : null;
    } catch { return null; }
  });
  const flaggerIds = [...new Set(snapshots.flatMap((snapshot) => (snapshot ?? []).flatMap((flag) =>
    flag && typeof flag === "object" && typeof flag.user_id === "string" ? [flag.user_id] : [],
  )))];
  const flaggers = flaggerIds.length ? await db.select({ id: users.id, steamId: users.steamId, name: users.name }).from(users).where(sql`${users.id} IN (SELECT value FROM json_each(${JSON.stringify(flaggerIds)}))`) : [];
  const identities = new Map(flaggers.map((flagger) => [flagger.id, flagger]));
  const enrichedItems = items.map((item, index) => ({
    ...item,
    flags_snapshot: snapshots[index] ? JSON.stringify(snapshots[index].map((flag) => {
      if (!flag || typeof flag !== "object") return flag;
      const identity = typeof flag.user_id === "string" ? identities.get(flag.user_id) : undefined;
      return {
        ...flag,
        user_name: identity?.name ?? (typeof flag.user_name === "string" ? flag.user_name : null),
        user_steam_id: identity?.steamId ?? null,
      };
    })) : item.flags_snapshot,
  }));
  const visibleItems =
    actor?.role === "admin"
      ? enrichedItems
      : enrichedItems.map((item) => ({
          ...item,
          flags_snapshot: redactFlagsOrNull(item.flags_snapshot),
          retained_flags: redactFlags(item.retained_flags),
        }));
  return c.json({ items: visibleItems, total: totals[0].value, page, pageSize: 10 });
});
moderationRoutes.get("/api/moderation/history/:id/related", async (c) => {
  if (!moderates(await viewer(c, true))) return c.json({ error: "Moderator access required." }, 403);
  const db = drizzle(c.env.DB);
  const entry = await db.select({ report_id: moderationHistory.reportId }).from(moderationHistory).where(eq(moderationHistory.id, c.req.param("id"))).get();
  if (!entry?.report_id) return c.json({ items: [] });
  const items = await db.select({ id: moderationHistory.id, action: moderationHistory.action, reason: moderationHistory.reason, created_at: storedValue<number>(moderationHistory.createdAt), actor_name: users.name }).from(moderationHistory).leftJoin(users, eq(users.id, moderationHistory.actorId)).where(and(eq(moderationHistory.reportId, entry.report_id), sql`${moderationHistory.action} LIKE 'report-%'`)).orderBy(desc(moderationHistory.createdAt), desc(moderationHistory.id)).limit(30);
  return c.json({ items });
});
moderationRoutes.post("/api/moderation/:id", async (c) => {
  const actor = await viewer(c, true);
  if (!moderates(actor) || !actor) return c.json({ error: "Moderator access required." }, 403);
  const { decision, reason } = await body(c);
  if (decision === "delete" && (typeof reason !== "string" || !reason.trim() || reason.length > 500))
    return c.json({ error: "Enter a deletion reason (up to 500 characters)." }, 400);
  if (!["delete", "dismiss", "restore", "permanent"].includes(decision))
    return c.json({ error: "Invalid decision." }, 400);
  if (decision === "permanent" && actor.role !== "admin")
    return c.json({ error: "Only admins can permanently delete reports." }, 403);
  const id = c.req.param("id");
  const db = drizzle(c.env.DB);
  const report = await db
    .select({ app_id: reports.appId, author_id: reports.authorId, visibility: reports.visibility })
    .from(reports)
    .where(eq(reports.id, id))
    .get();
  if (!report) return c.json({ error: "Report not found." }, 404);
  if (report.author_id === actor.id)
    return c.json({ error: "You cannot moderate your own report. Ask another moderator or admin." }, 403);
  if (decision === "restore") {
    const authorDeleted = await db
      .select({ id: moderationHistory.id })
      .from(moderationHistory)
      .where(
        and(eq(moderationHistory.reportId, id), eq(moderationHistory.action, "report-author-delete")),
      )
      .get();
    if (authorDeleted)
      return c.json({ error: "The author deleted this report; it cannot be restored." }, 409);
  }
  const now = new Date();
  const resolveFlags = db
    .update(flags)
    .set({ resolvedAt: now })
    .where(and(eq(flags.reportId, id), isNull(flags.resolvedAt)));
  const activeDeletion = await db
    .select({
      id: moderationHistory.id,
      expiresAt: moderationHistory.expiresAt,
      reason: moderationHistory.reason,
      action: moderationHistory.action,
    })
    .from(moderationHistory)
    .where(
      and(
        eq(moderationHistory.reportId, id),
        inArray(moderationHistory.action, ["report-delete", "report-delete-pending"]),
        sql`${moderationHistory.expiresAt} IS NOT NULL`,
      ),
    )
    .orderBy(desc(moderationHistory.createdAt))
    .get();
  if (
    (decision === "restore" || decision === "permanent") &&
    (!activeDeletion ||
      report.visibility !== "hidden" ||
      (decision === "restore" && (!activeDeletion.expiresAt || activeDeletion.expiresAt <= now)))
  )
    return c.json({ error: "Report is not available for recovery." }, 409);
  if (decision === "dismiss" && report.visibility === "hidden")
    return c.json({ error: "Restore the report before dismissing its flags." }, 409);
  if (decision === "delete" && (activeDeletion || report.visibility === "hidden"))
    return c.json({ error: "Report is already hidden." }, 409);
  const history = db.insert(moderationHistory).values({
    actorId: actor.id,
    targetUserId: report.author_id,
    reportId: id,
    appId: report.app_id,
    action: `report-${decision}`,
    reason: decision === "delete" ? reason.trim() : null,
    flagsSnapshot: sql`(SELECT json_group_array(json_object('id', f.id, 'reason', f.reason, 'created_at', f.created_at, 'user_id', f.user_id)) FROM report_flags f WHERE f.report_id = ${id} AND f.resolved_at IS NULL)`,
    expiresAt: decision === "delete" ? new Date(now.getTime() + 30 * 86400000) : null,
  });
  if (decision === "delete") {
    await db.batch([
      db.update(reports).set({ visibility: "hidden", updatedAt: now }).where(eq(reports.id, id)),
      refreshStats(db, report.app_id),
      history,
    ]);
  } else if (decision === "permanent" && activeDeletion) {
    await db.batch([
      db.update(moderationHistory).set({ expiresAt: null }).where(eq(moderationHistory.id, activeDeletion.id)),
      history,
      db.delete(flags).where(eq(flags.reportId, id)),
      db.delete(reports).where(eq(reports.id, id)),
    ]);
  } else if (decision === "restore" && activeDeletion) {
    await db.batch([
      db.update(moderationHistory).set({ expiresAt: null }).where(eq(moderationHistory.id, activeDeletion.id)),
      db
        .update(reports)
        .set({
          visibility: "public",
          updatedAt: now,
        })
        .where(eq(reports.id, id)),
      refreshStats(db, report.app_id),
      history,
    ]);
  } else await db.batch([history, resolveFlags]);
  if (decision !== "dismiss") {
    await refreshRating(c.env.DB, report.app_id);
    await bumpContentVersion(c.env.DB);
  }
  return c.json({ ok: true });
});
moderationRoutes.get("/api/moderation/accounts/:id", async (c) => {
  const actor = await viewer(c, true);
  if (!moderates(actor) || !actor) return c.json({ error: "Moderator access required." }, 403);
  const db = drizzle(c.env.DB);
  const steamId = c.req.param("id");
  if (!/^\d{17}$/.test(steamId)) return c.json({ error: "Account not found." }, 404);
  const rawPage = Number(c.req.query("page") ?? "1");
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 && rawPage <= 100000 ? rawPage : 1;
  const pageSize = 10;
  const account = await db
    .select({
      id: users.id,
      role: users.role,
      name: users.name,
      display_name: sql<string>`${users.name}`.as("display_name"),
      steam_id: users.steamId,
      avatar: users.image,
      image: sql<string | null>`${users.image}`.as("image"),
      created_at: storedValue<number>(users.createdAt),
      reports_muted: storedValue<number | null>(users.reportsMuted),
      reports_mute_expires_at: storedValue<number | null>(users.reportsMuteExpiresAt),
      banned: storedValue<number | null>(users.banned),
      ban_expires: storedValue<number | null>(users.banExpires),
      ...(actor.role === "admin" ? { ban_reason: users.banReason } : {}),
    })
    .from(users)
    .where(eq(users.steamId, steamId))
    .get();
  if (!account) return c.json({ error: "Account not found." }, 404);
  const id = account.id;
  const [totals, recentReports, recentFlags, history] = await db.batch([
    db
      .select({
        reports: count(),
        flags: sql<number>`coalesce((SELECT count(*) FROM report_flags f JOIN reports r ON r.id = f.report_id WHERE r.author_id = ${id}), 0)`,
        history: sql<number>`(SELECT count(*) FROM moderation_history h WHERE h.target_user_id = ${id})`,
      })
      .from(reports)
      .where(eq(reports.authorId, id)),
    db
      .select({
        id: reports.id,
        short_id: reports.shortId,
        app_id: reports.appId,
        title: games.title,
        visibility: reports.visibility,
        tested_at: storedValue<number>(reports.testedAt),
      })
      .from(reports)
      .innerJoin(games, eq(games.appId, reports.appId))
      .where(eq(reports.authorId, id))
      .orderBy(desc(reports.createdAt), desc(reports.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({
        id: flags.id,
        reason: flags.reason,
        detail: flags.detail,
        created_at: storedValue<number>(flags.createdAt),
        resolved_at: storedValue<number | null>(flags.resolvedAt),
        title: games.title,
        app_id: reports.appId,
      })
      .from(flags)
      .innerJoin(reports, eq(reports.id, flags.reportId))
      .innerJoin(games, eq(games.appId, reports.appId))
      .where(eq(reports.authorId, id))
      .orderBy(desc(flags.createdAt), desc(flags.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
    db
      .select({
        id: moderationHistory.id,
        action: moderationHistory.action,
        reason: moderationHistory.reason,
        expires_at: storedValue<number | null>(moderationHistory.expiresAt),
        created_at: storedValue<number>(moderationHistory.createdAt),
        actor_name: users.name,
        app_id: moderationHistory.appId,
      })
      .from(moderationHistory)
      .leftJoin(users, eq(users.id, moderationHistory.actorId))
      .where(eq(moderationHistory.targetUserId, id))
      .orderBy(desc(moderationHistory.createdAt), desc(moderationHistory.id))
      .limit(pageSize)
      .offset((page - 1) * pageSize),
  ]);
  // Admin action reasons (bans, role changes, mutes) are admin-only. Moderators
  // still see report moderation reasons, which they need to do their job.
  const visibleHistory =
    actor.role === "admin"
      ? history
      : history.map((entry) =>
          entry.action.startsWith("report-") ? entry : { ...entry, reason: null },
        );
  return c.json({
    account,
    report_count: totals[0].reports,
    flag_count: totals[0].flags,
    history_count: totals[0].history,
    page,
    pageSize,
    reports: recentReports,
    flags: recentFlags,
    history: visibleHistory,
    can_manage: actor.role === "admin" && account.role !== "admin" && actor.id !== id,
    can_change_role: actor.role === "admin" && actor.id !== id,
    can_mute: actor.id !== id && (actor.role === "admin" ? account.role !== "admin" : account.role === "user"),
  });
});
moderationRoutes.get("/api/admin", async (c) => {
  const actor = await viewer(c, true);
  if (!moderates(actor) || !actor) return c.json({ error: "Moderator access required." }, 403);
  const query = (c.req.query("q") ?? "").trim().slice(0, 100);
  const search = `%${query.replace(/[\\%_]/g, "\\$&")}%`;
  const role = c.req.query("role") ?? "all";
  const status = c.req.query("status") ?? "all";
  const sort = c.req.query("sort") ?? "steam_id";
  const direction = c.req.query("direction") ?? "asc";
  if (
    !["all", "user", "moderator", "admin"].includes(role) ||
    !["all", "active", "banned", "muted"].includes(status)
  )
    return c.json({ error: "Invalid filter." }, 400);
  if (!["steam_id", "name", "role", "status", "joined"].includes(sort) || !["asc", "desc"].includes(direction))
    return c.json({ error: "Invalid sort." }, 400);
  const rawPage = Number(c.req.query("page") ?? "1");
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 && rawPage <= 100000 ? rawPage : 1;
  const now = Date.now();
  const banned = sql`${users.banned} = 1 AND (${users.banExpires} IS NULL OR ${users.banExpires} > ${now})`;
  const muted = sql`${users.reportsMuted} = 1 AND (${users.reportsMuteExpiresAt} IS NULL OR ${users.reportsMuteExpiresAt} > ${now})`;
  const sortField =
    sort === "name"
      ? sql`${users.name} COLLATE NOCASE`
      : sort === "role"
        ? sql`${users.role} COLLATE NOCASE`
        : sort === "status"
          ? sql`CASE WHEN ${banned} THEN 2 WHEN ${muted} THEN 1 ELSE 0 END`
          : sort === "joined"
            ? users.createdAt
            : users.steamId;
  const filter = and(
    query
      ? or(
          sql`${users.steamId} LIKE ${search} ESCAPE '\\'`,
          sql`${users.name} LIKE ${search} ESCAPE '\\'`,
        )
      : undefined,
    role !== "all" ? eq(users.role, role) : undefined,
    status === "banned"
      ? banned
      : status === "muted"
        ? muted
        : status === "active"
          ? sql`NOT (${banned})`
          : undefined,
  );
  const db = drizzle(c.env.DB);
  const [usersPage, counts, summary] = await db.batch([
    db
      .select({
        ...userFields,
        name: users.name,
        image: users.image,
        created_at: storedValue<number>(users.createdAt),
      })
      .from(users)
      .where(filter)
      .orderBy(direction === "desc" ? desc(sortField) : asc(sortField), asc(users.id))
      .limit(25)
      .offset((page - 1) * 25),
    db.select({ value: count() }).from(users).where(filter),
    db
      .select({
        total: count(),
        banned: sql<number>`coalesce(sum(case when ${banned} then 1 else 0 end), 0)`,
        muted: sql<number>`coalesce(sum(case when ${muted} then 1 else 0 end), 0)`,
        moderators: sql<number>`coalesce(sum(case when ${users.role} = 'moderator' then 1 else 0 end), 0)`,
      })
      .from(users),
  ]);
  return c.json({
    items: usersPage.map((account) => ({
      ...account,
      can_manage: actor.role === "admin" && account.role !== "admin" && account.id !== actor.id,
      can_mute: account.id !== actor.id && (actor.role === "admin" ? account.role !== "admin" : account.role === "user"),
    })),
    total: counts[0].value,
    page,
    pageSize: 25,
    stats: summary[0],
  });
});
moderationRoutes.post("/api/admin/:id", async (c) => {
  const user = await viewer(c, true);
  const auth = authFor(c.env);
  if (!auth || !moderates(user) || !user) return c.json({ error: "Moderator access required." }, 403);
  const userId = c.req.param("id");
  const db = drizzle(c.env.DB);
  const target = await db
    .select({ role: users.role })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  if (!target || userId === user.id) return c.json({ error: "This account cannot be managed here." }, 403);
  const { operation, reason, durationDays, role } = await body(c);
  if (user.role !== "admin" && (!(operation === "mute-reports" || operation === "unmute-reports") || target.role !== "user"))
    return c.json({ error: "This action requires admin access." }, 403);
  if (operation !== "set-role" && target.role === "admin")
    return c.json({ error: "This account cannot be managed here." }, 403);
  // A moderator or admin who was flagged by this user must not be the one who
  // mutes or bans them; route the decision to an uninvolved staff member.
  const hasReportConflict = async () =>
    Boolean(
      await db
        .select({ id: flags.id })
        .from(flags)
        .innerJoin(reports, eq(reports.id, flags.reportId))
        .where(and(eq(flags.userId, userId), eq(reports.authorId, user.id)))
        .get(),
    );
  const conflict = () =>
    c.json({ error: "You cannot moderate a user who flagged your content. Ask another moderator or admin." }, 403);
  const headers = c.req.raw.headers;
  let expiresAt: Date | null = null;
  if (operation === "set-role") {
    if (!["user", "moderator", "admin"].includes(role) || role === target.role)
      return c.json({ error: "Choose a different valid role." }, 400);
    if (target.role === "admin") {
      // Conditional demotion: at least one other admin must remain. The count is
      // evaluated in the same UPDATE so two simultaneous demotions cannot both win.
      const demoted = await db
        .update(users)
        .set({ role, updatedAt: new Date() })
        .where(
          and(
            eq(users.id, userId),
            eq(users.role, "admin"),
            sql`(SELECT count(*) FROM ${users} WHERE ${users.role} = 'admin') > 1`,
          ),
        )
        .returning({ id: users.id })
        .get();
      if (!demoted) return c.json({ error: "The last admin cannot be demoted." }, 409);
    } else await auth.api.setRole({ headers, body: { userId, role } });
  } else if (operation === "ban") {
    if (typeof reason !== "string" || !reason.trim() || reason.length > 250)
      return c.json({ error: "Enter a ban reason up to 250 characters." }, 400);
    if (await hasReportConflict()) return conflict();
    await auth.api.banUser({ headers, body: { userId, banReason: reason.trim() } });
  } else if (operation === "unban") await auth.api.unbanUser({ headers, body: { userId } });
  else if (operation === "revoke") await auth.api.revokeUserSessions({ headers, body: { userId } });
  else if (operation === "mute-reports" || operation === "unmute-reports") {
    const days = durationDays === undefined ? 7 : durationDays;
    if (
      operation === "mute-reports" &&
      (typeof days !== "number" || !Number.isInteger(days) || days < 0 || days > 3650)
    )
      return c.json({ error: "Choose a duration from 0 to 3650 days." }, 400);
    if (reason !== undefined && (typeof reason !== "string" || reason.length > 250))
      return c.json({ error: "Check the reason." }, 400);
    if (operation === "mute-reports" && (await hasReportConflict())) return conflict();
    expiresAt = operation === "mute-reports" && days > 0 ? new Date(Date.now() + days * 86400000) : null;
    await auth.api.adminUpdateUser({
      headers,
      body: { userId, data: { reportsMuted: operation === "mute-reports", reportsMuteExpiresAt: expiresAt } },
    });
  } else return c.json({ error: "Check the requested action." }, 400);
  await db
    .insert(moderationHistory)
    .values({
      actorId: user.id,
      targetUserId: userId,
      action: operation,
      reason:
        operation === "set-role"
          ? `${target.role} → ${role}`
          : typeof reason === "string"
            ? reason.trim() || null
            : null,
      expiresAt,
    });
  return c.json({ ok: true });
});
