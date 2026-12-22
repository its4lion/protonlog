import { afterAll, beforeAll, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readdir, readFile } from "node:fs/promises";
import worker from "../src/index";

const db = new Database(":memory:");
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
const env = { DB: binding, APP_ORIGIN: "http://localhost" } as never;
const background: Promise<unknown>[] = [];
const ctx = { waitUntil(task: Promise<unknown>) { background.push(task); } } as never;
const cacheStore = new Map<string, Response>();
const cacheKey = (key: string | Request) => (typeof key === "string" ? key : key.url);
let fetchCalls: string[] = [];
const originalFetch = globalThis.fetch;
const originalCaches = Object.getOwnPropertyDescriptor(globalThis, "caches");

function request(path: string) {
  return worker.fetch(new Request(`http://localhost${path}`), env, ctx);
}

beforeAll(async () => {
  const dir = new URL("../../../packages/d1/migrations/", import.meta.url);
  for (const file of (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort()) db.exec(await readFile(new URL(file, dir), "utf8"));
  db.exec(`INSERT INTO games (app_id,title,genres,deck_status,native_linux) VALUES (10,'Alpha','["Action"]','verified',1),(20,'Beta','["RPG"]','playable',0)`);
  db.exec(`INSERT INTO reports (id,app_id,source,visibility,tested_at,platform,runner,outcome) VALUES ('30000000-0000-4000-8000-000000000001',10,'protondb','public',1700000000000,'deck','official','works')`);
  db.exec(`INSERT INTO game_stats (app_id,total,works,tweaks,issues,blocked,unknown,latest) VALUES (10,1,1,0,0,0,0,1700000000000)`);
  Object.defineProperty(globalThis, "caches", {
    configurable: true,
    value: {
      default: {
        async match(key: string | Request) { return cacheStore.get(cacheKey(key))?.clone(); },
        async put(key: string | Request, response: Response) { cacheStore.set(cacheKey(key), response.clone()); },
        async delete(key: string | Request) { return cacheStore.delete(cacheKey(key)); },
      },
    },
  });
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    fetchCalls.push(url.pathname);
    if (url.pathname === "/ISteamChartsService/GetMostPlayedGames/v1/")
      return Response.json({ response: { ranks: [{ appid: 10 }] } });
    if (url.pathname === "/IStoreBrowseService/GetItems/v1/")
      return Response.json({
        response: { store_items: [{ appid: 10, success: 1, visible: true, name: "Alpha", type: 0 }] },
      });
    if (url.pathname === "/api/storesearch/")
      return Response.json({
        items: [
          { id: 10, name: "Alpha", type: "app" },
          { id: 99, name: "Steam Only", type: "app" },
        ],
      });
    if (url.pathname === "/api/appdetails") {
      const appid = url.searchParams.get("appids") ?? "10";
      return Response.json({
        [appid]: {
          success: true,
          data: {
            name: appid === "20" ? "Beta" : appid === "99" ? "Steam Only" : "Alpha",
            type: "game",
            short_description: "A test game.",
            header_image: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${appid}/header.jpg`,
            platforms: { windows: true, linux: appid !== "20" },
            genres: [{ description: appid === "20" ? "RPG" : "Action" }],
            release_date: { date: "1 Jan 2020" },
            pc_requirements: { minimum: "<p>Minimum:</p><p>OS: Linux</p>" },
          },
        },
      });
    }
    if (url.pathname === "/saleaction/ajaxgetdeckappcompatibilityreport") {
      const appid = Number(url.searchParams.get("nAppID"));
      return Response.json({ success: 1, results: { appid, resolved_category: appid === 20 ? 2 : 3 } });
    }
    throw new Error(`Unexpected fetch ${url.href}`);
  }) as typeof fetch;
});

afterAll(async () => {
  await Promise.allSettled(background);
  db.close();
  globalThis.fetch = originalFetch;
  if (originalCaches) Object.defineProperty(globalThis, "caches", originalCaches);
  else Reflect.deleteProperty(globalThis, "caches");
});

test("consolidated page endpoints return their combined payloads", async () => {
  const home = await request("/api/home");
  expect(home.status).toBe(200);
  expect(home.headers.get("cache-control")).toContain("s-maxage=300");
  const homeData = await home.json() as {
    popular: { app_id: number }[];
    recent: { app_id: number }[];
    outOfBox: { app_id: number }[];
    stats: { games: number; reports: number };
    mostPlayed: { app_id: number; title: string; tier: string }[];
  };
  expect(homeData.popular.some((game) => game.app_id === 10)).toBe(true);
  expect(homeData.mostPlayed).toContainEqual({ app_id: 10, title: "Alpha", tier: "native" });
  expect(homeData.stats.games).toBeGreaterThan(0);
  expect(homeData.recent.length).toBeGreaterThan(0);
  expect(Array.isArray(homeData.outOfBox)).toBe(true);
  const cachedHome = await request("/api/home");
  expect(cachedHome.status).toBe(200);
  expect(cachedHome.headers.get("cache-control")).toBe("no-store");
  expect(await cachedHome.json()).toEqual(homeData);

  const dashboard = await request("/api/dashboard");
  expect(dashboard.status).toBe(200);
  const dashboardData = await dashboard.json() as {
    totals: { games: number; reports: number };
    coverage: { tiers: Record<string, number> };
    games: { app_id: number }[];
  };
  expect(dashboardData.games.some((game) => game.app_id === 10)).toBe(true);
  expect(dashboardData.totals.games).toBeGreaterThan(0);
  expect(dashboardData.coverage.tiers.native).toBeGreaterThan(0);

  const explore = await request("/api/explore?q=Alpha&pageSize=48&includeTotal=1&includeSteam=1");
  expect(explore.status).toBe(200);
  const exploreData = await explore.json() as {
    items: { app_id: number }[];
    total: number;
    genres: string[];
    steam: { appId: number }[] | null;
  };
  expect(exploreData.genres).toEqual(["Action", "RPG"]);
  expect(exploreData.steam?.map((item) => item.appId)).toEqual([10, 99]);
  expect(exploreData.items.some((game) => game.app_id === 10)).toBe(true);
  expect(exploreData.total).toBeGreaterThan(0);

  const search = await request("/api/search?q=Alpha");
  expect(search.status).toBe(200);
  const searchData = await search.json() as { local: { appId: number }[]; steam: { appId: number }[] };
  expect(searchData.local).toContainEqual(expect.objectContaining({ appId: 10 }));
  expect(searchData.steam.map((item) => item.appId)).toEqual([10, 99]);
});

test("catalog popular and recent sorts use indexed fast paths", async () => {
  for (let index = 1; index <= 30; index++) {
    const appId = 6000 + index;
    db.query("INSERT INTO games (app_id,title,genres) VALUES (?,?,?)").run(appId, `Fast ${String(index).padStart(2, "0")}`, "[]");
    db.query("INSERT INTO game_stats (app_id,total,works,tweaks,issues,blocked,unknown,latest) VALUES (?,?,?,0,0,0,0,?)")
      .run(appId, index, index, 1700000000000 + index);
  }
  db.query("INSERT INTO games (app_id,title,genres) VALUES (7000,'Unreported','[]')").run();

  const popular = await request("/api/catalog?pageSize=24");
  expect(popular.status).toBe(200);
  const popularData = await popular.json() as { items: { app_id: number; reportCount: number }[] };
  expect(popularData.items).toHaveLength(24);
  expect(popularData.items[0]).toMatchObject({ app_id: 6030, reportCount: 30 });
  expect(popularData.items[23]).toMatchObject({ app_id: 6007, reportCount: 7 });

  const recent = await request("/api/catalog?pageSize=24&sort=recent");
  expect(recent.status).toBe(200);
  const recentData = await recent.json() as { items: { app_id: number; latestReport: number }[] };
  expect(recentData.items[0]).toMatchObject({ app_id: 6030, latestReport: 1700000000030 });
  expect(recentData.items[23]).toMatchObject({ app_id: 6007, latestReport: 1700000000007 });

  const explore = await request("/api/explore?pageSize=48&includeTotal=1");
  expect(explore.status).toBe(200);
  const exploreData = await explore.json() as { total: number; genres: string[] };
  expect(exploreData.total).toBe(33);
});

test("game details include Steam metadata, cache it, and support lite reads", async () => {
  fetchCalls = [];
  const full = await request("/api/games/10");
  expect(full.status).toBe(200);
  const data = await full.json() as {
    game: { title: string; deck_status: string; native_linux: number };
    steam: { deckStatus: string; tier: string };
  };
  expect(data.game).toMatchObject({ title: "Alpha", deck_status: "verified", native_linux: 1 });
  expect(data.steam).toMatchObject({ deckStatus: "verified", tier: "native" });
  expect(fetchCalls.filter((path) => path === "/api/appdetails")).toHaveLength(1);

  const withReports = await request("/api/games/10?includeReports=1&age=all");
  expect(withReports.status).toBe(200);
  expect(withReports.headers.get("cache-control")).toBe("public, max-age=0, s-maxage=60");
  const reportData = await withReports.json() as {
    reports: { items: { id: string }[]; counts: { outcome: string; total: number }[] };
  };
  expect(reportData.reports.items).toHaveLength(1);
  expect(reportData.reports.counts).toContainEqual({ outcome: "works", total: 1 });

  cacheStore.delete("http://localhost/__cache/v0/api/games/10");
  fetchCalls = [];
  const cached = await request("/api/games/10");
  expect(cached.status).toBe(200);
  expect(fetchCalls).toEqual([]);
  expect(await cached.json()).toMatchObject({ steam: { deckStatus: "verified", tier: "native" } });

  cacheStore.delete("http://localhost/__cache/v0/api/games/10");
  fetchCalls = [];
  const lite = await request("/api/games/10?lite=1");
  expect(lite.status).toBe(200);
  expect(fetchCalls).toEqual([]);
  expect(await lite.json()).toMatchObject({ game: { title: "Alpha", deck_status: "verified" } });

  const steamOnly = await request("/api/games/99?lite=1");
  expect(steamOnly.status).toBe(200);
  expect(await steamOnly.json()).toMatchObject({ game: { app_id: 99, title: "Steam Only" } });

  db.exec("INSERT INTO reports (id,app_id,source,visibility,tested_at,platform,runner,outcome) VALUES ('30000000-0000-4000-8000-000000000002',10,'protondb','public',1700000000000,'desktop','official','works')");
  db.exec("UPDATE cache_state SET value = value + 1 WHERE key = 'content'");
  const freshReports = await request("/api/games/10?includeReports=1&age=all");
  expect(freshReports.status).toBe(200);
  const freshData = await freshReports.json() as { reports: { items: { id: string }[] } };
  expect(freshData.reports.items).toHaveLength(2);
});
