import type { ReportObservation } from "@protonlog/catalog";

export type SavedDraft = { appId: string; step: number };

export const reportDraftVersion = 4;
const supportedVersions = [reportDraftVersion, 1] as const;
const draftRootPrefix = "protonlog:report-draft:";
const draftPrefix = (steamId: string, version: number) => `${draftRootPrefix}v${version}:${steamId}:`;
export const reportDraftKey = (steamId: string, appId: string | number) =>
  draftPrefix(steamId, reportDraftVersion) + appId;

function parseDraft(storage: Storage, key: string, version: number) {
  try {
    const saved = JSON.parse(storage.getItem(key) ?? "null");
    if (
      saved?.version === version &&
      saved.draft &&
      typeof saved.draft === "object" &&
      !Array.isArray(saved.draft)
    )
      return saved.draft as Record<string, unknown>;
  } catch {}
}

export function readReportDraft(storage: Storage, steamId: string, appId: string | number) {
  for (const version of supportedVersions) {
    const draft = parseDraft(storage, draftPrefix(steamId, version) + appId, version);
    if (draft) return draft;
  }
}

export function clearReportDraft(storage: Storage, steamId: string, appId: string | number) {
  for (const version of supportedVersions) storage.removeItem(draftPrefix(steamId, version) + appId);
}

export function clearAllReportDrafts(storage: Storage) {
  try {
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (key?.startsWith(draftRootPrefix)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Storage can be unavailable or blocked; signing out should still proceed.
  }
}

export function clearBrowserReportDrafts() {
  try {
    if (typeof localStorage !== "undefined") clearAllReportDrafts(localStorage);
  } catch {
    // Accessing storage itself can throw in hardened browser modes.
  }
}

export function readSavedDrafts(storage: Storage, steamId: string, stepCount: number): SavedDraft[] {
  const drafts = new Map<string, SavedDraft & { version: number }>();
  try {
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key) continue;
      const version = supportedVersions.find((item) => key.startsWith(draftPrefix(steamId, item)));
      if (version === undefined) continue;
      const prefix = draftPrefix(steamId, version);
      const appId = key.slice(prefix.length);
      if (!/^\d{1,10}$/.test(appId)) continue;
      const saved = parseDraft(storage, key, version);
      if (!saved || (drafts.get(appId)?.version ?? 0) > version) continue;
      const savedStep = typeof saved.step === "number" || typeof saved.step === "string" ? Number(saved.step) : 0;
      const step = Math.max(0, Math.min(stepCount - 1, savedStep || 0));
      drafts.set(appId, { appId, step: Math.floor(step), version });
    }
  } catch {
    return [];
  }
  return Array.from(drafts.values(), ({ appId, step }) => ({ appId, step }));
}

export type MultiplayerAnswer = Pick<ReportObservation, "attempted" | "played" | "appraisal">;

export function multiplayerObservation(
  answer: MultiplayerAnswer | undefined,
  previousStatus: "" | ReportObservation["status"],
  notes: string | undefined,
): ReportObservation | undefined {
  const note = notes?.trim();
  if (!answer) {
    return previousStatus
      ? { status: previousStatus, ...(previousStatus === "issue" && note ? { note } : {}) }
      : undefined;
  }
  if (answer.attempted === false) return { attempted: false };
  if (!answer.attempted || answer.played === undefined) return undefined;
  const appraisal = answer.played ? answer.appraisal : undefined;
  return {
    attempted: true,
    played: answer.played,
    status: !answer.played || appraisal === "weak" || appraisal === "awful" ? "issue" : "ok",
    ...(appraisal ? { appraisal } : {}),
    ...(note ? { note } : {}),
  };
}
