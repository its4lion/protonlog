import { deviceInput, isRecordId } from "@protonlog/contracts";
import { devices, games, reports, user as users } from "@protonlog/d1";
import { insertValue } from "@protonlog/d1/sqlite";
import { fetchSteamLibrary, fetchSteamWishlist } from "@protonlog/steam";
import { and, count, countDistinct, desc, eq, lt, ne, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import type { App } from "../env";
import { body } from "../lib/request";
import { catalog, isPublicReport, reportFields } from "../services/catalog";
import { ownedReportFields } from "../services/report-fields";
import { viewer } from "../services/session";

export const accountRoutes = new Hono<App>();

accountRoutes.get("/api/profile", async (c) => {
  const user = await viewer(c, true);
  if (!user) return c.json({ error: "Sign in with Steam." }, 401);
  const page = Math.min(10_000, Math.max(1, Math.floor(Number(c.req.query("page")) || 1)));
  const db = drizzle(c.env.DB);
  const [savedDevices, savedReports] = await Promise.all([
    db
      .select({
        id: devices.id,
        user_id: devices.userId,
        name: devices.name,
        platform: devices.platform,
        distro: devices.distro,
        kernel: devices.kernel,
        gpuDriver: devices.gpuDriver,
        cpu: devices.cpu,
        gpu: devices.gpu,
        ram: devices.ram,
      })
      .from(devices)
      .where(eq(devices.userId, user.id))
      .orderBy(devices.name),
    db
      .select({ ...ownedReportFields, title: games.title })
      .from(reports)
      .innerJoin(games, eq(games.appId, reports.appId))
      .where(and(eq(reports.authorId, user.id), ne(reports.visibility, "author-deleted")))
      .orderBy(desc(reports.createdAt))
      .limit(26)
      .offset((page - 1) * 25),
  ]);
  return c.json({
    user,
    devices: savedDevices,
    reports: savedReports.slice(0, 25),
    hasNext: savedReports.length > 25,
  });
});
accountRoutes.post("/api/devices", async (c) => {
  const user = await viewer(c, true);
  if (!user) return c.json({ error: "Sign in with Steam." }, 401);
  const parsed = deviceInput.safeParse(await body(c));
  if (!parsed.success) return c.json({ error: "Check your device details." }, 400);
  const p = parsed.data;
  const db = drizzle(c.env.DB);
  const usage = db
    .select({ total: count().as("total") })
    .from(devices)
    .where(eq(devices.userId, user.id))
    .as("device_usage");
  const result = await db.insert(devices).select(
    db
      .select({
        id: insertValue(devices.id, crypto.randomUUID()),
        userId: insertValue(devices.userId, user.id),
        name: insertValue(devices.name, p.name),
        platform: insertValue(devices.platform, p.platform),
        distro: insertValue(devices.distro, p.distro),
        kernel: insertValue(devices.kernel, p.kernel),
        gpuDriver: insertValue(devices.gpuDriver, p.gpuDriver),
        cpu: insertValue(devices.cpu, p.cpu),
        gpu: insertValue(devices.gpu, p.gpu),
        ram: insertValue(devices.ram, p.ram),
      })
      .from(usage)
      .where(lt(usage.total, 40)),
  );
  return result.meta.changes ? c.json({ ok: true }) : c.json({ error: "Device limit reached." }, 409);
});
accountRoutes.put("/api/devices/:id", async (c) => {
  const user = await viewer(c, true);
  if (!user) return c.json({ error: "Sign in with Steam." }, 401);
  const id = c.req.param("id");
  if (!isRecordId(id)) return c.json({ error: "Device not found." }, 404);
  const parsed = deviceInput.safeParse(await body(c));
  if (!parsed.success) return c.json({ error: "Check your device details." }, 400);
  const updated = await drizzle(c.env.DB)
    .update(devices)
    .set(parsed.data)
    .where(and(eq(devices.id, id), eq(devices.userId, user.id)))
    .returning({ id: devices.id })
    .get();
  return updated ? c.json({ ok: true }) : c.json({ error: "Device not found." }, 404);
});
accountRoutes.delete("/api/devices/:id", async (c) => {
  const user = await viewer(c, true);
  if (!user) return c.json({ error: "Sign in with Steam." }, 401);
  const deleted = await drizzle(c.env.DB)
    .delete(devices)
    .where(and(eq(devices.id, c.req.param("id")), eq(devices.userId, user.id)))
    .returning({ id: devices.id })
    .get();
  return deleted ? c.json({ ok: true }) : c.json({ error: "Device not found." }, 404);
});
accountRoutes.get("/api/library", async (c) => {
  const user = await viewer(c, true);
  if (!user) return c.json({ error: "Sign in with Steam." }, 401);
  const wishlist = c.req.query("view") === "wishlist";
  const owned = wishlist
    ? (await fetchSteamWishlist(user.steam_id).catch(() => null))?.map((appId) => ({ appId }))
    : c.env.STEAM_WEB_API_KEY
      ? await fetchSteamLibrary(user.steam_id, c.env.STEAM_WEB_API_KEY).catch(() => null)
      : null;
  if (!owned)
    return c.json({
      items: [],
      hasNext: false,
      message: "Steam could not return your list. Check your privacy settings and Steam API setup.",
    });
  const result = await catalog(c.env.DB, c.req.query(), owned);
  return c.json({ ...result, total: owned.length });
});
accountRoutes.get("/api/contributors/:id", async (c) => {
  const id = c.req.param("id");
  if (!/^\d{17}$/.test(id)) return c.json({ error: "Contributor not found." }, 404);
  const db = drizzle(c.env.DB);
  const contributor = await db
    .select({
      id: users.id,
      steam_id: users.steamId,
      name: users.name,
      image: users.image,
    })
    .from(users)
    .where(eq(users.steamId, id))
    .get();
  if (!contributor) return c.json({ error: "Contributor not found." }, 404);
  // A signed-in contributor can preview their own profile before it has any
  // published reports.
  const isSelf = (await viewer(c))?.steam_id === id;
  const page = Math.min(10_000, Math.max(1, Math.floor(Number(c.req.query("page")) || 1)));
  const [published, stats] = await Promise.all([db
    .select({
      id: reports.id,
      short_id: reports.shortId,
      app_id: reports.appId,
      platform: reports.platform,
      runner: reports.runner,
      source: reports.source,
      outcome: reports.outcome,
      tested_at: reportFields.tested_at,
      title: games.title,
    })
    .from(reports)
    .innerJoin(games, eq(games.appId, reports.appId))
    .where(and(eq(reports.authorId, contributor.id), isPublicReport))
    .orderBy(desc(reports.testedAt), reports.id)
    .limit(26)
    .offset((page - 1) * 25),
    db.select({
      published_reports: count(),
      games_tested: countDistinct(reports.appId),
      latest_report: sql<number | null>`max(${reports.testedAt})`,
    }).from(reports).where(and(eq(reports.authorId, contributor.id), isPublicReport)).get(),
  ]);
  // Do not expose whether an account exists unless it has at least one public report.
  if (!isSelf && (!stats || stats.published_reports === 0))
    return c.json({ error: "Contributor not found." }, 404);
  return c.json({
    is_self: isSelf,
    display_name:
      (contributor.name === `Steam User ${contributor.steam_id}` ? null : contributor.name) ||
      "ProtonLog contributor",
    avatar: contributor.image ?? null,
    stats: stats ?? { published_reports: 0, games_tested: 0, latest_report: null },
    reports: published.slice(0, 25),
    hasNext: published.length > 25,
  });
});
