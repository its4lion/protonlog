import { test, expect } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  normalizeControlLayout,
  normalizeMethod,
  normalizeProblem,
} from "../../packages/catalog/src/report-details";
import { convertReport, isChromebook, maxPreviewRecordBytes, reportTitleLimit } from "../protondb/shared";
import { batchStatements, sanitizedRecords } from "../protondb/import";

const hash = "a".repeat(64);
const input = {
  timestamp: 1700000000,
  app: { title: "Test game", steam: { appId: "123" } },
  responses: {
    variant: "experimental",
    verdict: "yes",
    installs: "yes",
    opens: "yes",
    startsPlay: "yes",
    audioFaults: "no",
    notes: { verdict: "Works" },
  },
  systemInfo: { cpu: "AMD Custom APU 0405", os: "SteamOS", ram: "16 GB" },
};
test("converts records and generates deterministic distinct identities", () => {
  const a = convertReport(input, hash, 0),
    b = convertReport(input, hash, 1);
  expect(a).toMatchObject({
    appId: 123,
    platform: "deck",
    runner: "experimental",
    outcome: "works",
    notes: "Works",
    testedAt: 1700000000000,
  });
  expect(JSON.parse(a.details).checks.audio.status).toBe("ok");
  expect(a.id).toBe(convertReport(input, hash, 0).id);
  expect(a.id).not.toBe(b.id);
  expect(a.shortId).toHaveLength(10);
});
test("detects device types and Proton runners", () => {
  const report = (responses: Record<string, unknown>, systemInfo: Record<string, unknown>) =>
    convertReport(
      {
        ...input,
        responses: { ...input.responses, ...responses },
        systemInfo: { ...input.systemInfo, ...systemInfo },
      },
      hash,
      0,
    );
  expect(isChromebook({ systemInfo: { os: "ChromeOS - Borealis (Arch Linux)" } })).toBe(true);
  expect(isChromebook({ systemInfo: { os: "Arch Linux" } })).toBe(false);
  expect(() => report({}, { cpu: "Intel Core i5", os: "ChromeOS - Borealis (Arch Linux)" })).toThrow();
  expect(report({}, { cpu: "AMD Ryzen Z1 Extreme", os: "Legion Go - Bazzite SteamOS Gnome" }).platform).toBe(
    "handheld",
  );
  expect(report({}, { cpu: "AMD Custom APU 0932", os: "Bazzite" }).platform).toBe("deck");
  expect(report({}, { cpu: "AMD Ryzen Z1 Extreme", os: "SteamOS Holo" }).platform).toBe("unknown");
  expect(report({}, { cpu: "AMD Ryzen 5 5600X", os: "Arch Linux" }).platform).toBe("desktop");
  expect(report({}, { cpu: "", os: "" }).platform).toBe("unknown");
  for (const [responses, runner] of [
    [{ customProtonVersion: "GE-Proton10-10" }, "ge"],
    [{ customProtonVersion: "GE-Proton10-34, Experimental" }, "experimental"],
    [{ protonVersion: "proton-cachyos" }, "custom"],
    [{ variant: "native", customProtonVersion: "GE-Proton10-12" }, "native"],
    [{ variant: "notListed" }, "custom"],
  ] as const)
    expect(report(responses, {}).runner).toBe(runner);
});

test("keeps report notes, checks and tweaks consistent with imported data", () => {
  const converted = convertReport(
    {
      ...input,
      responses: {
        ...input.responses,
        concludingNotes: "Summary",
        customProtonVersion: "GE-Proton10-34, Experimental",
        readability: "yes",
        batteryPerformance: "yes",
        secondaryLauncher: "yes",
        performanceFaults: "yes",
        stabilityFaults: "yes",
        windowingFaults: "yes",
        significantBugs: "yes",
        launcher: "lutris",
        controlLayout: "gamepad",
        didChangeControlLayout: "yes",
        customizationsUsed: {
          protontricks: true,
          configChange: true,
          customProton: true,
          mediaFoundation: true,
          winetricks: false,
        },
        onlineMultiplayerAttempted: "yes",
        onlineMultiplayerPlayed: "yes",
        onlineMultiplayerAppraisal: "weak",
        localMultiplayerAttempted: "yes",
        localMultiplayerPlayed: "yes",
        localMultiplayerAppraisal: "excellent",
        triedOob: "yes",
        verdictOob: "yes",
        isImpactedByAntiCheat: "yes",
        followUp: {
          audioFaults: { crackling: true },
          performanceFaults: "significantSlowdown",
          stabilityFaults: "occasionally",
          windowingFaults: { switching: true, other: false },
          controlLayoutCustomization: { enableGripButtons: true, gyro: true, rightTrackpad: false },
          isImpactedByAntiCheat: { easyAntiCheat: true },
        },
        notes: {
          verdict: "Same as summary",
          audioFaults: "a".repeat(650),
          performanceFaults: "Stutters",
          readability: "Tiny text",
          launcher: "Heroic Games Launcher",
          secondaryLauncher: "Could not navigate the launcher",
          significantBugs: "A cutscene prevents progress",
          batteryPerformance: "Set a 40 FPS limit",
          controlLayoutCustomization: "Swapped AB/XY",
          customizationsUsed: "Use a custom Proton build",
          onlineMultiplayerAppraisal: "Noticeable matchmaking delays",
          localMultiplayerAppraisal: "Both controllers worked",
        },
      },
      systemInfo: { ...input.systemInfo, kernel: "k".repeat(120), gpuDriver: "d".repeat(130) },
    },
    hash,
    0,
  );
  expect(converted.notes).toBe("Summary\n\nSame as summary");
  const details = JSON.parse(converted.details);
  expect(details).toMatchObject({
    tweaks: "Use a custom Proton build",
    kernel: "k".repeat(100),
    gpuDriver: "d".repeat(120),
    launcher: "Heroic Games Launcher",
    controlLayout: "gamepad",
    controlChanges: "Swapped AB/XY",
    controlCustomizations: ["enableGripButtons", "gyro"],
    batteryChanged: true,
    batteryTuningNotes: "Set a 40 FPS limit",
    outOfBox: "works",
    checks: {
      audio: { status: "ok", note: "a".repeat(600), problems: ["crackling"] },
      performance: { status: "issue", note: "Stutters", problems: ["significantSlowdown"] },
      stability: { status: "issue", problems: ["occasionally"] },
      readability: { status: "issue", note: "Tiny text" },
      windowing: { status: "issue", problems: ["switching"] },
      significantBugs: { status: "issue", note: "A cutscene prevents progress" },
      secondaryLauncher: { status: "issue", note: "Could not navigate the launcher" },
      online: {
        status: "issue",
        played: true,
        appraisal: "weak",
        note: "Noticeable matchmaking delays",
      },
      local: {
        status: "ok",
        played: true,
        appraisal: "excellent",
        note: "Both controllers worked",
      },
      antiCheat: { status: "issue", problems: ["easyAntiCheat"] },
    },
  });
  expect(details.customizationMethods).toEqual([
    "protontricks",
    "configChange",
    "customProton",
    "mediaFoundation",
  ]);
  expect(details.checks.battery).toBeUndefined();

  const duplicate = convertReport(
    { ...input, responses: { ...input.responses, concludingNotes: "Same", notes: { verdict: "Same" } } },
    hash,
    1,
  );
  expect(duplicate.notes).toBe("Same");
  const protonOnly = convertReport(
    { ...input, responses: { ...input.responses, notes: { protonVersion: "9.0-4" } } },
    hash,
    2,
  );
  expect(JSON.parse(protonOnly.details).tweaks).toBeUndefined();
});

test("keeps failed multiplayer and stock outcomes without importing empty observations", () => {
  const converted = convertReport(
    {
      ...input,
      responses: {
        ...input.responses,
        triedOob: "no",
        verdictOob: "no",
        batteryPerformance: "no",
        windowingFaults: "no",
        onlineMultiplayerAttempted: "yes",
        onlineMultiplayerPlayed: "no",
        localMultiplayerAttempted: "no",
        localMultiplayerPlayed: "no",
      },
    },
    hash,
    0,
  );
  const details = JSON.parse(converted.details);
  expect(details.outOfBox).toBe("not-tested");
  expect(details.batteryChanged).toBeUndefined();
  expect(details.checks.windowing).toBeUndefined();
  expect(details.checks.significantBugs).toBeUndefined();
  expect(details.checks.online).toEqual({ played: false, status: "issue" });
  expect(details.checks.local).toBeUndefined();
});

test("normalizes old problem labels to Proton codes", () => {
  expect(normalizeProblem("stability", "Occasional crashes")).toBe("occasionally");
  expect(normalizeProblem("stability", "occasionalCrashes")).toBe("occasionally");
  expect(normalizeProblem("audio", "Crackling")).toBe("crackling");
  expect(normalizeProblem("saves", "Cannot load")).toBe("errorLoading");
  expect(normalizeProblem("audio", "Other")).toBe("other");
  expect(normalizeProblem("audio", "borked")).toBe("borked");
  expect(normalizeMethod("Protontricks")).toBe("protontricks");
  expect(normalizeMethod("Custom Proton build")).toBe("customProton");
  expect(normalizeMethod("Other")).toBe("other");
  expect(normalizeMethod("notListed")).toBe("notListed");
  expect(normalizeControlLayout("Gamepad")).toBe("gamepad");
  expect(normalizeControlLayout("Official")).toBe("official");
});

test("clips imported fields to the report input limits", () => {
  const converted = convertReport(
    {
      ...input,
      app: { ...input.app, title: "t".repeat(reportTitleLimit + 100) },
      responses: {
        ...input.responses,
        protonVersion: "p".repeat(90),
        gameVersion: "g".repeat(70),
        launchOptions: "l".repeat(600),
        concludingNotes: "n".repeat(3100),
        notes: { customizationsUsed: "t".repeat(1300) },
      },
      systemInfo: {
        ...input.systemInfo,
        os: "o".repeat(90),
        gpu: "g".repeat(130),
        cpu: "c".repeat(130),
        ram: "r".repeat(50),
      },
    },
    hash,
    0,
  );
  expect(converted.protonVersion).toHaveLength(80);
  expect(converted.title).toHaveLength(reportTitleLimit);
  expect(converted.gameVersion).toHaveLength(60);
  expect(converted.launchOptions).toHaveLength(500);
  expect(converted.notes).toHaveLength(3000);
  expect(converted.distro).toHaveLength(80);
  expect(converted.gpu).toHaveLength(120);
  expect(converted.cpu).toHaveLength(120);
  expect(converted.ram).toHaveLength(40);
  expect(JSON.parse(converted.details).tweaks).toHaveLength(1200);
});

test("import batches update counts and ratings and are safe to retry", () => {
  const db = new Database(":memory:");
  db.exec(`CREATE TABLE games (app_id INTEGER PRIMARY KEY,title TEXT NOT NULL);
 CREATE TABLE reports (id TEXT PRIMARY KEY,short_id TEXT UNIQUE,app_id INTEGER,source TEXT,author_id TEXT,visibility TEXT,tested_at INTEGER,updated_at INTEGER DEFAULT 1,platform TEXT,runner TEXT,outcome TEXT,proton_version TEXT,game_version TEXT,distro TEXT,cpu TEXT,gpu TEXT,ram TEXT,notes TEXT,launch_options TEXT,details TEXT);
 CREATE TABLE game_stats (app_id INTEGER PRIMARY KEY,total INTEGER,works INTEGER,tweaks INTEGER,issues INTEGER,blocked INTEGER,unknown INTEGER,latest INTEGER);
 CREATE TABLE rating_stats (app_id INTEGER PRIMARY KEY,total INTEGER,works INTEGER,tweaks INTEGER,issues INTEGER,blocked INTEGER,unknown INTEGER,contributors INTEGER,next_expiry INTEGER);
 CREATE TABLE import_runs (version TEXT PRIMARY KEY,status TEXT,added INTEGER,skipped INTEGER DEFAULT 0);
 INSERT INTO import_runs (version,status,added) VALUES ('v','running:1',0);`);
  const rows = [convertReport(input, hash, 0), convertReport(input, hash, 1)];
  const batch = batchStatements(rows, "v", 2, 1700000000000);
  const run = () =>
    db.transaction(() => {
      for (const item of batch) db.query(item.sql).run(...item.params);
    })();
  run();
  run();
  expect(db.query("SELECT count(*) AS n FROM reports").get()).toEqual({ n: 2 });
  expect(db.query("SELECT total,works FROM game_stats WHERE app_id=123").get()).toEqual({ total: 2, works: 2 });
  expect(db.query("SELECT total,works,contributors FROM rating_stats WHERE app_id=123").get()).toEqual({ total: 2, works: 2, contributors: 2 });
  expect(db.query("SELECT added FROM import_runs WHERE version='v'").get()).toEqual({ added: 2 });
  db.close();
});

test("reads only sanitized preview records and rejects malformed or oversized lines", async () => {
  const dir = await mkdtemp(join(tmpdir(), "protonlog-import-"));
  try {
    const path = join(dir, "protondb-preview.jsonl");
    const converted = convertReport(input, hash, 0);
    await writeFile(path, `${JSON.stringify(converted)}\n`);
    const values = [];
    for await (const value of sanitizedRecords(path)) values.push(value);
    expect(values).toEqual([converted]);

    await writeFile(path, `${JSON.stringify({ id: "bad" })}\n`);
    expect(async () => {
      for await (const _ of sanitizedRecords(path)) {
      }
    }).toThrow();

    await writeFile(path, `${"x".repeat(maxPreviewRecordBytes + 1)}\n`);
    expect(async () => {
      for await (const _ of sanitizedRecords(path)) {
      }
    }).toThrow();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
