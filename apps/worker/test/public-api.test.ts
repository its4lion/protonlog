import { beforeAll, afterAll, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readdir, readFile } from "node:fs/promises";
import { publicRoutes } from "../src/routes/public";

const db = new Database(":memory:");
const binding = {
  prepare(sql: string) {
    return {
      bind(...params: unknown[]) {
        const statement = db.query(sql);
        return {
          async raw() { return statement.values(...params as never[]); },
          async all() { return { results: statement.all(...params as never[]) }; },
          async run() { statement.run(...params as never[]); return { success: true }; },
        };
      },
    };
  },
  async batch(statements: { all(): Promise<unknown> }[]) { return Promise.all(statements.map((statement) => statement.all())); },
};
const env = { DB: binding } as never;
const request = (path: string) => publicRoutes.request(`http://localhost/api/v1${path}`, {}, env);

beforeAll(async () => {
  const dir = new URL("../../../packages/d1/migrations/", import.meta.url);
  for (const file of (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort()) {
    db.exec(await readFile(new URL(file, dir), "utf8"));
  }
  db.exec(`INSERT INTO games (app_id,title,genres,deck_status,native_linux) VALUES (10,'Alpha','["Action"]','verified',1),(20,'Beta','["RPG"]','playable',0)`);
  db.exec(`INSERT INTO reports (id,app_id,source,visibility,tested_at,platform,runner,outcome) VALUES ('00000000-0000-4000-8000-000000000001',10,'protondb','public',1700000000000,'deck','official','works'),('00000000-0000-4000-8000-000000000002',10,'protondb','pending',1700000000000,'deck','official','works'),('00000000-0000-4000-8000-000000000003',20,'protondb','public',1700000000000,'desktop','official','works')`);
});
afterAll(() => db.close());

test("game lookup validates ID and returns 404 for missing games", async () => {
  const response = await request("/games/10");
  expect(response.status).toBe(200);
  expect((await response.json() as { game: { title: string } }).game.title).toBe("Alpha");
  expect((await request("/games/not-a-number")).status).toBe(400);
  expect((await request("/games/999")).status).toBe(404);
});

test("game reports exclude pending reports", async () => {
  const response = await request("/games/10/reports?device=deck");
  expect(response.status).toBe(200);
  const body = await response.json() as { items: { id: string }[] };
  expect(body.items.map((item) => item.id)).toEqual(["00000000-0000-4000-8000-000000000001"]);

});

test("OpenAPI documents only the retained public routes", async () => {
  const spec = await (await request("/openapi.json")).json() as { paths: Record<string, { get: { parameters: { name: string }[] } }> };
  expect(Object.keys(spec.paths)).toContain("/games/{id}");
  expect(Object.keys(spec.paths)).toContain("/games/{id}/reports");
  expect(Object.keys(spec.paths)).toContain("/reports");
  expect(Object.keys(spec.paths)).not.toContain("/catalog");
  expect((await request("/catalog")).status).toBe(404);
});

test("published reports export supports cursor pagination without author data", async () => {
  const first = await request("/reports?limit=1");
  expect(first.status).toBe(200);
  const page = await first.json() as { items: Record<string, unknown>[]; nextCursor: string | null };
  expect(page.items).toHaveLength(1);
  expect(page.nextCursor).toMatch(/^\d+_[0-9a-f-]{36}$/i);
  expect(page.items[0]).not.toHaveProperty("author_steam_id");
  expect(page.items[0]).not.toHaveProperty("author_name");
  const second = await request(`/reports?limit=1&after=${encodeURIComponent(page.nextCursor!)}`);
  expect(second.status).toBe(200);
  const next = await second.json() as { items: Record<string, unknown>[] };
  expect(next.items).toHaveLength(1);
  expect(next.items[0].id).not.toBe(page.items[0].id);
  expect((await request("/reports?after=invalid")).status).toBe(400);
  expect(
    (await request("/reports?after=9007199254740991_00000000-0000-4000-8000-000000000000")).status,
  ).toBe(400);
});

test("only public read routes are eligible for the public cache", async () => {
  const { cacheable } = await import("../src/services/cache");
  expect(cacheable(new URL("https://example.test/api/v1/catalog?deck=verified"))).toBe(false);
  expect(cacheable(new URL("https://example.test/api/v1/games/10"))).toBe(true);
  expect(cacheable(new URL("https://example.test/api/v1/games/10?page=2"))).toBe(true);
  expect(cacheable(new URL("https://example.test/api/v1/games/10/reports"))).toBe(true);
  expect(cacheable(new URL("https://example.test/api/v1/games/10/reports?page=2"))).toBe(true);
  expect(cacheable(new URL("https://example.test/api/v1/reports"))).toBe(true);
  expect(cacheable(new URL("https://example.test/api/library"))).toBe(false);
  expect(cacheable(new URL("https://example.test/api/home?communityOnly=1"))).toBe(true);
  expect(cacheable(new URL("https://example.test/api/games/10?communityOnly=1"))).toBe(true);
  expect(cacheable(new URL("https://example.test/api/games/10?includeReports=1"))).toBe(true);
  expect(cacheable(new URL("https://example.test/api/activity?device=deck&communityOnly=1"))).toBe(true);
  expect(cacheable(new URL("https://example.test/api/session"))).toBe(false);
  expect(cacheable(new URL("https://example.test/api/profile"))).toBe(false);
  expect(cacheable(new URL("https://example.test/api/moderation"))).toBe(false);
});

test("robots.txt and sitemap.xml describe the public site", async () => {
  const worker = (await import("../src/index")).default;
  const robots = await worker.fetch(new Request("https://example.test/robots.txt"), env, { waitUntil() {} } as never);
  expect(robots.status).toBe(200);
  expect(robots.headers.get("content-type")).toContain("text/plain");
  const robotsBody = await robots.text();
  expect(robotsBody).toContain("Disallow: /admin");
  expect(robotsBody).toContain("Sitemap: https://example.test/sitemap.xml");
  const sitemap = await worker.fetch(new Request("https://example.test/sitemap.xml"), env, { waitUntil() {} } as never);
  expect(sitemap.status).toBe(200);
  expect(sitemap.headers.get("content-type")).toContain("application/xml");
  const sitemapBody = await sitemap.text();
  expect(sitemapBody).toContain("<loc>https://example.test/</loc>");
  expect(sitemapBody).toContain("<loc>https://example.test/explore</loc>");
  expect(sitemapBody).toContain("<loc>https://example.test/about</loc>");
});

test("security headers are set on responses", async () => {
  const worker = (await import("../src/index")).default;
  const globalCaches = globalThis as unknown as { caches?: unknown };
  const previousCaches = globalCaches.caches;
  globalCaches.caches = {
    default: {
      match: async () => undefined,
      put: async () => undefined,
      delete: async () => false,
    },
  };
  try {
    const response = await worker.fetch(
      new Request("https://example.test/api/not-found"),
      {} as never,
      { waitUntil() {} } as never,
    );
    expect(response.status).toBe(404);
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-frame-options")).toBe("DENY");
    expect(response.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");
    expect(response.headers.get("content-security-policy")).toContain("script-src 'self'");
    expect(response.headers.get("strict-transport-security")).toContain("max-age=31536000");
  } finally {
    globalCaches.caches = previousCaches;
  }
});

test("rate-limited requests return 429 with retry guidance", async () => {
  const worker = (await import("../src/index")).default;
  const response = await worker.fetch(new Request("https://example.test/api/v1/games/10"), {
    PUBLIC_API_LIMIT: { limit: async () => ({ success: false }) },
  } as never, { waitUntil() {} } as never);
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("60");
});


test("public and website requests use separate rate limiters", async () => {
  const worker = (await import("../src/index")).default;
  const calls: string[] = [];
  const env = {
    PUBLIC_API_LIMIT: { limit: async () => { calls.push("public"); return { success: false }; } },
    READ_LIMIT: { limit: async () => { calls.push("read"); return { success: false }; } },
    WRITE_LIMIT: { limit: async () => { calls.push("write"); return { success: false }; } },
  } as never;
  const ctx = { waitUntil() {} } as never;
  expect((await worker.fetch(new Request("https://example.test/api/v1/games/10"), env, ctx)).status).toBe(429);
  expect((await worker.fetch(new Request("https://example.test/api/catalog"), env, ctx)).status).toBe(429);
  expect((await worker.fetch(new Request("https://example.test/api/steam/search?q=rob"), env, ctx)).status).toBe(429);
  expect((await worker.fetch(new Request("https://example.test/api/reports", { method: "POST" }), env, ctx)).status).toBe(429);
  // Percent-encoded paths must not select a weaker limiter bucket.
  expect((await worker.fetch(new Request("https://example.test/api/%76%31/games/10"), env, ctx)).status).toBe(429);
  expect((await worker.fetch(new Request("https://example.test/api/%73team/login"), env, ctx)).status).toBe(429);
  expect((await worker.fetch(new Request("https://example.test/api/steam/login"), env, ctx)).status).toBe(429);
  expect(calls).toEqual(["public", "read", "read", "write", "public", "write", "write"]);
});


test("public profiles include published reports and keep pending reports private", async () => {
  const { accountRoutes } = await import("../src/routes/account");
  const publicId = "76561198000000000";
  db.exec(`INSERT INTO user (id,steam_id,name,email) VALUES ('test-user','76561198000000000','test','test@example.test')`);
  db.exec(`INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES ('20000000-0000-4000-8000-000000000001',10,'test-user','community','public',1700000000000,'deck','official','works'),('20000000-0000-4000-8000-000000000002',10,'test-user','community','pending',1700000000000,'deck','official','works')`);
  const response = await accountRoutes.request(`http://localhost/api/contributors/${publicId}`, {}, env);
  expect(response.status).toBe(200);
  const profile = await response.json() as { display_name: string; reports: { id: string; runner: string; source: string }[] };
  expect(profile.display_name).toBe("test");
  expect(profile.reports).toHaveLength(1);
  expect(profile.reports[0]).toMatchObject({ id: "20000000-0000-4000-8000-000000000001", runner: "official", source: "community" });
  db.exec("UPDATE user SET name = 'Steam User 76561198000000000' WHERE id = 'test-user'");
  const fallbackProfile = await accountRoutes.request(`http://localhost/api/contributors/${publicId}`, {}, env).then((r) => r.json()) as { display_name: string };
  expect(fallbackProfile.display_name).toBe("ProtonLog contributor");
  expect((await accountRoutes.request("http://localhost/api/contributors/not-valid", {}, env)).status).toBe(404);
  const gameResponse = await request("/games/10/reports?device=deck");
  const body = await gameResponse.json() as { items: Record<string, unknown>[] };
  const publicReport = body.items.find((item) => item.id === "20000000-0000-4000-8000-000000000001");
  expect(publicReport).toBeDefined();
  expect(publicReport).not.toHaveProperty("author_steam_id");
  expect(publicReport).not.toHaveProperty("author_name");
  expect(publicReport).not.toHaveProperty("author_avatar");
});

test("contributor stats count all published reports across pages without exposing hidden reports", async () => {
  const { accountRoutes } = await import("../src/routes/account");
  db.exec("INSERT INTO user (id,steam_id,name,email) VALUES ('stats-user','76561198000000002','Stats user','stats@example.test'),('empty-user','76561198000000003','Empty user','empty@example.test')");
  const insert = db.prepare("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES (?,?,?,'community',?,?,'deck','official','works')");
  for (let i = 0; i < 27; i++) insert.run(`profile-stats-${i}`, i % 2 ? 20 : 10, "stats-user", "public", 1700000000000 + i * 1000);
  insert.run("profile-stats-hidden", 10, "stats-user", "hidden", 1900000000000);
  for (const page of [1, 2]) {
    const response = await accountRoutes.request(`http://localhost/api/contributors/76561198000000002?page=${page}`, {}, env);
    const profile = await response.json() as { stats: unknown; reports: unknown[] };
    expect(profile.stats).toEqual({ published_reports: 27, games_tested: 2, latest_report: 1700000026000 });
    expect(profile.reports).toHaveLength(page === 1 ? 25 : 2);
  }
  const empty = await accountRoutes.request("http://localhost/api/contributors/76561198000000003", {}, env);
  expect(empty.status).toBe(404);
});
