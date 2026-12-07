import { expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { readdir, readFile } from "node:fs/promises";

test("auth table renames preserve existing data and foreign keys", async () => {
  const db = new Database(":memory:");
  try {
    const dir = new URL("../../../packages/d1/migrations/", import.meta.url);
    const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
    const migration = files.find((name) => name.startsWith("0011_"));
    if (!migration) throw new Error("Auth table migration is missing");
    for (const file of files.filter((name) => name < migration)) {
      db.exec(await readFile(new URL(file, dir), "utf8"));
    }
    db.exec("PRAGMA foreign_keys = ON");
    db.exec("INSERT INTO users (id, steam_id, name, email, public_id) VALUES ('u', '123', 'User', 'u@example.test', 'public-u')");
    db.exec("INSERT INTO auth_accounts (id, account_id, provider_id, user_id) VALUES ('a', '123', 'steam', 'u')");
    db.exec("INSERT INTO auth_sessions (id, token, user_id, expires_at) VALUES ('s', 'token', 'u', 2000000000000)");
    db.exec("INSERT INTO auth_verifications (id, identifier, value, expires_at) VALUES ('v', 'state', 'value', 2000000000000)");
    db.exec("INSERT INTO games (app_id, title) VALUES (1, 'Game')");
    db.exec("INSERT INTO devices (id, user_id, name, platform) VALUES ('d', 'u', 'PC', 'desktop')");
    db.exec("INSERT INTO reports (id, app_id, author_id, source, visibility, tested_at, platform, runner, outcome) VALUES ('r', 1, 'u', 'community', 'public', 1, 'desktop', 'official', 'works')");
    db.exec("INSERT INTO report_flags (id, report_id, user_id, reason, detail) VALUES ('f', 'r', 'u', 'other', '')");

    db.exec(await readFile(new URL(migration, dir), "utf8"));

    expect(db.query("SELECT id FROM user").get()).toEqual({ id: "u" });
    expect(db.query("SELECT user_id FROM account").get()).toEqual({ user_id: "u" });
    expect(db.query("SELECT user_id FROM session").get()).toEqual({ user_id: "u" });
    expect(db.query("SELECT value FROM verification").get()).toEqual({ value: "value" });
    expect(db.query("SELECT author_id FROM reports").get()).toEqual({ author_id: "u" });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
    expect(() => db.exec("INSERT INTO account (id, account_id, provider_id, user_id) VALUES ('a2', '123', 'steam', 'u')")).toThrow();

    db.exec("DELETE FROM user WHERE id = 'u'");
    for (const table of ["account", "session", "devices", "reports", "report_flags"]) {
      expect(db.query(`SELECT count(*) AS count FROM ${table}`).get()).toEqual({ count: 0 });
    }
  } finally {
    db.close();
  }
});

test("profile cleanup preserves accounts and flags and publishes legacy pending reports with refreshed ratings", async () => {
  const db = new Database(":memory:");
  try {
    const dir = new URL("../../../packages/d1/migrations/", import.meta.url);
    const files = (await readdir(dir)).filter((name) => name.endsWith(".sql")).sort();
    const migration = files.find((name) => name.startsWith("0014_"));
    if (!migration) throw new Error("Profile cleanup migration is missing");
    for (const file of files.filter((name) => name < migration)) db.exec(await readFile(new URL(file, dir), "utf8"));
    db.exec("PRAGMA foreign_keys = ON");
    db.exec("INSERT INTO user (id,steam_id,name,email,public_id,display_name,avatar,use_steam_name) VALUES ('u','76561198000000000','Steam name','u@example.test','old-id','old-name','old-avatar',1)");
    db.exec("INSERT INTO session (id,token,user_id,expires_at) VALUES ('s','token','u',2000000000000)");
    db.exec("INSERT INTO games (app_id,title) VALUES (1,'Game')");
    const now = Date.now();
    db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,created_at,updated_at,platform,runner,outcome) VALUES (?,1,'u','community',?,?,?,?,?,'official',?)").run("old", "public", now-1000, now-1000, now-1000, "desktop", "blocked");
    db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,created_at,updated_at,platform,runner,outcome) VALUES (?,1,'u','community',?,?,?,?,?,'official',?)").run("pending", "pending", now, now, now, "desktop", "works");
    db.exec("INSERT INTO report_flags (id,report_id,user_id,reason,detail) VALUES ('flag','pending','u','spam','')");
    db.exec(await readFile(new URL(migration, dir), "utf8"));
    expect(db.query("SELECT name,steam_id FROM user").get()).toEqual({ name: "Steam name", steam_id: "76561198000000000" });
    expect(db.query("SELECT user_id FROM session").get()).toEqual({ user_id: "u" });
    expect(db.query("SELECT report_id FROM report_flags").get()).toEqual({ report_id: "pending" });
    expect(db.query("SELECT visibility FROM reports WHERE id='pending'").get()).toEqual({ visibility: "public" });
    expect(db.query("SELECT total,works,blocked FROM game_stats WHERE app_id=1").get()).toEqual({ total: 2, works: 1, blocked: 1 });
    expect(db.query("SELECT total,works,blocked FROM rating_stats WHERE app_id=1").get()).toEqual({ total: 1, works: 1, blocked: 0 });
    expect(db.query("SELECT total,works,report_count FROM community_rating_stats WHERE app_id=1").get()).toEqual({ total: 1, works: 1, report_count: 2 });
    const reportMigration = files.find((name) => name.startsWith("0015_"));
    if (!reportMigration) throw new Error("Report cleanup migration is missing");
    db.exec("BEGIN");
    db.exec(await readFile(new URL(reportMigration, dir), "utf8"));
    db.exec("COMMIT");
    expect(db.query("SELECT report_id FROM report_flags").get()).toEqual({ report_id: "pending" });
    expect(db.query("SELECT count(*) AS n FROM reports").get()).toEqual({ n: 2 });
    const sourceMigration = files.find((name) => name.startsWith("0016_"));
    if (!sourceMigration) throw new Error("Source key cleanup migration is missing");
    db.exec("BEGIN");
    db.exec(await readFile(new URL(sourceMigration, dir), "utf8"));
    db.exec("COMMIT");
    expect(db.query("SELECT report_id FROM report_flags").get()).toEqual({ report_id: "pending" });
    expect(db.query("SELECT count(*) AS n FROM reports").get()).toEqual({ n: 2 });
    const shortMigration = files.find((name) => name.startsWith("0017_"));
    if (!shortMigration) throw new Error("Report short ID migration is missing");
    db.exec("BEGIN");
    db.exec(await readFile(new URL(shortMigration, dir), "utf8"));
    db.exec("COMMIT");
    const ids = db.query("SELECT id, short_id FROM reports ORDER BY id").all() as { id: string; short_id: string }[];
    expect(ids.every((report) => /^[A-Za-z0-9_-]{10}$/.test(report.short_id))).toBe(true);
    expect(new Set(ids.map((report) => report.short_id)).size).toBe(2);
    expect(() => db.query("INSERT INTO reports (id,short_id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES ('duplicate',?,1,'u','community','public',?,'deck','official','works')").run(ids[0].short_id, now)).toThrow();
    expect(() => db.query("UPDATE reports SET short_id='abcdefghij' WHERE id='old'").run()).toThrow();
    db.query("INSERT INTO reports (id,app_id,author_id,source,visibility,tested_at,platform,runner,outcome) VALUES ('new',1,'u','community','public',?,'deck','official','works')").run(now);
    expect((db.query("SELECT short_id FROM reports WHERE id='new'").get() as { short_id: string }).short_id).toMatch(/^[A-Za-z0-9_-]{10}$/);
    expect(db.query("SELECT report_id FROM report_flags").get()).toEqual({ report_id: "pending" });
    expect(db.query("PRAGMA foreign_key_check").all()).toEqual([]);
  } finally { db.close(); }
});
