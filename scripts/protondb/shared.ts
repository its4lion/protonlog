import { createHash } from "node:crypto";
import { z } from "zod";
import { type ReportDetails, reportControlCustomizationOptions } from "../../packages/catalog/src/report-details";

/** Accept a ProtonDB export name or a link to that file in the official repository. */
export function archiveName(input: string): string {
  let name = input.trim();
  if (name.startsWith("https://")) {
    const url = new URL(name);
    if (url.username || url.password || url.port || url.search || url.hash) throw new Error("Invalid export link");
    const prefixes: Record<string, string> = {
      "raw.githubusercontent.com": "/bdefore/protondb-data/master/reports/",
      "github.com": "/bdefore/protondb-data/blob/master/reports/",
    };
    const prefix = prefixes[url.hostname];
    if (!prefix || !url.pathname.startsWith(prefix))
      throw new Error("Use a link to the official ProtonDB export repository");
    name = url.pathname.slice(prefix.length);
  }
  if (!/^reports_[a-z]{3}\d{1,2}_\d{4}\.tar\.gz$/.test(name)) throw new Error("Invalid ProtonDB export filename");
  return name;
}

const source = z.object({
  timestamp: z.number().int().positive().safe(),
  app: z.object({ title: z.string().min(1), steam: z.object({ appId: z.union([z.string(), z.number()]) }) }),
  responses: z.record(z.string(), z.unknown()).default({}),
  systemInfo: z.record(z.string(), z.unknown()).default({}),
});
const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value.trim() : null);
const clipped = (value: unknown, length: number): string | null => text(value)?.slice(0, length) ?? null;
export const reportTitleLimit = 300;
const appraisals = {
  excellent: "ok",
  good: "ok",
  acceptable: "ok",
  weak: "issue",
  awful: "issue",
} as const;
const launcherLabels: Record<string, string> = { lutris: "Lutris", bottles: "Bottles", gamehub: "GameHub" };
const sparseChecks = new Set(["windowing", "significantBugs", "secondaryLauncher"]);

function yesNo(value: unknown): boolean | undefined {
  if (value === "yes") return true;
  if (value === "no") return false;
}

function problemsFor(followUp: Record<string, unknown>, key: string): string[] {
  const value = followUp[key];
  if (value && typeof value === "object" && !Array.isArray(value))
    return [
      ...new Set(
        Object.entries(value)
          .filter(([, enabled]) => enabled === true)
          .map(([name]) => name.slice(0, 80)),
      ),
    ].slice(0, 12);
  if (typeof value === "string" && value) return [value.slice(0, 80)];
  return [];
}

export function isChromebook(input: unknown): boolean {
  if (!input || typeof input !== "object") return false;
  const system = (input as { systemInfo?: unknown }).systemInfo;
  if (!system || typeof system !== "object") return false;
  const os = (system as { os?: unknown }).os;
  return typeof os === "string" && /chrome\s*os/i.test(os);
}

function platformOf(system: Record<string, unknown>) {
  const os = text(system.os) ?? "";
  const cpu = text(system.cpu) ?? "";
  if (/chrome\s*os/i.test(os)) return "chromebook";
  if (/legion go/i.test(os)) return "handheld";
  if (
    /AMD Custom APU|Semi-custom AMD Zen/i.test(cpu) ||
    /^AMD Ryzen Z2 A$/i.test(cpu) ||
    (/^Linux$/i.test(cpu) && /AMD Custom GPU 0405/i.test(os))
  )
    return "deck";
  if (/^SteamOS/i.test(os)) return "unknown";
  return os ? "desktop" : "unknown";
}

function runnerOf(responses: Record<string, unknown>) {
  const variant = String(responses.variant ?? "");
  if (variant === "native") return "native";
  const version = text(responses.customProtonVersion) ?? text(responses.protonVersion) ?? "";
  if (/experimental/i.test(version)) return "experimental";
  if (/(^|[^a-z])ge[- ]?proton|proton[- ]?ge/i.test(version)) return "ge";
  if (/cachy/i.test(version)) return "custom";
  return (
    (
      {
        official: "official",
        experimental: "experimental",
        ge: "ge",
        native: "native",
        older: "official",
        notListed: "custom",
      } as Record<string, string>
    )[variant] ?? "unknown"
  );
}

export function convertReport(input: unknown, archiveHash: string, index: number) {
  const record = source.parse(input);
  const appId = Number(record.app.steam.appId);
  if (
    !/^\d+$/.test(String(record.app.steam.appId)) ||
    !Number.isSafeInteger(appId) ||
    appId < 1 ||
    appId > 2147483647
  )
    throw new Error("Invalid Steam app ID");
  if (!/^[a-f0-9]{64}$/.test(archiveHash) || !Number.isSafeInteger(index) || index < 0)
    throw new Error("Invalid import identity");
  const digest = createHash("sha256").update(`protondb-v1:${archiveHash}:${index}`).digest();
  const r = record.responses,
    system = record.systemInfo;
  const platform = platformOf(system);
  if (platform === "chromebook") throw new Error("Chromebook reports are skipped");
  const runner = runnerOf(r);
  const cpu = clipped(system.cpu, 120);
  const outcome =
    r.installs === "no" || r.opens === "no"
      ? "blocked"
      : r.verdict === "yes"
        ? r.verdictOob === "no" || r.tinkerOverride === "yes" || text(r.launchOptions)
          ? "tweaks"
          : "works"
        : r.verdict === "no"
          ? "issues"
          : "unknown";
  const notes =
    r.notes && typeof r.notes === "object" && !Array.isArray(r.notes) ? (r.notes as Record<string, unknown>) : {};
  const followUp =
    r.followUp && typeof r.followUp === "object" && !Array.isArray(r.followUp)
      ? (r.followUp as Record<string, unknown>)
      : {};
  const checks: NonNullable<ReportDetails["checks"]> = {};
  for (const [key, question, reverse] of [
    ["install", "installs", false],
    ["launch", "opens", false],
    ["gameplay", "startsPlay", false],
    ["audio", "audioFaults", true],
    ["graphics", "graphicalFaults", true],
    ["windowing", "windowingFaults", true],
    ["controls", "inputFaults", true],
    ["performance", "performanceFaults", true],
    ["stability", "stabilityFaults", true],
    ["saves", "saveGameFaults", true],
    ["significantBugs", "significantBugs", true],
    ...(platform === "deck"
      ? ([
          ["readability", "readability", true],
          ["secondaryLauncher", "secondaryLauncher", true],
        ] as const)
      : []),
  ] as const) {
    const answer = yesNo(r[question]);
    const note = clipped(notes[question], 600);
    const problems = problemsFor(followUp, question);
    if (answer === false && sparseChecks.has(key) && !note && !problems.length) continue;
    if (answer !== undefined || note || problems.length) {
      checks[key] = {
        ...(answer !== undefined ? { status: answer === reverse ? "issue" : "ok" } : {}),
        ...(note ? { note } : {}),
        ...(problems.length ? { problems } : {}),
      };
    }
  }
  const batteryTuningNotes = platform === "deck" ? clipped(notes.batteryPerformance, 600) : null;
  const batteryChanged =
    platform === "deck" && (r.batteryPerformance === "yes" || batteryTuningNotes)
      ? yesNo(r.batteryPerformance)
      : undefined;
  for (const [key, attemptedKey, playedKey, appraisalKey] of [
    ["online", "onlineMultiplayerAttempted", "onlineMultiplayerPlayed", "onlineMultiplayerAppraisal"],
    ["local", "localMultiplayerAttempted", "localMultiplayerPlayed", "localMultiplayerAppraisal"],
  ] as const) {
    const attempted = yesNo(r[attemptedKey]);
    const played = attempted === false ? undefined : yesNo(r[playedKey]);
    const rawAppraisal = text(r[appraisalKey]);
    const appraisal =
      attempted !== false && played !== false && rawAppraisal && Object.hasOwn(appraisals, rawAppraisal)
        ? (rawAppraisal as keyof typeof appraisals)
        : undefined;
    const note = clipped(notes[appraisalKey], 600) ?? clipped(notes[playedKey], 600);
    const status = played === false ? "issue" : appraisal ? appraisals[appraisal] : played ? "ok" : undefined;
    if (attempted === true || played !== undefined || appraisal || note) {
      checks[key] = {
        ...(attempted !== undefined && played === undefined ? { attempted } : {}),
        ...(played !== undefined ? { played } : {}),
        ...(appraisal ? { appraisal } : {}),
        ...(note ? { note } : {}),
        ...(status ? { status } : {}),
      };
    }
  }
  const antiCheat = r.isImpactedByAntiCheat;
  const antiCheatTypes =
    followUp.isImpactedByAntiCheat && typeof followUp.isImpactedByAntiCheat === "object"
      ? (followUp.isImpactedByAntiCheat as Record<string, unknown>)
      : {};
  const antiCheatNote = clipped(notes.isImpactedByAntiCheat, 600);
  const antiCheatProblems = (["easyAntiCheat", "battleEye", "other"] as const).filter(
    (key) => antiCheatTypes[key] === true,
  );
  if (antiCheat === "yes" || antiCheat === "no" || antiCheatNote || antiCheatProblems.length)
    checks.antiCheat = {
      ...(antiCheat === "yes"
        ? { status: "issue" as const }
        : antiCheat === "no"
          ? { status: "ok" as const }
          : {}),
      ...(antiCheatNote ? { note: antiCheatNote } : {}),
      ...(antiCheatProblems.length ? { problems: antiCheatProblems } : {}),
    };
  const tweaks = clipped(notes.customizationsUsed, 1200);
  const launcher =
    clipped(notes.launcher, 80) ??
    (() => {
      const value = text(r.launcher);
      return value && value !== "steam" && value !== "notListed"
        ? (launcherLabels[value] ?? value).slice(0, 80)
        : null;
    })();
  const customizationFlags =
    r.customizationsUsed && typeof r.customizationsUsed === "object" && !Array.isArray(r.customizationsUsed)
      ? (r.customizationsUsed as Record<string, unknown>)
      : {};
  const customizationMethods = [
    ...new Set(
      Object.entries(customizationFlags)
        .filter(([, enabled]) => enabled === true)
        .map(([name]) => name.slice(0, 80)),
    ),
  ].slice(0, 10);
  const controlLayout = (() => {
    const value = text(r.controlLayout);
    if (value && value !== "notListed") return value.slice(0, 80);
    return r.didChangeControlLayout === "yes" || text(notes.controlLayout) ? "custom" : null;
  })();
  const controlChanges =
    clipped(notes.controlLayoutCustomization, 600) ??
    clipped(notes.controlLayout, 600) ??
    (r.didChangeControlLayout === "yes" ? "Customized layout" : null);
  const controlCustomizations =
    platform === "deck"
      ? problemsFor(followUp, "controlLayoutCustomization").filter((option) =>
          Object.hasOwn(reportControlCustomizationOptions, option),
        )
      : [];
  // The aggregate outcome already preserves the reported verdict except when a startup check blocked play.
  const verdict = outcome === "blocked" && r.verdict === "yes" ? "playable" : undefined;
  const outOfBox =
    r.triedOob === "no"
      ? "not-tested"
      : r.verdictOob === "yes"
        ? "works"
        : r.verdictOob === "no"
          ? "issues"
          : undefined;
  const kernel = clipped(system.kernel, 100);
  const gpuDriver = clipped(system.gpuDriver, 120);
  const reportNotes =
    [...new Set([text(r.concludingNotes), text(notes.verdict)].filter((note): note is string => Boolean(note)))]
      .join("\n\n")
      .slice(0, 3000) || null;
  return {
    id: digest.toString("hex"),
    shortId: digest.toString("base64url").slice(0, 10),
    appId,
    title: record.app.title.slice(0, reportTitleLimit),
    testedAt: record.timestamp * 1000,
    platform,
    runner,
    outcome,
    protonVersion: clipped(r.customProtonVersion, 80) ?? clipped(r.protonVersion, 80),
    gameVersion: clipped(r.gameVersion, 60),
    distro: clipped(system.os, 80),
    cpu,
    gpu: clipped(system.gpu, 120),
    ram: clipped(system.ram, 40),
    notes: reportNotes,
    launchOptions: clipped(r.launchOptions, 500),
    details: JSON.stringify({
      ...(Object.keys(checks).length ? { checks } : {}),
      ...(kernel ? { kernel } : {}),
      ...(gpuDriver ? { gpuDriver } : {}),
      ...(tweaks ? { tweaks } : {}),
      ...(launcher ? { launcher } : {}),
      ...(customizationMethods.length ? { customizationMethods } : {}),
      ...(controlLayout ? { controlLayout } : {}),
      ...(controlChanges ? { controlChanges } : {}),
      ...(controlCustomizations.length ? { controlCustomizations } : {}),
      ...(batteryChanged !== undefined ? { batteryChanged } : {}),
      ...(batteryTuningNotes ? { batteryTuningNotes } : {}),
      ...(verdict ? { verdict } : {}),
      ...(outOfBox ? { outOfBox } : {}),
    }),
  };
}
export type ConvertedReport = ReturnType<typeof convertReport>;

/** Shared preview/import artifact contract and size limits. */
export const previewRecordsFile = "protondb-preview.jsonl";
export const maxPreviewRecordBytes = 256 * 1024;
/** Compressed archive size cap; the largest official export is well below this. */
export const maxArchiveBytes = 512 * 1024 * 1024;

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);
const nullableText = (max: number) => z.string().max(max).nullable();

export const previewRecordSchema = z.object({
  id: sha256,
  shortId: z.string().regex(/^[A-Za-z0-9_-]{10}$/),
  appId: z.number().int().min(1).max(2147483647),
  title: z.string().min(1).max(reportTitleLimit),
  testedAt: z.number().int().positive().safe(),
  platform: z.enum(["desktop", "deck", "handheld", "unknown"]),
  runner: z.string().max(40),
  outcome: z.enum(["works", "tweaks", "issues", "blocked", "unknown"]),
  protonVersion: nullableText(80),
  gameVersion: nullableText(60),
  distro: nullableText(80),
  cpu: nullableText(120),
  gpu: nullableText(120),
  ram: nullableText(40),
  notes: nullableText(3000),
  launchOptions: nullableText(500),
  details: z
    .string()
    .max(64 * 1024)
    .refine((value) => {
      try {
        JSON.parse(value);
        return true;
      } catch {
        return false;
      }
    }, "Invalid details JSON"),
});

export const previewManifestSchema = z.object({
  accountId: z.string().regex(/^[a-f\d]{32}$/i),
  databaseId: z.string().regex(/^[a-f\d-]{36}$/i),
  archive: z.string().regex(/^reports_[a-z]{3}\d{1,2}_\d{4}\.tar\.gz$/),
  sha256,
  cutoff: z.number().int().nonnegative(),
  cutoffCount: z.number().int().nonnegative(),
  sanitized: z.object({
    file: z.literal(previewRecordsFile),
    sha256,
    reports: z.number().int().nonnegative(),
  }),
  stats: z.object({
    newer: z.number().int().nonnegative(),
    at_cutoff: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative().default(0),
    invalid: z.number().int().nonnegative(),
  }),
});
