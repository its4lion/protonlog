export const reportChecks = {
  install: "Installation",
  launch: "Launch",
  gameplay: "Getting into gameplay",
  performance: "Performance",
  stability: "Stability",
  graphics: "Graphics",
  windowing: "Windowing and fullscreen",
  audio: "Audio",
  controls: "Controls",
  readability: "Text readability",
  secondaryLauncher: "Secondary launcher",
  saves: "Game saves",
  significantBugs: "Other significant bugs",
  online: "Online multiplayer",
  local: "Local multiplayer",
  antiCheat: "Anti-cheat",
  battery: "Battery and power",
} as const;

export const reportProblems = {
  performance: {
    slightSlowdown: "Slight slowdown",
    significantSlowdown: "Significant slowdown",
    stuttering: "Stuttering",
  },
  graphics: {
    missingTextures: "Missing textures",
    minorArtifacts: "Minor artifacts",
    heavyArtifacts: "Major artifacts",
    other: "Other",
  },
  windowing: {
    activatingFullscreen: "Cannot enter fullscreen",
    fullNotFull: "Fullscreen does not fill the display",
    switching: "Trouble switching window modes",
    other: "Other",
  },
  audio: {
    missing: "Missing audio",
    crackling: "Crackling",
    outOfSync: "Out of sync",
    borked: "Broken audio",
    lowQuality: "Poor audio quality",
    other: "Other",
  },
  controls: {
    lag: "Input lag",
    controllerNotDetected: "Controller not detected",
    controllerMapping: "Controller mapping",
    bounding: "Cursor confinement",
    controllerNotResponsive: "Controller unresponsive",
    drifting: "Input drift",
    inaccuracy: "Inaccurate input",
    other: "Other",
  },
  stability: {
    occasionally: "Occasional crashes",
    frequentCrashes: "Frequent crashes",
    freezes: "Freezes",
    notListed: "Other",
    other: "Other",
  },
  saves: {
    errorLoading: "Cannot load",
    errorSaving: "Cannot save",
    other: "Other",
  },
  antiCheat: {
    easyAntiCheat: "Easy Anti-Cheat",
    battleEye: "BattlEye",
    other: "Other",
  },
} as const satisfies Partial<Record<ReportCheck, Record<string, string>>>;

export const reportMethods = {
  configChange: "Changed configuration files",
  winetricks: "Winetricks",
  protontricks: "Protontricks",
  protonfixes: "Protonfixes",
  lutris: "Lutris install script",
  customProton: "Custom Proton build",
  mediaFoundation: "Media Foundation",
  customPrefix: "Custom prefix",
  native2Proton: "Native to Proton",
  other: "Other",
  notListed: "Other",
} as const;

export const reportMethodOptions = [
  "configChange",
  "winetricks",
  "protontricks",
  "protonfixes",
  "lutris",
  "customProton",
  "mediaFoundation",
  "customPrefix",
  "native2Proton",
  "other",
] as const satisfies readonly (keyof typeof reportMethods)[];

export const reportControlLayouts = {
  official: "Official layout",
  community: "Community layout",
  custom: "Custom layout",
  keyboardAndMouse: "Keyboard and mouse",
  gamepadWithMouseTrackpad: "Gamepad with trackpad",
  gamepad: "Gamepad",
  gamepadWithGyro: "Gamepad with gyro",
  gamepadWithJoystick: "Gamepad with joystick",
  mouseOnly: "Mouse only",
  touchscreenMouseEmulation: "Touchscreen mouse emulation",
} as const;

export const reportControlCustomizationOptions = {
  enableGripButtons: "Grip buttons",
  gyro: "Gyro",
  rightTrackpad: "Right trackpad",
  other: "Other",
} as const;

export const reportProblemOptions = {
  performance: ["slightSlowdown", "significantSlowdown", "stuttering"],
  graphics: ["missingTextures", "minorArtifacts", "heavyArtifacts", "other"],
  windowing: ["activatingFullscreen", "fullNotFull", "switching", "other"],
  audio: ["missing", "crackling", "outOfSync", "borked", "lowQuality", "other"],
  controls: [
    "lag",
    "controllerNotDetected",
    "controllerMapping",
    "controllerNotResponsive",
    "drifting",
    "inaccuracy",
    "bounding",
    "other",
  ],
  stability: ["occasionally", "frequentCrashes", "freezes", "other"],
  saves: ["errorLoading", "errorSaving", "other"],
} as const satisfies Partial<Record<ReportCheck, readonly string[]>>;

export type ReportCheck = keyof typeof reportChecks;
export const reportAppraisals = {
  excellent: "Excellent",
  good: "Good",
  acceptable: "Acceptable",
  weak: "Weak",
  awful: "Awful",
} as const;

export const reportVerdicts = { playable: "Playable", unplayable: "Unplayable" } as const;
export const reportOutOfBoxResults = { works: "Playable", issues: "Unplayable", "not-tested": "Not tested" } as const;

export function reportOutcomeFromVerdict(
  verdict: keyof typeof reportVerdicts | undefined,
  outOfBox: keyof typeof reportOutOfBoxResults | undefined,
  usedTweaks: boolean,
) {
  if (!verdict) return undefined;
  if (verdict === "unplayable") return "issues";
  if (outOfBox === "works") return "works";
  return usedTweaks || outOfBox === "issues" ? "tweaks" : "works";
}

export type ReportObservation = {
  status?: "ok" | "issue";
  attempted?: boolean;
  played?: boolean;
  appraisal?: keyof typeof reportAppraisals;
  note?: string;
  problems?: string[];
};

const problemAliases: Record<string, string> = {
  occasionalCrashes: "occasionally",
  cannotSave: "errorSaving",
  cannotLoad: "errorLoading",
  majorArtifacts: "heavyArtifacts",
  inputLag: "lag",
  missingAudio: "missing",
};

export function normalizeProblem(check: string, problem: string): string {
  const options = reportProblems[check as keyof typeof reportProblems];
  if (!options || Object.hasOwn(options, problem)) return problem;
  if (Object.hasOwn(problemAliases, problem)) return problemAliases[problem];
  const matches = Object.entries(options).filter(([, label]) => label === problem);
  return matches.find(([code]) => code === "other")?.[0] ?? matches[0]?.[0] ?? problem;
}

export function normalizeMethod(method: string): string {
  if (Object.hasOwn(reportMethods, method)) return method;
  const matches = Object.entries(reportMethods).filter(([, label]) => label === method);
  return matches.find(([code]) => code === "other")?.[0] ?? matches[0]?.[0] ?? method;
}

const controlLayoutAliases: Record<string, string> = {
  Official: "official",
  Community: "community",
  Custom: "custom",
};

export function normalizeControlLayout(layout: string): string {
  if (Object.hasOwn(reportControlLayouts, layout)) return layout;
  if (Object.hasOwn(controlLayoutAliases, layout)) return controlLayoutAliases[layout];
  return Object.entries(reportControlLayouts).find(([, label]) => label === layout)?.[0] ?? layout;
}
export type ReportDetails = {
  launcher?: string;
  customizationMethods?: string[];
  controlLayout?: string;
  controlChanges?: string;
  controlCustomizations?: string[];
  headline?: string;
  kernel?: string;
  gpuDriver?: string;
  tweaks?: string;
  playtimeHours?: number;
  steamPlaytime?: { totalMinutes?: number; linuxMinutes?: number };
  batteryChanged?: boolean;
  batteryTuningNotes?: string;
  verdict?: keyof typeof reportVerdicts;
  outOfBox?: keyof typeof reportOutOfBoxResults;
  checks?: Partial<Record<ReportCheck, ReportObservation>>;
};
