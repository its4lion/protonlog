import type { ReportObservation } from "@protonlog/catalog";

export type SavedDraft = { appId: string; step: number; title?: string; imageUrl?: string };

export const reportDraftVersion = 4;
const supportedVersions = [reportDraftVersion, 1] as const;
const draftRootPrefix = "protonlog:report-draft:";
const draftPrefix = (steamId: string, version: number) => `${draftRootPrefix}v${version}:${steamId}:`;
export const reportDraftKey = (steamId: string, appId: string | number) =>
  draftPrefix(steamId, reportDraftVersion) + appId;

function parseEntry(storage: Storage, key: string, version: number) {
  try {
    const saved = JSON.parse(storage.getItem(key) ?? "null");
    if (
      saved?.version === version &&
      saved.draft &&
      typeof saved.draft === "object" &&
      !Array.isArray(saved.draft)
    )
      return saved as { draft: Record<string, unknown>; title?: unknown; imageUrl?: unknown };
  } catch {}
}

function parseDraft(storage: Storage, key: string, version: number) {
  return parseEntry(storage, key, version)?.draft;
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
      const saved = parseEntry(storage, key, version);
      if (!saved || (drafts.get(appId)?.version ?? 0) > version) continue;
      const savedStep = typeof saved.draft.step === "number" || typeof saved.draft.step === "string" ? Number(saved.draft.step) : 0;
      const step = Math.max(0, Math.min(stepCount - 1, savedStep || 0));
      const title = typeof saved.title === "string" && saved.title.trim() ? saved.title.slice(0, 250) : undefined;
      const imageUrl = typeof saved.imageUrl === "string" && saved.imageUrl ? saved.imageUrl : undefined;
      drafts.set(appId, {
        appId,
        step: Math.floor(step),
        version,
        ...(title ? { title } : {}),
        ...(imageUrl ? { imageUrl } : {}),
      });
    }
  } catch {
    return [];
  }
  return Array.from(drafts.values(), ({ appId, step, title, imageUrl }) => ({
    appId,
    step,
    ...(title ? { title } : {}),
    ...(imageUrl ? { imageUrl } : {}),
  }));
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
