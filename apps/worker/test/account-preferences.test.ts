import { afterAll, beforeAll, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readdir, readFile } from "node:fs/promises";
import worker, { purgeDeletedReports, purgeFlagPii } from "../src/index";

const db = new Database(":memory:");
const secret = "test-secret-with-at-least-32-characters-long";
const token = "test-session-token";
const binding = {
  prepare(sql: string) {
    return {
      bind(...params: unknown[]) {
        const statement = db.query(sql);
        return {
          async raw() { return statement.values(...params as never[]); },
          async all() { const results = statement.all(...params as never[]); return { results, meta: { changes: (db.query("SELECT changes() AS n").get() as { n: number }).n } }; },
          async run() { const result = statement.run(...params as never[]); return { success: true, meta: { changes: result.changes } }; },
        };
      },
    };
  },
  async batch(statements: { all(): Promise<unknown> }[]) { return Promise.all(statements.map((statement) => statement.all())); },
};
const env = { DB: binding, BETTER_AUTH_SECRET: secret, APP_ORIGIN: "http://localhost" } as never;
const background: Promise<unknown>[] = [];
const ctx = { waitUntil(task: Promise<unknown>) { background.push(task); } } as never;
let cookie = "";
const originalCaches = Object.getOwnPropertyDescriptor(globalThis, "caches");
const request = (path: string, init: RequestInit = {}) => worker.fetch(new Request(`http://localhost${path}`, {
  ...init,
  headers: { cookie, origin: "http://localhost", "content-type": "application/json", ...init.headers },
}), env, ctx);

beforeAll(async () => {
  const dir = new URL("../../../packages/d1/migrations/", import.meta.url);
  for (const file of (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort()) db.exec(await readFile(new URL(file, dir), "utf8"));
  db.exec(`INSERT INTO user (id,steam_id,name,email) VALUES ('user-a','76561198000000000','User A','a@example.test'),('user-b','76561198000000001','User B','b@example.test')`);
  db.query("INSERT INTO session (id,token,user_id,expires_at) VALUES (?,?,?,?)").run("session-a", token, "user-a", Date.now() + 3600_000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(token));
  cookie = `protonlog-edge.session_token=${encodeURIComponent(`${token}.${btoa(String.fromCharCode(...new Uint8Array(signature)))}`)}`;
  Object.defineProperty(globalThis, "caches", { configurable: true, value: { default: { match: async () => undefined, put: async () => {}, delete: async () => true } } });
});
afterAll(async () => {
  await Promise.allSettled(background);
  db.close();
  if (originalCaches) Object.defineProperty(globalThis, "caches", originalCaches);
  else Reflect.deleteProperty(globalThis, "caches");
});

test("auth failures return to profile and state cookie matches server expiry", async () => {
  const expired = await request("/api/auth/error?error=state_mismatch");
  expect(expired.status).toBe(302);
  expect(expired.headers.get("location")).toBe("/profile?status=signin-expired");
  const failed = await request("/api/auth/error?error=STEAM_VERIFICATION_FAILED");
  expect(failed.headers.get("location")).toBe("/profile?status=signin-failed");
  const login = await request("/api/steam/login?next=/settings");
  expect(login.status).toBe(307);
  const stateCookie = login.headers.getSetCookie().find((cookie) => cookie.includes("protonlog-edge.state"));
  expect(stateCookie).toContain("Max-Age=600");
});

test("Better Auth saves validated preferences for the signed-in account", async () => {
  const defaults = await (await request("/api/session")).json() as { include_protondb: number };
  expect(defaults.include_protondb).toBe(1);
  const response = await request("/api/auth/update-user", { method: "POST", body: JSON.stringify({ includeProtondb: false, reducedEffects: true, preferredDevice: "deck" }) });
  expect(response.status).toBe(200);
  expect(db.query("SELECT include_protondb, reduced_effects, preferred_device FROM user WHERE id = 'user-a'").get()).toEqual({ include_protondb: 0, reduced_effects: 1, preferred_device: "deck" });
  expect(await (await request("/api/session")).json()).toMatchObject({ include_protondb: 0, reduced_effects: 1, preferred_device: "deck" });
  expect(db.query("SELECT include_protondb, reduced_effects, preferred_device FROM user WHERE id = 'user-b'").get()).toEqual({ include_protondb: 1, reduced_effects: 0, preferred_device: null });
  expect((await request("/api/auth/update-user", { method: "POST", body: JSON.stringify({ reducedEffects: "yes" }) })).status).toBe(400);
  expect((await request("/api/auth/update-user", { method: "POST", body: JSON.stringify({ preferredDevice: "invalid" }) })).status).toBe(400);
  expect((await request("/api/auth/update-user", { method: "POST", body: JSON.stringify({ role: "admin" }) })).status).toBe(400);
  expect((await request("/api/auth/update-user", { method: "POST", body: JSON.stringify({ preferredDevice: null }) })).status).toBe(200);
});

test("account preference filters reports and does not use the shared cache", async () => {
  db.exec(`INSERT INTO games (app_id,title) VALUES (10,'Game')`);
  db.exec(`INSERT INTO reports (id,app_id,source,author_id,visibility,tested_at,platform,runner,outcome) VALUES ('20000000-0000-4000-8000-000000000001',10,'protondb',NULL,'public',1700000000000,'deck','official','works'),('20000000-0000-4000-8000-000000000002',10,'community','user-a','public',1700000000000,'deck','official','works')`);
  const result = await request("/api/games/10/reports?age=all");
  expect(result.headers.get("cache-control")).toBe("no-store");
  const data = await result.json() as { items: { source: string }[] };
  expect(data.items.map((item) => item.source)).toEqual(["community"]);
  const anonymous = await request("/api/games/10/reports?age=all", { headers: { cookie: "" } });
  const anonymousData = await anonymous.json() as { items: { source: string }[] };
  expect(anonymousData.items.map((item) => item.source).sort()).toEqual(["community", "protondb"]);
});

test("website game reports default to the viewer's preferred device", async () => {
  db.exec("INSERT INTO games (app_id,title) VALUES (1011,'Preferred device test')");
  db.exec(`INSERT INTO reports (id,app_id,source,author_id,visibility,tested_at,platform,runner,outcome) VALUES
    ('41000000-0000-4000-8000-000000000001',1011,'community','user-a','public',1700000000000,'deck','official','works'),
    ('41000000-0000-4000-8000-000000000002',1011,'community','user-a','public',1700000000000,'desktop','official','works')`);
  expect((await request("/api/auth/update-user", { method: "POST", body: JSON.stringify({ preferredDevice: "deck" }) })).status).toBe(200);
  const combined = await request("/api/games/1011?includeReports=1&age=all").then((r) => r.json()) as {
    reports: { items: { platform: string }[] };
  };
  expect(combined.reports.items.map((item) => item.platform)).toEqual(["deck"]);
  const separate = await request("/api/games/1011/reports?age=all").then((r) => r.json()) as {
    items: { platform: string }[];
  };
  expect(separate.items.map((item) => item.platform)).toEqual(["deck"]);
  expect((await request("/api/auth/update-user", { method: "POST", body: JSON.stringify({ preferredDevice: null }) })).status).toBe(200);
});

test("devices can only be edited or deleted by their owner", async () => {
  const own = "30000000-0000-4000-8000-000000000001";
  const other = "30000000-0000-4000-8000-000000000002";
  db.query("INSERT INTO devices (id,user_id,name,platform) VALUES (?,?,?,?)").run(own, "user-a", "My PC", "desktop");
  db.query("INSERT INTO devices (id,user_id,name,platform) VALUES (?,?,?,?)").run(other, "user-b", "Their PC", "desktop");
  const change = JSON.stringify({ name: "Updated PC", platform: "desktop", gpu: "Test GPU" });
  expect((await request(`/api/devices/${other}`, { method: "PUT", body: change })).status).toBe(404);
  expect((await request(`/api/devices/${other}`, { method: "DELETE" })).status).toBe(404);
  expect((await request(`/api/devices/${own}`, { method: "PUT", body: change })).status).toBe(200);
  expect(db.query("SELECT name, gpu FROM devices WHERE id = ?").get(own)).toEqual({ name: "Updated PC", gpu: "Test GPU" });
  const sessionWithDevices = await request("/api/session").then((r) => r.json()) as { devices: { name: string; gpu?: string }[] };
  expect(sessionWithDevices.devices).toContainEqual(expect.objectContaining({ name: "Updated PC", gpu: "Test GPU" }));
  expect((await request(`/api/devices/${own}`, { method: "DELETE" })).status).toBe(200);
  expect(db.query("SELECT name FROM devices WHERE id = ?").get(other)).toEqual({ name: "Their PC" });
});

test("new reports publish immediately and edits cannot republish a hidden report", async () => {
  db.exec("INSERT INTO games (app_id,title) VALUES (777,'Publication test')");
  const report = {
    appId: "777", platform: "desktop", runner: "official", outcome: "works",
    testedOn: new Date().toISOString().slice(0, 10), notes: "The game works well.",
  };
  const created = await request("/api/reports", { method: "POST", body: JSON.stringify(report) });
  expect({ status: created.status, body: await created.clone().json() }).toMatchObject({ status: 200 });
  const result = await created.json() as { id: string; short_id: string; visibility: string };
  expect(result.visibility).toBe("public");
  expect(result.short_id).toMatch(/^[A-Za-z0-9_-]{10}$/);
  const linked = await request(`/api/games/777/reports?report=${result.short_id}`).then((r) => r.json()) as { linked: { id: string; short_id: string } | null };
  expect(linked.linked).toMatchObject({ id: result.id, short_id: result.short_id });
  const uuidLink = await request(`/api/games/777/reports?report=${result.id}`).then((r) => r.json()) as { linked: unknown };
  expect(uuidLink.linked).toBeNull();
  const wrongGame = await request(`/api/games/10/reports?report=${result.short_id}`).then((r) => r.json()) as { linked: unknown };
  expect(wrongGame.linked).toBeNull();
  expect(db.query("SELECT visibility FROM reports WHERE id = ?").get(result.id)).toEqual({ visibility: "public" });
  expect(db.query("SELECT total FROM game_stats WHERE app_id = 777").get()).toEqual({ total: 1 });

  const updated = await request(`/api/reports/${result.id}`, { method: "PUT", body: JSON.stringify({ ...report, outcome: "issues" }) });
  expect(updated.status).toBe(200);
  expect(await updated.json()).toMatchObject({ visibility: "public" });
  expect(db.query("SELECT issues FROM game_stats WHERE app_id = 777").get()).toEqual({ issues: 1 });

  db.query("UPDATE reports SET visibility = 'hidden' WHERE id = ?").run(result.id);
  const hidden = await request(`/api/reports/${result.id}`, { method: "PUT", body: JSON.stringify(report) });
  expect(hidden.status).toBe(409);
  expect(await hidden.json()).toMatchObject({
    error: "This report is under moderation review and cannot be edited. You can delete it.",
  });
  expect(db.query("SELECT visibility FROM reports WHERE id = ?").get(result.id)).toEqual({ visibility: "hidden" });
  const hiddenLink = await request(`/api/games/777/reports?report=${result.short_id}`).then((r) => r.json()) as { linked: unknown };
  expect(hiddenLink.linked).toBeNull();
});

test("reports keep a playtime snapshot from Steam and publish if Steam is unavailable", async () => {
  const appId = 778;
  db.query("INSERT INTO games (app_id,title) VALUES (?,?)").run(appId, "Playtime test");
  const report = {
    appId: String(appId), platform: "desktop", runner: "official", outcome: "works",
    testedOn: new Date().toISOString().slice(0, 10), notes: "The game works well.",
    details: { steamPlaytime: { totalMinutes: 1, linuxMinutes: 1 } },
  };
  const configured = { DB: binding, BETTER_AUTH_SECRET: secret, APP_ORIGIN: "http://localhost", STEAM_WEB_API_KEY: "configured" } as never;
  const save = (method: string, path: string) => worker.fetch(new Request(`http://localhost${path}`, {
    method,
    headers: { cookie, origin: "http://localhost", "content-type": "application/json" },
    body: JSON.stringify(report),
  }), configured, ctx);
  const getSnapshot = (id: string) => db.query(
    "SELECT json_extract(details, '$.steamPlaytime') AS snapshot FROM reports WHERE id = ?",
  ).get(id);

  const originalFetch = globalThis.fetch;
  const calls: URL[] = [];
  globalThis.fetch = (async (url: URL) => {
    calls.push(url);
    if (calls.length > 1) return new Response(null, { status: 503 });
    return Response.json({ response: { games: [
      { appid: 10, playtime_forever: 999, playtime_linux_forever: 987 },
      { appid: appId, playtime_forever: 180, playtime_linux_forever: 0 },
    ] } });
  }) as typeof fetch;
  try {
    const created = await save("POST", "/api/reports");
    expect(created.status).toBe(200);
    const { id } = await created.json() as { id: string };
    expect(getSnapshot(id)).toEqual({ snapshot: '{"totalMinutes":180,"linuxMinutes":0}' });
    expect(calls[0]?.pathname).toBe("/IPlayerService/GetOwnedGames/v1/");
    expect(calls[0]?.searchParams.get("steamid")).toBe("76561198000000000");
    expect(calls[0]?.searchParams.get("appids_filter[0]")).toBe(String(appId));

    const updated = await save("PUT", `/api/reports/${id}`);
    expect(updated.status).toBe(200);
    expect(calls).toHaveLength(1);
    expect(getSnapshot(id)).toEqual({ snapshot: '{"totalMinutes":180,"linuxMinutes":0}' });

    const unavailable = await save("POST", "/api/reports");
    expect(unavailable.status).toBe(200);
    const fallback = await unavailable.json() as { id: string };
    expect(getSnapshot(fallback.id)).toEqual({ snapshot: null });
  } finally { globalThis.fetch = originalFetch; }
});

test("structured compatibility answers survive editing and can be filtered by issue", async () => {
  const appId = 779;
  db.query("INSERT INTO games (app_id,title) VALUES (?,?)").run(appId, "Compatibility details test");
  const report = {
    appId: String(appId),
    platform: "deck",
    runner: "ge",
    outcome: "tweaks",
    testedOn: new Date().toISOString().slice(0, 10),
    notes: "The game runs with a few workarounds.",
    details: {
      verdict: "playable",
      outOfBox: "issues",
      controlCustomizations: ["gyro"],
      batteryChanged: true,
      batteryTuningNotes: "Capped the frame rate.",
      checks: {
        windowing: { status: "issue", problems: ["switching"] },
        secondaryLauncher: { status: "issue", note: "Launcher needed touch input." },
        significantBugs: { status: "ok" },
        online: { attempted: true, played: true, status: "ok", appraisal: "good", note: "One match." },
        local: { attempted: false },
      },
    },
  };
  const created = await request("/api/reports", { method: "POST", body: JSON.stringify(report) });
  expect(created.status).toBe(200);
  const { id } = await created.json() as { id: string };

  const details = { ...report.details, batteryChanged: false, batteryTuningNotes: undefined };
  const saved = await request(`/api/reports/${id}`, {
    method: "PUT",
    body: JSON.stringify({ ...report, details }),
  });
  expect(saved.status).toBe(200);

  const filtered = await request(`/api/games/${appId}/reports?issue=windowing`).then((response) => response.json()) as {
    items: { id: string; details: string }[];
  };
  expect(filtered.items.map((item) => item.id)).toEqual([id]);
  expect(JSON.parse(filtered.items[0]!.details)).toEqual(JSON.parse(JSON.stringify(details)));
  const noIssues = await request(`/api/games/${appId}/reports?issue=significantBugs`).then((response) => response.json());
  expect(noIssues).toMatchObject({ items: [] });
});

test("moderators can delete a flagged report, but ordinary users cannot", async () => {
  const id = "40000000-0000-4000-8000-000000000001";
  db.exec("INSERT INTO games (app_id,title) VALUES (888,'Moderation test')");
  db.query("UPDATE user SET image = ? WHERE id = 'user-b'").run("https://avatars.steamstatic.com/test.jpg");
  db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES (?,888,'user-b','community','public',?,'desktop','official','works')").run(id, Date.now());
  db.query("INSERT INTO report_flags (id,report_id,user_id,reason,detail) VALUES ('flag-1',?,'user-a','spam','')").run(id);
  const options = { method: "POST", body: JSON.stringify({ decision: "delete", reason: "Spam" }) };
  expect((await request(`/api/moderation/${id}`, options)).status).toBe(403);
  expect((await request("/api/moderation/accounts/76561198000000001")).status).toBe(403);
  expect((await request("/api/moderation/history")).status).toBe(403);
  expect((await request("/api/moderation/history/unknown/related")).status).toBe(403);
  expect(db.query("SELECT id FROM reports WHERE id = ?").get(id)).toEqual({ id });
  db.exec("UPDATE user SET role = 'moderator' WHERE id = 'user-a'");
  const moderatorAccounts = await request("/api/admin?q=User%20B");
  expect(moderatorAccounts.status).toBe(200);
  const moderatorList = await moderatorAccounts.json() as { items: Record<string, unknown>[] };
  expect(moderatorList.items).toContainEqual(expect.objectContaining({ id: "user-b", can_mute: true, can_manage: false }));
  expect(JSON.stringify(moderatorList)).not.toContain("@example.test");
  expect((await request("/api/admin/user-b", { method: "POST", body: JSON.stringify({ operation: "mute-reports", durationDays: 1, reason: "Flag review" }) })).status).toBe(200);
  expect(db.query("SELECT reports_muted FROM user WHERE id = 'user-b'").get()).toEqual({ reports_muted: 1 });
  expect((await request("/api/admin/user-b", { method: "POST", body: JSON.stringify({ operation: "unmute-reports" }) })).status).toBe(200);
  expect(db.query("SELECT reports_muted FROM user WHERE id = 'user-b'").get()).toEqual({ reports_muted: 0 });
  expect(db.query("SELECT actor_id FROM moderation_history WHERE target_user_id = 'user-b' AND action = 'mute-reports'").get()).toEqual({ actor_id: "user-a" });
  expect((await request("/api/admin/user-b", { method: "POST", body: JSON.stringify({ operation: "ban", reason: "test" }) })).status).toBe(403);
  expect((await request("/api/admin/user-b", { method: "POST", body: JSON.stringify({ operation: "revoke" }) })).status).toBe(403);
  expect((await request("/api/admin/user-a", { method: "POST", body: JSON.stringify({ operation: "mute-reports", durationDays: 1 }) })).status).toBe(403);
  db.exec("UPDATE user SET role = 'moderator', ban_reason = 'private admin note' WHERE id = 'user-b'");
  db.query("INSERT INTO moderation_history (id,actor_id,target_user_id,action,reason,created_at) VALUES ('ban-history','user-a','user-b','ban','private admin note',?)").run(Date.now());
  expect((await request("/api/admin/user-b", { method: "POST", body: JSON.stringify({ operation: "mute-reports", durationDays: 1 }) })).status).toBe(403);
  const moderatorStaffView = await request("/api/moderation/accounts/76561198000000001").then((response) => response.json());
  expect(JSON.stringify(moderatorStaffView)).not.toContain("private admin note");
  expect(moderatorStaffView).toMatchObject({ can_mute: false, can_manage: false, can_change_role: false });
  db.exec("UPDATE user SET role = 'user', ban_reason = NULL WHERE id = 'user-b'");
  expect((await request("/api/auth/admin/update-user", { method: "POST", body: JSON.stringify({ userId: "user-b", data: { email: "other@example.test" } }) })).status).toBe(404);
  for (let i = 0; i < 11; i++) {
    db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES (?,888,'user-a','community','public',?,'desktop','official','works')").run(`pending-${i}`, Date.now());
    db.query("INSERT INTO report_flags (id,report_id,user_id,reason,detail) VALUES (?,?,'user-b','other','')").run(`extra-${i}`, `pending-${i}`);
  }
  const queue = await request("/api/moderation").then((res) => res.json()) as { counts: { total: number; flagged: number; pending: number }; items: { id: string; author_name: string | null }[]; total: number };
  expect(queue.counts).toEqual({ total: 12, flagged: 12 });
  expect(queue.items).toHaveLength(10);
  const pageTwo = await request("/api/moderation?page=2").then((res) => res.json()) as { items: { id: string }[] };
  expect(pageTwo.items).toHaveLength(2);
  expect(pageTwo.items.every((item) => !queue.items.some((first) => first.id === item.id))).toBe(true);
  const flagged = await request("/api/moderation?view=flagged").then((res) => res.json()) as { total: number; items: { id: string; author_name: string }[] };
  expect(flagged.total).toBe(12);
  expect((await request("/api/moderation?reason=spam").then((r) => r.json()) as { total: number }).total).toBe(1);
  const details = await request("/api/moderation?reason=spam").then((r) => r.json()) as { items: { flags: string }[] };
  const moderatorFlag = JSON.parse(details.items[0].flags)[0];
  expect(moderatorFlag).toMatchObject({ reason: "spam", redacted: true });
  expect(moderatorFlag).not.toHaveProperty("user_id");
  expect(moderatorFlag).not.toHaveProperty("user_name");
  expect(moderatorFlag).not.toHaveProperty("user_avatar");
  expect(moderatorFlag).not.toHaveProperty("user_steam_id");
  expect(details.items).toContainEqual(expect.objectContaining({ id, author_name: "User B", author_avatar: "https://avatars.steamstatic.com/test.jpg" }));
  expect((await request("/api/moderation?view=invalid")).status).toBe(400);
  expect((await request(`/api/moderation/${id}`, options)).status).toBe(200);
  expect(db.query("SELECT visibility FROM reports WHERE id = ?").get(id)).toEqual({ visibility: "hidden" });
  expect((await request(`/api/moderation/${id}`, { method: "POST", body: JSON.stringify({ decision: "permanent" }) })).status).toBe(403);
  expect((await request("/api/admin/user-b")).status).toBe(404);
  expect((await request("/api/admin/user-b", { method: "POST", body: JSON.stringify({ operation: "set-role", role: "admin" }) })).status).toBe(403);
  const modAccount = await request("/api/moderation/accounts/76561198000000001").then((r) => r.json()) as Record<string, unknown>;
  expect(modAccount).toMatchObject({ account: { name: "User B", image: "https://avatars.steamstatic.com/test.jpg", avatar: "https://avatars.steamstatic.com/test.jpg", role: "user", reports_muted: 0 }, can_manage: false, can_change_role: false, can_mute: true, flag_count: 1, reports: expect.arrayContaining([expect.objectContaining({ id, short_id: expect.any(String), visibility: "hidden" })]), history: expect.arrayContaining([expect.objectContaining({ action: "report-delete", reason: "Spam" })]) });
  expect(JSON.stringify(modAccount)).not.toContain("b@example.test");
  expect(modAccount).toMatchObject({ account: { steam_id: "76561198000000001" } });
  expect(db.query("SELECT resolved_at FROM report_flags WHERE id = 'flag-1'").get()).toEqual({ resolved_at: null });
  const deletedQueue = await request("/api/moderation?view=deleted").then((r) => r.json()) as { items: { flags: string; delete_reason: string; deleted_by: string; delete_expires_at: number }[] };
  expect(deletedQueue.items[0]).toMatchObject({ delete_reason: "Spam", deleted_by: "User A" });
  expect(JSON.parse(deletedQueue.items[0].flags)).toHaveLength(1);
  expect(deletedQueue.items[0].delete_expires_at).toBeGreaterThan(Date.now());
  expect((await request("/api/moderation?view=flagged").then((r) => r.json()) as { total: number }).total).toBe(11);
  expect((await request(`/api/moderation/${id}`, { method: "POST", body: JSON.stringify({ decision: "dismiss" }) })).status).toBe(409);
  const historyResponse = await request("/api/moderation/history").then((r) => r.json()) as { items: { id: string; action: string; game_title: string; reason: string; retained_flags: string; flags_snapshot: string }[] };
  const historyEntry = historyResponse.items.find((item) => item.action === "report-delete" && item.game_title === "Moderation test");
  expect(historyEntry).toMatchObject({ reason: "Spam", actor_name: "User A", actor_id: "user-a", actor_steam_id: "76561198000000000", target_name: "User B", target_user_id: "user-b", target_steam_id: "76561198000000001", target_avatar: "https://avatars.steamstatic.com/test.jpg", report_visibility: "hidden" });
  const retainedFlag = JSON.parse(historyEntry?.retained_flags ?? "[]")[0];
  const snapshotFlag = JSON.parse(historyEntry?.flags_snapshot ?? "[]")[0];
  for (const flag of [retainedFlag, snapshotFlag]) {
    expect(flag).toMatchObject({ reason: "spam", redacted: true });
    expect(flag).not.toHaveProperty("user_id");
    expect(flag).not.toHaveProperty("user_name");
    expect(flag).not.toHaveProperty("user_steam_id");
  }
  expect((await request("/api/moderation/history?action=delete&field=contributor&q=User%20B").then((r) => r.json()) as { total: number }).total).toBe(1);
  expect((await request("/api/moderation/history?field=game&q=not-a-game").then((r) => r.json()) as { total: number }).total).toBe(0);
  expect((await request("/api/moderation/history?action=invalid")).status).toBe(400);
  const related = await request(`/api/moderation/history/${historyEntry?.id}/related`).then((r) => r.json()) as { items: { action: string }[] };
  expect(related.items).toContainEqual(expect.objectContaining({ action: "report-delete" }));
  expect(JSON.stringify(historyResponse)).not.toContain("@example.test");
  await purgeDeletedReports(binding as never, Date.now());
  expect(db.query("SELECT id FROM reports WHERE id = ?").get(id)).toEqual({ id });
  expect((await request("/api/moderation?view=deleted").then((r) => r.json()) as { total: number }).total).toBe(1);
  expect((await request(`/api/moderation/${id}`, { method: "POST", body: JSON.stringify({ decision: "restore" }) })).status).toBe(200);
  expect(db.query("SELECT visibility FROM reports WHERE id = ?").get(id)).toEqual({ visibility: "public" });
  expect((await request("/api/moderation?view=flagged").then((r) => r.json()) as { total: number }).total).toBe(12);
  expect((await request(`/api/moderation/${id}`, options)).status).toBe(200);
  await purgeDeletedReports(binding as never, Date.now() + 31 * 86400000);
  expect(db.query("SELECT id FROM reports WHERE id = ?").get(id)).toBeNull();
  expect(db.query("SELECT id FROM reports WHERE id = ?").get(id)).toBeNull();
  expect(db.query("SELECT id FROM report_flags WHERE report_id = ?").get(id)).toBeNull();
  const historyAfterPurge = await request("/api/moderation/history").then((r) => r.json()) as { items: { action: string; target_user_id: string; report_visibility: string | null; retained_flags: string; flags_snapshot: string }[] };
  const retainedHistory = historyAfterPurge.items.find((item) => item.action === "report-delete" && item.target_user_id === "user-b");
  expect(retainedHistory?.report_visibility).toBeNull();
  expect(JSON.parse(retainedHistory?.retained_flags ?? "[]")).toEqual([]);
  expect(JSON.parse(retainedHistory?.flags_snapshot ?? "[]")).toContainEqual(expect.objectContaining({ reason: "spam", redacted: true }));
  expect(db.query("SELECT total FROM game_stats WHERE app_id = 888").get()).toEqual({ total: 11 });
  expect(db.query("SELECT action, actor_id, target_user_id FROM moderation_history WHERE report_id = ? AND action = 'report-delete' LIMIT 1").get(id)).toEqual({ action: "report-delete", actor_id: "user-a", target_user_id: "user-b" });
});

test("admins can mute reports for a signed-in account and restore access", async () => {
  db.exec("UPDATE user SET role = 'admin' WHERE id = 'user-a'");
  // Keep this target conflict-free: the retaliation guard is covered separately.
  db.exec("DELETE FROM report_flags WHERE user_id = 'user-b'");
  db.query("INSERT INTO session (id,token,user_id,expires_at) VALUES (?,?,?,?)").run("session-b", "token-b", "user-b", Date.now() + 3600_000);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("token-b"));
  const userCookie = `protonlog-edge.session_token=${encodeURIComponent(`token-b.${btoa(String.fromCharCode(...new Uint8Array(signature)))}`)}`;
  const headers = { cookie: userCookie };
  const adminPath = "/api/admin/user-b";
  expect((await request(adminPath, { method: "POST", headers, body: JSON.stringify({ operation: "mute-reports" }) })).status).toBe(403);
  expect((await request("/api/moderation/accounts/76561198000000001", { headers })).status).toBe(403);
  expect((await request("/api/auth/update-user", { method: "POST", headers, body: JSON.stringify({ reportsMuted: false }) })).status).toBe(400);
  expect((await request(adminPath, { method: "POST", body: JSON.stringify({ operation: "mute-reports", durationDays: -1 }) })).status).toBe(400);
  expect((await request(adminPath, { method: "POST", body: JSON.stringify({ operation: "mute-reports", durationDays: 1.5 }) })).status).toBe(400);
  expect((await request(adminPath, { method: "POST", body: "null" })).status).toBe(400);
  expect((await request(adminPath, { method: "POST", body: JSON.stringify({ operation: "mute-reports", durationDays: 1, reason: "Spam" }) })).status).toBe(200);
  expect(db.query("SELECT reports_muted FROM user WHERE id = 'user-b'").get()).toEqual({ reports_muted: 1 });
  expect((db.query("SELECT reports_mute_expires_at FROM user WHERE id = 'user-b'").get() as { reports_mute_expires_at: number }).reports_mute_expires_at).toBeGreaterThan(Date.now());
  const report = { appId: "777", platform: "desktop", runner: "official", outcome: "works", testedOn: new Date().toISOString().slice(0, 10), notes: "The game works well." };
  expect((await request("/api/reports", { method: "POST", headers, body: JSON.stringify(report) })).status).toBe(403);
  const existing = "50000000-0000-4000-8000-000000000001";
  db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES (?,777,'user-b','community','public',?,'desktop','official','works')").run(existing, Date.now());
  expect((await request(`/api/reports/${existing}`, { method: "PUT", headers, body: JSON.stringify(report) })).status).toBe(403);
  expect((await request("/api/session", { headers })).status).toBe(200);
  expect((await request(adminPath, { method: "POST", body: JSON.stringify({ operation: "unmute-reports" }) })).status).toBe(200);
  expect((await request(`/api/reports/${existing}`, { method: "PUT", headers, body: JSON.stringify(report) })).status).toBe(200);
  db.query("UPDATE user SET image = ? WHERE id = 'user-b'").run("https://avatars.steamstatic.com/test.jpg");
  const details = await request("/api/moderation/accounts/76561198000000001");
  expect(details.status).toBe(200);
  expect(await details.json()).toMatchObject({ account: { id: "user-b", image: "https://avatars.steamstatic.com/test.jpg" }, report_count: 1, can_manage: true, history: expect.arrayContaining([expect.objectContaining({ action: "mute-reports", reason: "Spam" }), expect.objectContaining({ action: "unmute-reports" }), expect.objectContaining({ action: "report-delete" })]) });
  expect((await request("/api/moderation/accounts/missing")).status).toBe(404);
  expect((await request("/api/moderation/accounts/user-b")).status).toBe(404);
  expect((await request("/api/moderation/accounts/76561198000000999")).status).toBe(404);
  const search = await request("/api/admin?q=76561198000000001");
  const searchData = await search.json() as { items: { id: string; image: string | null }[] };
  expect(searchData.items).toEqual([expect.objectContaining({ id: "user-b", image: "https://avatars.steamstatic.com/test.jpg" })]);
  const byName = await request("/api/admin?q=User%20B");
  expect((await byName.json() as { items: { id: string }[] }).items.map((account) => account.id)).toEqual(["user-b"]);
  const wildcard = await request("/api/admin?q=%25");
  expect((await wildcard.json() as { items: unknown[] }).items).toEqual([]);
  const admins = await request("/api/admin?role=admin");
  expect((await admins.json() as { total: number }).total).toBe(1);
  const badFilter = await request("/api/admin?status=other");
  expect(badFilter.status).toBe(400);
  expect((await request(adminPath, { method: "POST", body: JSON.stringify({ operation: "mute-reports", durationDays: 0 }) })).status).toBe(200);
  expect(db.query("SELECT reports_mute_expires_at FROM user WHERE id = 'user-b'").get()).toEqual({ reports_mute_expires_at: null });
  expect((await request("/api/admin?status=muted").then((res) => res.json()) as { total: number }).total).toBe(1);
  db.exec("UPDATE user SET reports_mute_expires_at = 1 WHERE id = 'user-b'");
  expect((await request("/api/admin?status=muted").then((res) => res.json()) as { total: number }).total).toBe(0);
  expect((await request(`/api/reports/${existing}`, { method: "PUT", headers, body: JSON.stringify(report) })).status).toBe(200);
  for (let i = 0; i < 26; i++) {
    db.query("INSERT INTO user (id,steam_id,name,email) VALUES (?,?,?,?)").run(`page-${i}`, `9${String(i).padStart(16, "0")}`, `Page ${i}`, `page${i}@example.test`);
  }
  const pageOne = await request("/api/admin?page=1").then((res) => res.json()) as { items: { id: string }[]; total: number; stats: { total: number } };
  const pageTwo = await request("/api/admin?page=2").then((res) => res.json()) as { items: { id: string }[] };
  expect(pageOne.total).toBe(28);
  expect(pageOne.stats.total).toBe(28);
  expect(pageOne.items).toHaveLength(25);
  expect(pageTwo.items).toHaveLength(3);
  expect(pageTwo.items.every((item) => !pageOne.items.some((first) => first.id === item.id))).toBe(true);
  const sorted = await request("/api/admin?sort=name&direction=desc&page=1").then((res) => res.json()) as { items: { id: string }[] };
  expect(sorted.items[0].id).toBe("user-b");
  const sortedPageTwo = await request("/api/admin?sort=name&direction=desc&page=2").then((res) => res.json()) as { items: { id: string }[] };
  expect(sortedPageTwo.items.every((item) => !sorted.items.some((first) => first.id === item.id))).toBe(true);
  expect((await request("/api/admin?sort=not-a-column")).status).toBe(400);
  expect((await request("/api/admin/steam-profiles?ids=76561198000000001")).status).toBe(404);
  expect((await request("/api/moderation/accounts/76561198000000001", { headers })).status).toBe(403);
  expect((await request("/api/admin/user-a", { method: "POST", body: JSON.stringify({ operation: "set-role", role: "user" }) })).status).toBe(403);
  expect((await request(adminPath, { method: "POST", body: JSON.stringify({ operation: "set-role", role: "superuser" }) })).status).toBe(400);
  expect((await request(adminPath, { method: "POST", body: JSON.stringify({ operation: "set-role", role: "moderator" }) })).status).toBe(200);
  expect(db.query("SELECT role FROM user WHERE id = 'user-b'").get()).toEqual({ role: "moderator" });
  expect(db.query("SELECT reason FROM moderation_history WHERE target_user_id = 'user-b' AND action = 'set-role'").get()).toEqual({ reason: "user → moderator" });
  expect((await request("/api/moderation/accounts/76561198000000001", { headers })).status).toBe(200);
  expect((await request(adminPath, { method: "POST", body: JSON.stringify({ operation: "set-role", role: "admin" }) })).status).toBe(200);
  expect((await request(adminPath, { method: "POST", body: JSON.stringify({ operation: "set-role", role: "user" }) })).status).toBe(200);
  const changes = db.query("SELECT reason FROM moderation_history WHERE target_user_id = 'user-b' AND action = 'set-role'").all();
  expect(changes).toContainEqual({ reason: "admin → user" });
  db.query("INSERT INTO report_flags (id,report_id,user_id,reason,detail) VALUES ('admin-permanent-flag',?,'user-a','spam','')").run(existing);
  expect((await request(`/api/moderation/${existing}`, { method: "POST", body: JSON.stringify({ decision: "delete", reason: "Spam" }) })).status).toBe(200);
  expect((await request(`/api/moderation/${existing}`, { method: "POST", body: JSON.stringify({ decision: "permanent" }) })).status).toBe(200);
  expect(db.query("SELECT id FROM reports WHERE id = ?").get(existing)).toBeNull();
  expect(db.query("SELECT id FROM report_flags WHERE id = 'admin-permanent-flag'").get()).toBeNull();
});

test("flagging a report keeps it visible in the community", async () => {
  const id = "60000000-0000-4000-8000-000000000002";
  db.exec("INSERT INTO games (app_id,title) VALUES (1010,'Flag visibility test')");
  db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES (?,1010,'user-b','community','public',?,'desktop','official','works')").run(id, Date.now());
  expect((await request(`/api/reports/${id}/flag`, { method: "POST", body: JSON.stringify({ reason: "spam", detail: "Review this" }) })).status).toBe(200);
  const gameReports = await request("/api/games/1010/reports?age=all").then((r) => r.json()) as { items: { id: string }[] };
  expect(gameReports.items.map((item) => item.id)).toContain(id);
  const profile = await request("/api/contributors/76561198000000001").then((r) => r.json()) as { reports: { id: string }[] };
  expect(profile.reports.map((report) => report.id)).toContain(id);
  expect(db.query("SELECT visibility FROM reports WHERE id = ?").get(id)).toEqual({ visibility: "public" });
});

test("a dismissed flag can be submitted again and returns to moderation", async () => {
  const id = "60000000-0000-4000-8000-000000000001";
  db.exec("INSERT INTO games (app_id,title) VALUES (999,'Flag test')");
  db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES (?,999,'user-b','community','public',?,'desktop','official','works')").run(id, Date.now());
  const flag = (reason: string) => request(`/api/reports/${id}/flag`, { method: "POST", body: JSON.stringify({ reason, detail: "Review this" }) });
  expect((await flag("spam")).status).toBe(200);
  const duplicate = await flag("spam");
  expect(duplicate.status).toBe(409);
  expect(await duplicate.json()).toMatchObject({ error: "You have already flagged this report; it is awaiting review." });
  expect((await request(`/api/moderation/${id}`, { method: "POST", body: JSON.stringify({ decision: "dismiss" }) })).status).toBe(200);
  const dismissedSnapshot = db.query("SELECT flags_snapshot FROM moderation_history WHERE report_id = ? AND action = 'report-dismiss'").get(id) as { flags_snapshot: string };
  const dismissedFlags = JSON.parse(dismissedSnapshot.flags_snapshot) as Record<string, unknown>[];
  expect(dismissedFlags).toContainEqual(expect.objectContaining({ reason: "spam", user_id: "user-a" }));
  expect(dismissedFlags[0]).not.toHaveProperty("user_name");
  expect(dismissedFlags[0]).not.toHaveProperty("detail");
  expect((await flag("privacy")).status).toBe(200);
  expect(db.query("SELECT reason, resolved_at FROM report_flags WHERE report_id = ? AND user_id = 'user-a'").get(id)).toEqual({ reason: "privacy", resolved_at: null });
  const queue = await request("/api/moderation?view=flagged&reason=privacy").then((r) => r.json()) as { items: { id: string }[] };
  expect(queue.items).toContainEqual(expect.objectContaining({ id }));
  db.query("UPDATE reports SET visibility = 'hidden' WHERE id = ?").run(id);
  expect((await flag("spam")).status).toBe(409);
});

test("account and contributor pages read saved profiles without Steam profile requests", async () => {
  const originalFetch = globalThis.fetch;
  let outboundRequests = 0;
  globalThis.fetch = (async () => { outboundRequests++; throw new Error("Unexpected Steam request"); }) as typeof fetch;
  try {
    const configured = { DB: binding, BETTER_AUTH_SECRET: secret, APP_ORIGIN: "http://localhost", STEAM_WEB_API_KEY: "configured" } as never;
    const fetchPage = (path: string) => worker.fetch(new Request(`http://localhost${path}`, { headers: { cookie, origin: "http://localhost" } }), configured, ctx);
    const session = await fetchPage("/api/session");
    expect(session.status).toBe(200);
    const sessionData = await session.json() as Record<string, unknown>;
    expect(sessionData).toMatchObject({ display_name: "User A", avatar: null });
    expect(sessionData).not.toHaveProperty("steam_name");
    expect(sessionData).not.toHaveProperty("steam_avatar");
    expect(sessionData).not.toHaveProperty("has_avatar");
    db.exec("INSERT INTO games (app_id,title) VALUES (1003,'Contributor profile test')");
    db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES ('contributor-profile-report',1003,'user-b','community','public',?,'desktop','official','works')").run(Date.now());
    expect((await fetchPage("/api/profile")).status).toBe(200);
    const contributor = await fetchPage("/api/contributors/76561198000000001");
    expect(contributor.status).toBe(200);
    const contributorData = await contributor.json() as Record<string, unknown>;
    expect(contributorData).toMatchObject({ display_name: "User B", avatar: "https://avatars.steamstatic.com/test.jpg" });
    expect(contributorData).not.toHaveProperty("has_avatar");
    const publicReports = await fetchPage("/api/games/1003/reports?device=desktop").then((response) => response.json()) as { items: { author_name: string | null; author_steam_id: string | null }[] };
    expect(publicReports.items[0]).toMatchObject({
      author_name: "User B",
      author_steam_id: "76561198000000001",
    });
    expect((await fetchPage("/api/admin")).status).toBe(200);
    expect((await fetchPage("/api/moderation/accounts/76561198000000001")).status).toBe(200);
    expect(outboundRequests).toBe(0);
  } finally { globalThis.fetch = originalFetch; }
});

test("moderation account pages expose all reports, flags and actions without overlapping equal timestamps", async () => {
  db.exec("UPDATE user SET role = 'moderator' WHERE id = 'user-a'");
  db.exec("INSERT INTO user (id,steam_id,name,email) VALUES ('pagination-user','76561198000000002','Pagination user','pagination@example.test')");
  db.exec("INSERT INTO games (app_id,title) VALUES (99999,'Pagination game')");
  for (let i = 0; i < 12; i++) {
    const id = `pagination-report-${String(i).padStart(2, '0')}`;
    db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,created_at,platform,runner,outcome) VALUES (?,99999,'pagination-user','community',?,1700000000000,1700000000000,'desktop','official','works')").run(id, i === 0 ? "hidden" : "public");
    db.query("INSERT INTO report_flags (id,report_id,user_id,reason,detail,created_at) VALUES (?,?,'user-a','spam','',1700000000000)").run(`pagination-flag-${i}`, id);
    db.query("INSERT INTO moderation_history (id,actor_id,target_user_id,action,created_at) VALUES (?,'user-a','pagination-user','mute-reports',1700000000000)").run(`pagination-history-${i}`);
  }
  const first = await request('/api/moderation/accounts/76561198000000002').then((r) => r.json()) as { reports: { id: string }[]; flags: { id: string }[]; history: { id: string }[]; report_count: number; flag_count: number; history_count: number; page: number; pageSize: number };
  const second = await request('/api/moderation/accounts/76561198000000002?page=2').then((r) => r.json()) as typeof first;
  expect(first).toMatchObject({ report_count: 12, flag_count: 12, history_count: 12, page: 1, pageSize: 10 });
  expect(second.page).toBe(2);
  for (const key of ['reports', 'flags', 'history'] as const) {
    expect(first[key]).toHaveLength(10);
    expect(second[key]).toHaveLength(2);
    expect(new Set([...first[key], ...second[key]].map((item) => item.id)).size).toBe(12);
  }
  const publicProfile = await request('/api/contributors/76561198000000002').then((r) => r.json());
  expect(publicProfile.stats).toEqual({ published_reports: 11, games_tested: 1, latest_report: 1700000000000 });
  expect(JSON.stringify(first)).not.toContain('pagination@example.test');
  expect((await request('/api/moderation/accounts/76561198000000002?page=invalid').then((r) => r.json())).page).toBe(1);
});

test("authors can soft-delete flagged reports but not hidden reports", async () => {
  db.exec("INSERT INTO games (app_id,title) VALUES (1001,'Author deletion test')");
  const flagged = "70000000-0000-4000-8000-000000000001";
  const hidden = "70000000-0000-4000-8000-000000000002";
  const clean = "70000000-0000-4000-8000-000000000003";
  const insert = db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES (?,1001,'user-a','community',?,?,'desktop','official','works')");
  insert.run(flagged, "public", Date.now());
  insert.run(hidden, "hidden", Date.now());
  insert.run(clean, "public", Date.now());
  db.query("INSERT INTO report_flags (id,report_id,user_id,reason,detail) VALUES ('author-delete-flag',?,'user-b','wrong-game','')").run(flagged);
  const edit = {
    appId: "1001",
    platform: "desktop",
    runner: "official",
    outcome: "works",
    testedOn: new Date().toISOString().slice(0, 10),
    notes: "Edited while flagged.",
  };
  expect((await request(`/api/reports/${flagged}`, { method: "PUT", body: JSON.stringify(edit) })).status).toBe(409);

  expect((await request(`/api/reports/${flagged}`, { method: "DELETE" })).status).toBe(200);
  expect(db.query("SELECT visibility FROM reports WHERE id = ?").get(flagged)).toEqual({
    visibility: "author-deleted",
  });
  expect(db.query("SELECT id FROM report_flags WHERE report_id = ?").get(flagged)).toEqual({
    id: "author-delete-flag",
  });
  expect((await request(`/api/reports/${flagged}/mine`)).status).toBe(404);
  expect((await request(`/api/reports/${flagged}`, { method: "PUT", body: JSON.stringify(edit) })).status).toBe(404);
  expect((await request(`/api/reports/${flagged}`, { method: "DELETE" })).status).toBe(404);
  const profileAfterDelete = await request("/api/contributors/76561198000000000").then((r) => r.json()) as { reports: { id: string }[] };
  expect(profileAfterDelete.reports.map((report) => report.id)).not.toContain(flagged);
  const queueAfterDelete = await request("/api/moderation?reason=wrong-game").then((r) => r.json()) as {
    items: { id: string; flags: string }[];
  };
  const queued = queueAfterDelete.items.find((item) => item.id === flagged);
  expect(queued).toBeDefined();
  expect(JSON.parse(queued!.flags)).toContainEqual(expect.objectContaining({ reason: "wrong-game" }));
  const authorDeletion = await request(
    "/api/moderation/history?action=delete&field=game&q=Author%20deletion%20test",
  ).then((r) => r.json()) as { items: { action: string; flags_snapshot: string | null }[] };
  const authorDeletionEntry = authorDeletion.items.find((item) => item.action === "report-author-delete");
  expect(authorDeletionEntry).toBeDefined();
  expect(JSON.parse(authorDeletionEntry!.flags_snapshot ?? "[]")).toContainEqual(
    expect.objectContaining({ reason: "wrong-game", redacted: true }),
  );

  expect((await request(`/api/reports/${hidden}`, { method: "DELETE" })).status).toBe(409);
  expect(db.query("SELECT id FROM reports WHERE id = ?").get(hidden)).toEqual({ id: hidden });

  expect((await request(`/api/reports/${clean}`, { method: "DELETE" })).status).toBe(200);
  expect(db.query("SELECT id FROM reports WHERE id = ?").get(clean)).toBeNull();
});

test("moderators cannot self-moderate or retaliate; admins see flagger identity", async () => {
  db.exec("INSERT INTO games (app_id,title) VALUES (1002,'Recusal test')");
  const id = "80000000-0000-4000-8000-000000000001";
  db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES (?,1002,'user-a','community','public',?,'desktop','official','works')").run(id, Date.now());
  db.query("INSERT INTO report_flags (id,report_id,user_id,reason,detail) VALUES ('recusal-flag',?,'user-b','privacy','Sensitive detail')").run(id);

  const moderatorQueue = await request("/api/moderation?reason=privacy").then((r) => r.json()) as { items: { id: string; flags: string }[] };
  const moderatorItem = moderatorQueue.items.find((item) => item.id === id);
  expect(moderatorItem).toBeDefined();
  const moderatorFlag = JSON.parse(moderatorItem!.flags)[0];
  expect(moderatorFlag).toMatchObject({ reason: "privacy", redacted: true });
  expect(moderatorFlag).not.toHaveProperty("user_id");
  expect(moderatorFlag).not.toHaveProperty("user_steam_id");

  expect((await request(`/api/moderation/${id}`, { method: "POST", body: JSON.stringify({ decision: "dismiss" }) })).status).toBe(403);
  expect(db.query("SELECT resolved_at FROM report_flags WHERE id = 'recusal-flag'").get()).toEqual({ resolved_at: null });

  const accountBefore = db.query("SELECT banned, reports_muted, reports_mute_expires_at FROM user WHERE id = 'user-b'").get();
  expect((await request("/api/admin/user-b", { method: "POST", body: JSON.stringify({ operation: "mute-reports", durationDays: 1 }) })).status).toBe(403);

  db.exec("UPDATE user SET role = 'admin' WHERE id = 'user-a'");
  expect((await request("/api/admin/user-b", { method: "POST", body: JSON.stringify({ operation: "mute-reports", durationDays: 1 }) })).status).toBe(403);
  expect((await request("/api/admin/user-b", { method: "POST", body: JSON.stringify({ operation: "ban", reason: "Retaliation" }) })).status).toBe(403);
  expect(db.query("SELECT banned, reports_muted, reports_mute_expires_at FROM user WHERE id = 'user-b'").get()).toEqual(accountBefore);

  const adminQueue = await request("/api/moderation?reason=privacy").then((r) => r.json()) as { items: { id: string; flags: string }[] };
  const adminItem = adminQueue.items.find((item) => item.id === id);
  expect(adminItem).toBeDefined();
  const adminFlag = JSON.parse(adminItem!.flags)[0];
  expect(adminFlag).toMatchObject({ reason: "privacy", user_id: "user-b", user_name: "User B", user_steam_id: "76561198000000001" });
  expect((await request(`/api/moderation/${id}`, { method: "POST", body: JSON.stringify({ decision: "dismiss" }) })).status).toBe(403);

  const history = await request("/api/moderation/history?action=delete&field=game&q=Moderation%20test").then((r) => r.json()) as { items: { flags_snapshot: string | null }[] };
  const snapshot = history.items.flatMap((item) => item.flags_snapshot ? JSON.parse(item.flags_snapshot) : []);
  expect(snapshot).toContainEqual(expect.objectContaining({ reason: "spam", user_name: "User A", user_steam_id: "76561198000000000" }));
});

test("report quota counts deleted creations and blocks metadata before Steam", async () => {
  const quotaToken = "quota-session-token";
  db.exec("INSERT INTO user (id,steam_id,name,email) VALUES ('quota-user','76561198000000009','Quota User','quota@example.test')");
  db.query("INSERT INTO session (id,token,user_id,expires_at) VALUES (?,?,?,?)").run(
    "quota-session",
    quotaToken,
    "quota-user",
    Date.now() + 3600_000,
  );
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(quotaToken));
  const quotaCookie = `protonlog-edge.session_token=${encodeURIComponent(`${quotaToken}.${btoa(String.fromCharCode(...new Uint8Array(signature)))}`)}`;
  const headers = { cookie: quotaCookie };
  db.exec("INSERT INTO games (app_id,title) VALUES (1004,'Quota game')");
  const report = {
    appId: "1004",
    platform: "desktop",
    runner: "official",
    outcome: "works",
    testedOn: new Date().toISOString().slice(0, 10),
    notes: "Quota test report.",
  };
  for (let i = 0; i < 8; i++)
    expect((await request("/api/reports", { method: "POST", headers, body: JSON.stringify(report) })).status).toBe(200);
  const ids = db.query("SELECT id FROM reports WHERE author_id = 'quota-user'").all() as { id: string }[];
  expect(ids).toHaveLength(8);
  for (const { id } of ids)
    expect((await request(`/api/reports/${id}`, { method: "DELETE", headers })).status).toBe(200);

  expect((await request("/api/reports", { method: "POST", headers, body: JSON.stringify(report) })).status).toBe(409);
  const newApp = { ...report, appId: "999999" };
  expect((await request("/api/reports", { method: "POST", headers, body: JSON.stringify(newApp) })).status).toBe(409);
  expect(db.query("SELECT app_id FROM games WHERE app_id = 999999").get()).toBeNull();
});

test("resolved flag details are redacted and old flags are removed", async () => {
  db.exec("INSERT INTO games (app_id,title) VALUES (1005,'Flag retention test')");
  const now = Date.now();
  const insertReport = db.query(
    "INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES (?,1005,'user-b','community','public',?,'desktop','official','works')",
  );
  insertReport.run("flag-retention-report-1", now);
  insertReport.run("flag-retention-report-2", now);
  db.query("INSERT INTO report_flags (id,report_id,user_id,reason,detail,created_at,resolved_at) VALUES ('old-detail',?, 'user-a','privacy','sensitive detail',?,?)").run(
    "flag-retention-report-1",
    now - 100 * 86400000,
    now - 100 * 86400000,
  );
  db.query("INSERT INTO report_flags (id,report_id,user_id,reason,detail,created_at,resolved_at) VALUES ('expired-flag',?, 'user-a','spam','old detail',?,?)").run(
    "flag-retention-report-2",
    now - 400 * 86400000,
    now - 400 * 86400000,
  );
  await purgeFlagPii(binding as never, now);
  expect(db.query("SELECT detail FROM report_flags WHERE id = 'old-detail'").get()).toEqual({ detail: "" });
  expect(db.query("SELECT id FROM report_flags WHERE id = 'expired-flag'").get()).toBeNull();
});

test("contributors can preview their own public profile before publishing", async () => {
  db.exec("INSERT INTO user (id,steam_id,name,email) VALUES ('profile-owner','76561198000000010','Profile Owner','profile-owner@example.test')");
  const profileToken = "profile-session-token";
  db.query("INSERT INTO session (id,token,user_id,expires_at) VALUES (?,?,?,?)").run(
    "profile-session",
    profileToken,
    "profile-owner",
    Date.now() + 3600_000,
  );
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(profileToken));
  const profileCookie = `protonlog-edge.session_token=${encodeURIComponent(`${profileToken}.${btoa(String.fromCharCode(...new Uint8Array(signature)))}`)}`;
  const profilePath = "/api/contributors/76561198000000010";

  const own = await request(profilePath, { headers: { cookie: profileCookie } });
  expect(own.status).toBe(200);
  expect(await own.json()).toMatchObject({
    is_self: true,
    display_name: "Profile Owner",
    stats: { published_reports: 0, games_tested: 0, latest_report: null },
    reports: [],
    hasNext: false,
  });

  // Other visitors still cannot tell whether an empty account exists.
  expect((await request(profilePath, { headers: { cookie: "" } })).status).toBe(404);
  expect((await request(profilePath)).status).toBe(404);
});
