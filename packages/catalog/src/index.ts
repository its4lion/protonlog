export const platforms = {
  deck: "Steam Deck",
  desktop: "PC",
  handheld: "Other handheld",
  unknown: "Unspecified device",
} as const;

export const runners = {
  official: "Valve Proton",
  experimental: "Proton Experimental",
  ge: "GE-Proton",
  native: "Native Linux",
  custom: "Other compatibility tool",
  unknown: "Unspecified version",
} as const;

export const outcomes = {
  works: "Recommended",
  tweaks: "Recommended with tinkering",
  issues: "Runs with issues",
  blocked: "Borked",
  unknown: "Unknown",
} as const;

export const deckStatuses = {
  verified: "Verified",
  playable: "Playable",
  unsupported: "Unsupported",
  unknown: "Unknown",
} as const;

export const periods = {
  "7": "Past 7 days",
  "30": "Past 30 days",
  "90": "Past 90 days",
  "365": "Past year",
  all: "All time",
} as const;

export type Platform = keyof typeof platforms;
export type Runner = keyof typeof runners;
export type Outcome = keyof typeof outcomes;
export type DeckStatus = keyof typeof deckStatuses;
export type OutcomeCounts = Record<Outcome, number>;

export const emptyCounts: OutcomeCounts = { works: 0, tweaks: 0, issues: 0, blocked: 0, unknown: 0 };

export function summarize(counts: OutcomeCounts) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const rated = total - counts.unknown;
  const playable = counts.works + counts.tweaks;
  if (rated === 0)
    return { tone: "neutral", label: total ? outcomes.unknown : "No reports", total, rated, playable } as const;
  const majority = (Object.keys(counts) as Outcome[]).find(
    (outcome) => outcome !== "unknown" && counts[outcome] > rated / 2,
  );
  return {
    tone: majority ?? (playable > rated / 2 ? "tweaks" : "neutral"),
    label: majority ? outcomes[majority] : playable > rated / 2 ? "Mostly playable" : "Mixed results",
    total,
    rated,
    playable,
  };
}

export function steamAppId(value: unknown): number | undefined {
  if (typeof value !== "string" && typeof value !== "number") return;
  if (typeof value === "string" && !/^\d{1,10}$/.test(value)) return;
  const id = Number(value);
  if (Number.isInteger(id) && id > 0 && id <= 2_147_483_647) return id;
}

export function steamStoreUrl(appId: number) {
  return "https://store.steampowered.com/app/" + appId + "/";
}

export const formatDate = (value: Date | string) =>
  new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));

export * from "./report-details";

export const compatibilityTiers = {
  native: "Native Linux",
  platinum: "Platinum",
  gold: "Gold",
  silver: "Silver",
  bronze: "Bronze",
  borked: "Borked",
  pending: "Pending",
  outdated: "Needs recent reports",
  unrated: "Unrated",
} as const;
export type CompatibilityTier = keyof typeof compatibilityTiers;
export const minimumRatedReports = 3;
export const minimumContributors = 3;
export const strongMajority = 75;

export const confidenceLevels = {
  inadequate: "Insufficient",
  low: "Low",
  moderate: "Moderate",
  good: "Good",
  strong: "Strong",
} as const;
export type ConfidenceLevel = keyof typeof confidenceLevels;

export const trendDirections = {
  up: "Improving",
  down: "Declining",
  stable: "Stable",
  unknown: "Not enough recent data",
} as const;
export type TrendDirection = keyof typeof trendDirections;

export const tierTones: Record<CompatibilityTier, string> = {
  native: "native",
  platinum: "platinum",
  gold: "gold",
  silver: "silver",
  bronze: "bronze",
  borked: "blocked",
  pending: "neutral",
  outdated: "neutral",
  unrated: "neutral",
};

export const reportViews = {
  all: "All devices",
  desktop: platforms.desktop,
  deck: "Steam Deck",
  handheld: "Other handhelds",
} as const;
