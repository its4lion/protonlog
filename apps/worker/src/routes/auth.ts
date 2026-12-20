import { appOrigin, authFor } from "@protonlog/auth";
import { devices } from "@protonlog/d1";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { Hono } from "hono";
import type { App } from "../env";
import { viewer } from "../services/session";

export const authRoutes = new Hono<App>();

authRoutes.get("/api/steam/login", async (c) => {
  const base = appOrigin(c.env.APP_ORIGIN);
  const auth = authFor(c.env);
  if (!auth || !base) return c.redirect("/profile?status=signin-unavailable");
  const next = c.req.query("next") ?? "/profile";
  const path =
    next.startsWith("/") && !next.startsWith("//") && !/[\\\s]/.test(next) && next.length < 500
      ? next
      : "/profile";
  const response = await auth.handler(
    new Request(`${base}/api/auth/steam/login`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: base },
      body: JSON.stringify({ callbackURL: path, errorCallbackURL: "/profile?status=signin-failed" }),
    }),
  );
  const location = response.headers.get("location");
  if (!response.ok || !location) return c.redirect("/profile?status=signin-failed");
  const headers = new Headers({ location, "cache-control": "no-store" });
  for (const cookie of response.headers.getSetCookie()) {
    // Better Auth uses a 5 minute cookie for database-backed state, but keeps
    // the matching verification row for 10 minutes. Align them so slow Steam
    // logins (2FA, etc.) do not expire the state cookie early.
    headers.append("set-cookie", cookie.replace(/Max-Age=300\b/i, "Max-Age=600"));
  }
  return new Response(null, { status: 307, headers });
});

authRoutes.get("/api/auth/error", (c) => {
  const error = c.req.query("error") ?? "";
  return c.redirect(`/profile?status=${error.startsWith("state_") ? "signin-expired" : "signin-failed"}`);
});

authRoutes.get("/api/auth/steam/callback", async (c) => {
  const url = new URL(c.req.url);
  const base = appOrigin(c.env.APP_ORIGIN);
  const auth = authFor(c.env);
  return auth && base
    ? auth.handler(new Request(base + url.pathname + url.search, { headers: c.req.raw.headers }))
    : c.redirect("/profile?status=signin-unavailable");
});
authRoutes.post("/api/auth/sign-out", async (c) => {
  const auth = authFor(c.env);
  return auth ? auth.handler(c.req.raw) : c.json({ error: "Sign-in unavailable." }, 503);
});

authRoutes.post("/api/auth/update-user", async (c) => {
  if (!(await viewer(c, true))) return c.json({ error: "Sign in with Steam." }, 401);
  const auth = authFor(c.env);
  if (!auth) return c.json({ error: "Sign-in unavailable." }, 503);
  const input = await c.req.json().catch(() => null);
  if (!input || typeof input !== "object" || Array.isArray(input))
    return c.json({ error: "Check your preferences." }, 400);
  const allowed = ["preferredDevice", "reducedEffects", "includeProtondb"];
  if (Object.keys(input).some((key) => !allowed.includes(key)))
    return c.json({ error: "Check your preferences." }, 400);
  return auth.handler(
    new Request(c.req.url, { method: "POST", headers: c.req.raw.headers, body: JSON.stringify(input) }),
  );
});

authRoutes.get("/api/session", async (c) => {
  const user = await viewer(c);
  if (!user) return c.json(null);
  const savedDevices = await drizzle(c.env.DB)
    .select({
      id: devices.id,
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
    .orderBy(devices.name);
  return c.json({
    display_name: user.display_name,
    avatar: user.avatar,
    steam_id: user.steam_id,
    role: user.role,
    preferred_device: user.preferred_device,
    reduced_effects: user.reduced_effects,
    include_protondb: user.include_protondb,
    reports_muted: user.reports_muted,
    devices: savedDevices,
  });
});
