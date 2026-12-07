import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readdir, readFile } from "node:fs/promises";
import { expireRatings, ratingWindowMs, refreshRating } from "../src/services/rating";
import { catalog, catalogCoverage, game, reportList } from "../src/services/catalog";

test("ratings count the latest published report per author and device, keep imported reports, and expire", async () => {
  const db = new Database(":memory:");
  try {
    const dir = new URL("../../../packages/d1/migrations/", import.meta.url);
    const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
    for (const file of files.filter((name) => !name.startsWith("0007_") && !name.startsWith("0008_") && !name.startsWith("0023_") && !name.startsWith("0023a_") && !name.startsWith("0024_") && !name.startsWith("0025_"))) {
      const sql = await readFile(new URL(file, dir), "utf8");
      db.exec(file.startsWith("0014_") ? sql.split("CREATE TABLE `migration_0014_pending_games`")[0] : sql);
    }
    db.exec("INSERT INTO games (app_id,title,genres,native_linux) VALUES (7,'Example','[]',0)");
    db.exec("INSERT INTO user (id,steam_id,name,email) VALUES ('u','76561198000000000','user','u@example.test')");
    const now = Date.now();
    const insert = db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,created_at,updated_at,platform,runner,outcome) VALUES (?,7,?,?,?,?,?,?,?,'official',?)");
    insert.run("a", "u", "community", "public", now - 3000, now - 3000, now - 3000, "desktop", "blocked");
    insert.run("b", "u", "community", "public", now - 2000, now - 2000, now - 2000, "desktop", "works");
    insert.run("c", "u", "community", "public", now - 1000, now - 1000, now - 1000, "deck", "tweaks");
    insert.run("pending", "u", "community", "pending", now, now, now, "desktop", "blocked");
    insert.run("import", null, "protondb", "public", now - 4000, now - 4000, now - 4000, "desktop", "works");
    insert.run("old", null, "protondb", "public", now - ratingWindowMs - 2000, now, now, "desktop", "blocked");
    db.exec("INSERT INTO game_stats (app_id,total,works,tweaks,issues,blocked,unknown) VALUES (7,5,2,1,0,2,0)");
    db.exec(await readFile(new URL(files.find((name) => name.startsWith("0007_"))!, dir), "utf8"));
    expect(db.query("SELECT total,works,tweaks,blocked FROM rating_stats WHERE app_id=7").get()).toEqual({ total: 3, works: 2, tweaks: 1, blocked: 0 });
    db.exec(await readFile(new URL(files.find((name) => name.startsWith("0008_"))!, dir), "utf8"));
    expect(db.query("SELECT total,works,tweaks,report_count FROM community_rating_stats WHERE app_id=7").get()).toEqual({ total: 2, works: 1, tweaks: 1, report_count: 3 });
    db.exec(await readFile(new URL(files.find((name) => name.startsWith("0023_"))!, dir), "utf8"));
    db.exec(await readFile(new URL(files.find((name) => name.startsWith("0023a_"))!, dir), "utf8"));
    db.exec(await readFile(new URL(files.find((name) => name.startsWith("0024_"))!, dir), "utf8"));
    db.exec(await readFile(new URL(files.find((name) => name.startsWith("0025_"))!, dir), "utf8"));
    const binding = {
      prepare(sql: string) {
        return { bind(...args: unknown[]) {
          return {
            async run() { db.query(sql).run(...args as never[]); return { success: true }; },
            async all() { return { results: db.query(sql).all(...args as never[]) }; },
          };
        } };
      },
      async batch(statements: { run(): Promise<unknown> }[]) { return Promise.all(statements.map((statement) => statement.run())); },
    } as never;
    await refreshRating(binding, 7, now);
    expect(db.query("SELECT total,works,tweaks,blocked FROM rating_stats WHERE app_id=7").get()).toEqual({ total: 3, works: 2, tweaks: 1, blocked: 0 });
    expect(db.query("SELECT score,confidence,confidence_score,trending_tier,trend,recent,devices,sources,contributors FROM rating_stats WHERE app_id=7").get()).toEqual({
      score: 92,
      confidence: "low",
      confidence_score: 48,
      trending_tier: "pending",
      trend: "unknown",
      recent: 3,
      devices: 2,
      sources: 2,
      contributors: 2,
    });
    expect(db.query("SELECT score,confidence,trending_tier,trend,contributors FROM community_rating_stats WHERE app_id=7").get()).toEqual({
      score: 88,
      confidence: "inadequate",
      trending_tier: "pending",
      trend: "unknown",
      contributors: 1,
    });
    expect(db.query("SELECT total,works,tweaks,report_count FROM community_rating_stats WHERE app_id=7").get()).toEqual({ total: 2, works: 1, tweaks: 1, report_count: 3 });
    expect(db.query("SELECT count(*) AS count FROM reports WHERE visibility='public'").get()).toEqual({ count: 5 });
    const readBinding = {
      prepare(sql: string) {
        return { bind(...args: unknown[]) {
          return {
            async raw() { return db.query(sql).values(...args as never[]); },
            async all() { return { results: db.query(sql).all(...args as never[]) }; },
          };
        } };
      },
      async batch(statements: { all(): Promise<unknown> }[]) { return Promise.all(statements.map((statement) => statement.all())); },
    } as never;
    expect((await game(readBinding, 7))?.game.tier).toBe("pending");
    expect((await game(readBinding, 7, true))?.game.tier).toBe("pending");
    db.exec("INSERT INTO games (app_id,title,genres,native_linux) VALUES (8,'Imported only','[]',0)");
    db.exec("INSERT INTO game_stats (app_id,total,works,tweaks,issues,blocked,unknown) VALUES (8,1,1,0,0,0,0)");
    expect((await game(readBinding, 8, true))?.game.tier).toBe("unrated");
    expect((await catalog(readBinding, { communityOnly: "1", tier: "pending" })).items.map((item) => item.app_id)).toContain(7);
    expect((await catalogCoverage(readBinding, true)).tiers.pending).toBe(1);
    expect((await reportList(readBinding, 7, { communityOnly: "1" })).items.every((report) => report.source === "community")).toBe(true);
    expect(await expireRatings(binding, now + ratingWindowMs - 1500)).toBe(1);
    expect(db.query("SELECT total,works,tweaks FROM rating_stats WHERE app_id=7").get()).toEqual({ total: 1, works: 0, tweaks: 1 });
    expect(db.query("SELECT total,report_count FROM community_rating_stats WHERE app_id=7").get()).toEqual({ total: 1, report_count: 3 });
    expect(await expireRatings(binding, now + ratingWindowMs)).toBe(1);
    expect(db.query("SELECT total FROM rating_stats WHERE app_id=7").get()).toEqual({ total: 0 });
    expect(db.query("SELECT tier,report_count FROM catalog_games WHERE app_id=7").get()).toEqual({ tier: "outdated", report_count: 5 });
  } finally {
    db.close();
  }
});

test("a solo author with multiple devices cannot set a tier until three contributors report", async () => {
  const db = new Database(":memory:");
  try {
    const dir = new URL("../../../packages/d1/migrations/", import.meta.url);
    for (const file of (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort())
      db.exec(await readFile(new URL(file, dir), "utf8"));
    const now = Date.now();
    db.exec("INSERT INTO games (app_id,title,genres,native_linux) VALUES (11,'Contributors','[]',0)");
    db.exec("INSERT INTO user (id,steam_id,name,email) VALUES ('u1','76561198000000011','One','u1@example.test'),('u2','76561198000000012','Two','u2@example.test'),('u3','76561198000000013','Three','u3@example.test')");
    const insert = db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,created_at,updated_at,platform,runner,outcome) VALUES (?,11,?,'community','public',?,?,?,?,'official','works')");
    insert.run("solo-desktop", "u1", now - 3000, now - 3000, now - 3000, "desktop");
    insert.run("solo-deck", "u1", now - 2000, now - 2000, now - 2000, "deck");
    insert.run("solo-handheld", "u1", now - 1000, now - 1000, now - 1000, "handheld");

    const binding = {
      prepare(sql: string) {
        return {
          bind(...args: unknown[]) {
            return {
              async run() { db.query(sql).run(...args as never[]); return { success: true }; },
              async all() { return { results: db.query(sql).all(...args as never[]) }; },
            };
          },
        };
      },
      async batch(statements: { run(): Promise<unknown> }[]) { return Promise.all(statements.map((statement) => statement.run())); },
    } as never;

    await refreshRating(binding, 11, now);
    expect(db.query("SELECT total,contributors FROM rating_stats WHERE app_id=11").get()).toEqual({ total: 3, contributors: 1 });
    expect(db.query("SELECT total,contributors FROM community_rating_stats WHERE app_id=11").get()).toEqual({ total: 3, contributors: 1 });
    expect(db.query("SELECT tier,trending_tier FROM catalog_games WHERE app_id=11").get()).toEqual({ tier: "pending", trending_tier: "pending" });

    insert.run("second", "u2", now - 500, now - 500, now - 500, "desktop");
    insert.run("third", "u3", now - 400, now - 400, now - 400, "desktop");
    await refreshRating(binding, 11, now);
    expect(db.query("SELECT total,contributors FROM rating_stats WHERE app_id=11").get()).toEqual({ total: 5, contributors: 3 });
    expect(db.query("SELECT total,contributors FROM community_rating_stats WHERE app_id=11").get()).toEqual({ total: 5, contributors: 3 });
    expect(db.query("SELECT tier,trending_tier FROM catalog_games WHERE app_id=11").get()).toEqual({ tier: "platinum", trending_tier: "platinum" });

    db.query("DELETE FROM reports WHERE app_id=11 AND author_id='u3'").run();
    await refreshRating(binding, 11, now);
    expect(db.query("SELECT total,contributors FROM rating_stats WHERE app_id=11").get()).toEqual({ total: 4, contributors: 2 });
    expect(db.query("SELECT tier,trending_tier FROM catalog_games WHERE app_id=11").get()).toEqual({ tier: "pending", trending_tier: "pending" });
  } finally {
    db.close();
  }
});
