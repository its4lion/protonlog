import { normalizeControlLayout, normalizeMethod, normalizeProblem } from "@protonlog/catalog";
import { flagInput, reportInput } from "@protonlog/contracts";
import {
  devices,
  flags,
  games,
  moderationHistory,
  reportCreations,
  reports,
  user as users,
} from "@protonlog/d1";
import { insertValue } from "@protonlog/d1/sqlite";
import { fetchGameMetadata, fetchSteamPlaytime } from "@protonlog/steam";
import { and, count, eq, exists, gte, isNotNull, isNull, lt, lte, ne, notExists, or, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { nanoid } from "nanoid";
import type { Context } from "hono";
import { Hono } from "hono";
import type { App } from "../env";
import { body } from "../lib/request";
import { bumpContentVersion } from "../services/cache";
import { isPublicReport, refreshStats } from "../services/catalog";
import { refreshRating } from "../services/rating";
import { ownedReportFields } from "../services/report-fields";
import { viewer } from "../services/session";

export const reportsRoutes = new Hono<App>();

reportsRoutes.get("/api/reports/:id/mine", async (c) => {
  const user = await viewer(c, true);
  if (!user) return c.json({ error: "Sign in with Steam." }, 401);
  const report = await drizzle(c.env.DB)
    .select(ownedReportFields)
    .from(reports)
    .where(
      and(
        eq(reports.id, c.req.param("id")),
        eq(reports.authorId, user.id),
        ne(reports.visibility, "author-deleted"),
      ),
    )
    .get();
  return report ? c.json(report) : c.json({ error: "Report not found." }, 404);
});
const submit = async (c: Context<App>, id?: string) => {
  const user = await viewer(c, true);
  if (!user) return c.json({ error: "Sign in with Steam." }, 401);
  if (user.reports_muted) return c.json({ error: "Your account cannot submit or edit reports." }, 403);
  const parsed = reportInput.safeParse(await body(c));
  if (!parsed.success) return c.json({ error: parsed.error.issues[0]?.message ?? "Check your report." }, 400);
  const p = parsed.data;
  const db = drizzle(c.env.DB);
  const old =
    id &&
    (await db
      .select({ app_id: reports.appId, visibility: reports.visibility, short_id: reports.shortId, details: reports.details })
      .from(reports)
      .where(and(eq(reports.id, id), eq(reports.authorId, user.id)))
      .get());
  if (id && (!old || old.app_id !== p.appId || old.visibility === "author-deleted"))
    return c.json({ error: "Report not found." }, 404);
  if (id && old) {
    const unresolvedFlag = await db
      .select({ id: flags.id })
      .from(flags)
      .where(and(eq(flags.reportId, id), isNull(flags.resolvedAt)))
      .get();
    if (old.visibility !== "public" || unresolvedFlag)
      return c.json(
        { error: "This report is under moderation review and cannot be edited. You can delete it." },
        409,
      );
  }
  const now = new Date();
  const creationWindow = and(
    eq(reportCreations.userId, user.id),
    gte(reportCreations.createdAt, new Date(now.getTime() - 900000)),
  );
  const usage = db
    .select({ total: count().as("total") })
    .from(reportCreations)
    .where(creationWindow)
    .as("report_usage");
  if (!id) {
    const recent = await db.select({ total: usage.total }).from(usage).get();
    if ((recent?.total ?? 0) >= 8)
      return c.json({ error: "Report limit reached. Try again in a few minutes." }, 409);
  }
  if (!(await db.select({ appId: games.appId }).from(games).where(eq(games.appId, p.appId)).get())) {
    const found = await fetchGameMetadata(p.appId).catch(() => null);
    if (!found) return c.json({ error: "Steam title could not be verified." }, 404);
    await db
      .insert(games)
      .values({
        appId: found.appId,
        title: found.title,
        imageUrl: found.imageUrl,
        genres: found.genres,
        nativeLinux: found.nativeLinux,
        platformsCheckedAt: found.nativeLinux === null ? null : new Date(),
        deckStatus: found.deckStatus,
        releaseDate: found.releaseDate,
        metadataAt: new Date(),
      })
      .onConflictDoNothing();
  }
  const device = p.deviceId
    ? await db
        .select({
          platform: devices.platform,
          distro: devices.distro,
          kernel: devices.kernel,
          gpuDriver: devices.gpuDriver,
          cpu: devices.cpu,
          gpu: devices.gpu,
          ram: devices.ram,
        })
        .from(devices)
        .where(and(eq(devices.id, p.deviceId), eq(devices.userId, user.id)))
        .get()
    : null;
  if (p.deviceId && !device) return c.json({ error: "Device not found." }, 404);
  let steamPlaytime = old ? old.details?.steamPlaytime : undefined;
  if (!id && c.env.STEAM_WEB_API_KEY)
    steamPlaytime = await fetchSteamPlaytime(user.steam_id, c.env.STEAM_WEB_API_KEY, p.appId).catch(() => undefined);
  const values = {
    testedAt: new Date(`${p.testedOn}T00:00:00Z`),
    platform: device?.platform ?? p.platform,
    runner: p.runner,
    outcome: p.outcome,
    protonVersion: p.protonVersion,
    gameVersion: p.gameVersion,
    distro: p.distro || device?.distro || "",
    cpu: p.cpu || device?.cpu || "",
    gpu: p.gpu || device?.gpu || "",
    ram: p.ram || device?.ram || "",
    notes: p.notes,
    launchOptions: p.launchOptions,
    fps: p.fps,
    details: {
      ...p.details,
      ...(p.details?.customizationMethods
        ? { customizationMethods: p.details.customizationMethods.map(normalizeMethod) }
        : {}),
      ...(p.details?.controlLayout ? { controlLayout: normalizeControlLayout(p.details.controlLayout) } : {}),
      ...(p.details?.checks
        ? {
            checks: Object.fromEntries(
              Object.entries(p.details.checks).map(([key, check]) => [
                key,
                check
                  ? {
                      ...check,
                      ...(check.problems?.length
                        ? { problems: check.problems.map((problem) => normalizeProblem(key, problem)) }
                        : {}),
                    }
                  : check,
              ]),
            ),
          }
        : {}),
      kernel: p.details?.kernel || device?.kernel || undefined,
      gpuDriver: p.details?.gpuDriver || device?.gpuDriver || undefined,
      steamPlaytime,
    },
    updatedAt: now,
  };
  const reportId = id ?? crypto.randomUUID();
  const visibility = old ? old.visibility : "public";
  const canWriteReports = db
    .select({ id: users.id })
    .from(users)
    .where(
      and(
        eq(users.id, user.id),
        or(isNull(users.reportsMuted), eq(users.reportsMuted, false), lte(users.reportsMuteExpiresAt, new Date())),
      ),
    );
  let shortId = old ? old.short_id : null;
  let changed = 0;
  if (id && old) {
    const result = (
      await db.batch([
        db
          .update(reports)
          .set({ ...values, visibility })
          .where(
            and(
              eq(reports.id, id),
              eq(reports.authorId, user.id),
              eq(reports.visibility, old.visibility),
              exists(canWriteReports),
            ),
          ),
        refreshStats(db, p.appId),
      ])
    )[0];
    changed = result.meta.changes;
  } else {
    // A unique index rejects collisions. Retry only when the generated short ID exists.
    for (let attempt = 0; attempt < 5; attempt++) {
      const candidate = nanoid(10);
      const [result] = await db.batch([
        db
          .insert(reports)
          .select(
            db
              .select({
                id: insertValue(reports.id, reportId),
                shortId: insertValue(reports.shortId, candidate),
                appId: insertValue(reports.appId, p.appId),
                authorId: insertValue(reports.authorId, user.id),
                source: insertValue(reports.source, "community"),
                visibility: insertValue(reports.visibility, "public"),
                testedAt: insertValue(reports.testedAt, values.testedAt),
                createdAt: insertValue(reports.createdAt, now),
                updatedAt: insertValue(reports.updatedAt, now),
                platform: insertValue(reports.platform, values.platform),
                runner: insertValue(reports.runner, values.runner),
                outcome: insertValue(reports.outcome, values.outcome),
                protonVersion: insertValue(reports.protonVersion, values.protonVersion),
                gameVersion: insertValue(reports.gameVersion, values.gameVersion),
                distro: insertValue(reports.distro, values.distro),
                cpu: insertValue(reports.cpu, values.cpu),
                gpu: insertValue(reports.gpu, values.gpu),
                ram: insertValue(reports.ram, values.ram),
                notes: insertValue(reports.notes, values.notes),
                launchOptions: insertValue(reports.launchOptions, values.launchOptions),
                fps: insertValue(reports.fps, values.fps),
                details: insertValue(reports.details, values.details),
              })
              .from(usage)
              .where(and(lt(usage.total, 8), exists(canWriteReports))),
          )
          .onConflictDoNothing({ target: reports.shortId }),
        refreshStats(db, p.appId),
      ]);
      changed = result.meta.changes;
      if (changed) {
        shortId = candidate;
        break;
      }
      const collision = await db
        .select({ id: reports.id })
        .from(reports)
        .where(eq(reports.shortId, candidate))
        .get();
      if (!collision) break;
    }
  }
  if (!changed) return c.json({ error: "Report could not be saved. Try again later." }, 409);
  await refreshRating(c.env.DB, p.appId);
  await bumpContentVersion(c.env.DB);
  return c.json({ id: reportId, short_id: shortId, appId: p.appId, visibility });
};
reportsRoutes.post("/api/reports", (c) => submit(c));
reportsRoutes.put("/api/reports/:id", (c) => submit(c, c.req.param("id")));
reportsRoutes.delete("/api/reports/:id", async (c) => {
  const user = await viewer(c, true);
  if (!user) return c.json({ error: "Sign in with Steam." }, 401);
  const id = c.req.param("id");
  const db = drizzle(c.env.DB);
  const owned = and(eq(reports.id, id), eq(reports.authorId, user.id));
  const report = await db
    .select({ app_id: reports.appId, visibility: reports.visibility })
    .from(reports)
    .where(owned)
    .get();
  if (!report) return c.json({ error: "Report not found." }, 404);
  if (report.visibility === "author-deleted") return c.json({ error: "Report not found." }, 404);
  if (report.visibility !== "public")
    return c.json({ error: "This report is under moderation review and cannot be deleted right now." }, 409);
  const unresolvedFlag = await db
    .select({ id: flags.id })
    .from(flags)
    .where(and(eq(flags.reportId, id), isNull(flags.resolvedAt)))
    .get();
  if (unresolvedFlag) {
    // The author can remove a flagged report, but the flags and content stay
    // available to moderators as a tombstone instead of cascading away.
    const now = new Date();
    const removed = await db
      .update(reports)
      .set({ visibility: "author-deleted", updatedAt: now })
      .where(and(owned, eq(reports.visibility, "public")))
      .returning({ id: reports.id })
      .get();
    if (!removed)
      return c.json({ error: "This report changed while you were deleting it. Try again." }, 409);
    await db.batch([
      refreshStats(db, report.app_id),
      db.insert(moderationHistory).values({
        actorId: user.id,
        targetUserId: user.id,
        reportId: id,
        appId: report.app_id,
        action: "report-author-delete",
        flagsSnapshot: sql`(SELECT json_group_array(json_object('id', f.id, 'reason', f.reason, 'created_at', f.created_at, 'user_id', f.user_id)) FROM report_flags f WHERE f.report_id = ${id} AND f.resolved_at IS NULL)`,
      }),
    ]);
    await refreshRating(c.env.DB, report.app_id);
    await bumpContentVersion(c.env.DB);
    return c.json({ ok: true });
  }
  // A clean report still uses a conditional delete so a flag arriving mid-request
  // cannot erase moderation evidence.
  const [deleted] = await db.batch([
    db
      .delete(reports)
      .where(
        and(
          owned,
          eq(reports.visibility, "public"),
          notExists(
            db
              .select({ id: flags.id })
              .from(flags)
              .where(and(eq(flags.reportId, reports.id), isNull(flags.resolvedAt))),
          ),
        ),
      ),
    refreshStats(db, report.app_id),
  ]);
  if (!deleted.meta.changes)
    return c.json({ error: "This report is under moderation review and cannot be deleted right now." }, 409);
  await refreshRating(c.env.DB, report.app_id);
  await bumpContentVersion(c.env.DB);
  return c.json({ ok: true });
});
reportsRoutes.post("/api/reports/:id/flag", async (c) => {
  const user = await viewer(c, true);
  if (!user) return c.json({ error: "Sign in with Steam." }, 401);
  const p = flagInput.safeParse({ ...(await body(c)), id: c.req.param("id") });
  if (!p.success) return c.json({ error: "Choose a reason and check your note." }, 400);
  const now = Date.now();
  const db = drizzle(c.env.DB);
  const recentFlags = db.$count(
    flags,
    and(eq(flags.userId, user.id), gte(flags.createdAt, new Date(now - 3600000))),
  );
  const result = await db
    .insert(flags)
    .select(
      db
        .select({
          id: insertValue(flags.id, crypto.randomUUID()),
          reportId: reports.id,
          userId: insertValue(flags.userId, user.id),
          reason: insertValue(flags.reason, p.data.reason),
          detail: insertValue(flags.detail, p.data.detail),
          createdAt: insertValue(flags.createdAt, new Date(now)),
          resolvedAt: insertValue(flags.resolvedAt, null),
        })
        .from(reports)
        .where(and(eq(reports.id, p.data.id), isPublicReport, lt(recentFlags, 12))),
    )
    .onConflictDoUpdate({
      target: [flags.reportId, flags.userId],
      set: { reason: p.data.reason, detail: p.data.detail, createdAt: new Date(now), resolvedAt: null },
      setWhere: isNotNull(flags.resolvedAt),
    });
  if (!result.meta.changes) {
    const existing = await db
      .select({ id: flags.id })
      .from(flags)
      .innerJoin(reports, eq(reports.id, flags.reportId))
      .where(
        and(eq(flags.userId, user.id), eq(flags.reportId, p.data.id), isNull(flags.resolvedAt), isPublicReport),
      )
      .get();
    return c.json(
      {
        error: existing
          ? "You have already flagged this report; it is awaiting review."
          : "The report is unavailable or you reached the flag limit.",
      },
      409,
    );
  }
  return c.json({ ok: true });
});
