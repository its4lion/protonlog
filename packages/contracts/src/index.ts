import { z } from "zod";
import {
  compatibilityTiers,
  deckStatuses,
  outcomes,
  periods,
  platforms,
  reportAppraisals,
  reportChecks,
  reportOutOfBoxResults,
  reportVerdicts,
  reportViews,
  runners,
  steamAppId,
} from "@protonlog/catalog";

export const pageSize = 24;
export const explorePageSize = 48;
export const reportPageSize = 18;

export type Query = Record<string, string | string[] | undefined>;
export function readParam(value: Query[string]) {
  return Array.isArray(value) ? value[0] : value;
}

// A single value remains compatible with existing links; multiple values use a JSON array.
export function readFilterValues(value: Query[string]): string[] {
  const raw = readParam(value);
  if (!raw || raw === "all") return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed))
      return [
        ...new Set(
          parsed.filter(
            (item): item is string => typeof item === "string" && item.length > 0 && item.length <= 60,
          ),
        ),
      ].slice(0, 80);
  } catch {
    /* A single unencoded value. */
  }
  return raw.length <= 60 ? [raw] : [];
}
export function writeFilterValues(values: string[]): string {
  return values.length > 1 ? JSON.stringify(values) : (values[0] ?? "");
}

const bounded = (limit: number) => z.string().trim().max(limit);
const optional = (limit: number) => bounded(limit).default("");
const page = z.coerce.number().int().min(1).max(10_000).catch(1).default(1);
const all = z.literal("all");
const keys = <T extends Record<string, string>>(choices: T) =>
  Object.keys(choices) as [keyof T & string, ...(keyof T & string)[]];
const selected = <T extends Record<string, string>>(choices: T) =>
  z.enum(keys(choices)).or(all).catch("all").default("all");

const reportFilters = z.object({
  q: optional(100).catch(""),
  device: selected(platforms),
  runner: selected(runners),
  outcome: selected(outcomes),
  origin: z.enum(["all", "protondb", "community"]).catch("all").default("all"),
  age: z.enum(keys(periods)).catch("all").default("all"),
  gpu: optional(80).catch(""),
  cpu: optional(80).catch(""),
  distro: optional(80).catch(""),
  version: optional(80).catch(""),
  issue: selected(reportChecks),
  sort: z.enum(["newest", "oldest"]).catch("newest").default("newest"),
  page,
});

const catalogFilters = z.object({
  q: optional(100).catch(""),
  deck: selected(deckStatuses),
  native: z.enum(["all", "native", "proton"]).catch("all").default("all"),
  antiCheat: z.enum(["all", "present", "absent"]).catch("all").default("all"),
  sort: z
    .enum(["popular", "recent", "release", "title", "match", "recommended", "mostBlocked", "rating", "playtime"])
    .catch("popular")
    .default("popular"),
  minRecommended: z.enum(["0", "1", "2", "3"]).catch("0").default("0"),
  tier: selected(compatibilityTiers),
  genre: optional(60).catch(""),
  compatibility: z.enum(["all", "playable", "issues", "unreported"]).catch("all").default("all"),
  page,
});

const scalarQuery = (query: Query) =>
  Object.fromEntries(Object.entries(query).map(([key, value]) => [key, readParam(value)]));

export const parseReportFilters = (query: Query) => reportFilters.parse(scalarQuery(query));
export const parseCatalogFilters = (query: Query) => catalogFilters.parse(scalarQuery(query));
export type ReportFilters = ReturnType<typeof parseReportFilters>;
export type CatalogFilters = ReturnType<typeof parseCatalogFilters>;

export const appIdField = z.string().transform((value, ctx) => {
  const id = steamAppId(value);
  if (!id) {
    ctx.addIssue({ code: "custom", message: "Choose a valid Steam game." });
    return z.NEVER;
  }
  return id;
});

export const deviceInput = z.object({
  name: bounded(60).min(1, "Enter a device name."),
  platform: z.enum(keys(platforms)).exclude(["unknown"]),
  distro: optional(80),
  kernel: optional(100),
  gpuDriver: optional(120),
  gpu: optional(120),
  cpu: optional(120),
  ram: optional(40),
});

const observation = z.object({
  status: z.enum(["ok", "issue"]).optional(),
  attempted: z.boolean().optional(),
  played: z.boolean().optional(),
  appraisal: z.enum(keys(reportAppraisals)).optional(),
  note: bounded(600).optional(),
  problems: z.array(bounded(80)).max(12).optional(),
});
const reportDetails = z.object({
  launcher: bounded(80).optional(),
  customizationMethods: z.array(bounded(80)).max(10).optional(),
  controlLayout: bounded(80).optional(),
  controlChanges: bounded(600).optional(),
  controlCustomizations: z.array(bounded(80)).max(10).optional(),
  headline: bounded(120).optional(),
  kernel: bounded(100).optional(),
  gpuDriver: bounded(120).optional(),
  tweaks: bounded(1200).optional(),
  playtimeHours: z.coerce.number().min(0).max(100_000).optional(),
  batteryChanged: z.boolean().optional(),
  batteryTuningNotes: bounded(600).optional(),
  verdict: z.enum(keys(reportVerdicts)).optional(),
  outOfBox: z.enum(keys(reportOutOfBoxResults)).optional(),
  checks: z.partialRecord(z.enum(keys(reportChecks)), observation).optional(),
});

export const reportInput = z.object({
  appId: appIdField,
  deviceId: z.union([z.uuid(), z.literal("")]).default(""),
  platform: z.enum(keys(platforms)).exclude(["unknown"]),
  runner: z.enum(keys(runners)).exclude(["unknown"]),
  outcome: z.enum(keys(outcomes)).exclude(["unknown"]),
  protonVersion: optional(80),
  gameVersion: optional(60),
  testedOn: z.iso
    .date()
    .refine(
      (day) => day >= "2018-08-01" && new Date(day + "T00:00:00Z").getTime() <= Date.now(),
      "Choose a valid test date.",
    ),
  distro: optional(80),
  gpu: optional(120),
  cpu: optional(120),
  ram: optional(40),
  details: reportDetails.optional(),
  notes: bounded(3000).min(10, "Describe what happened in at least 10 characters."),
  launchOptions: optional(500),
  fps: z.union([z.literal("").transform(() => null), z.coerce.number().int().min(1).max(1000)]).default(null),
});

export const flagInput = z.object({
  id: z.uuid(),
  reason: z.enum(["spam", "harassment", "privacy", "wrong-game", "other"]),
  detail: optional(400),
});

export type NewDevice = z.output<typeof deviceInput>;
export type NewReport = z.output<typeof reportInput>;

export const isRecordId = (value: unknown): value is string => z.uuid().safeParse(value).success;
