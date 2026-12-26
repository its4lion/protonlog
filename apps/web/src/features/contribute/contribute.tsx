import {
  outcomes,
  platforms,
  reportAppraisals,
  reportChecks,
  reportControlCustomizationOptions,
  reportControlLayouts,
  reportMethodOptions,
  reportMethods,
  reportOutOfBoxResults,
  reportOutcomeFromVerdict,
  reportProblemOptions,
  reportProblems,
  reportVerdicts,
  runners,
  type ReportCheck,
  type ReportDetails,
  type ReportObservation,
} from "@protonlog/catalog";
import { Alert } from "@protonlog/ui/components/alert";
import { Button } from "@protonlog/ui/components/button";
import { Checkbox } from "@protonlog/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@protonlog/ui/components/dialog";
import { Input } from "@protonlog/ui/components/input";
import { FieldLegend, FieldSet } from "@protonlog/ui/components/field";
import {
  Questionnaire as ShadcnQuestionnaire,
  QuestionnaireChoice,
  QuestionnaireChoices,
  QuestionnaireItem,
  QuestionnaireTitle,
} from "@protonlog/ui/components/questionnaire";
import { Textarea } from "@protonlog/ui/components/textarea";
import { toast } from "@protonlog/ui/components/toast";
import {
  Stepper,
  StepperContent,
  StepperIndicator,
  StepperItem,
  StepperNav,
  StepperPanel,
  StepperSeparator,
  StepperTitle,
  StepperTrigger,
} from "@protonlog/ui/components/reui/stepper";
import { ArrowRight, CheckIcon, FileText, Search } from "lucide-react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useEffect, useId, useState } from "react";
import { PageShell } from "../../components/page-shell";
import { GameArtwork } from "../../components/game-artwork";
import {
  api,
  type Game,
  type Report,
  Loading,
  mutate,
  NavLink,
  RequestError,
  signIn,
  useResource,
  useSearchParams,
} from "../../lib/api";
import { AddDeviceDialog } from "../account/account";
import { ReportCard } from "../game/game";
import { SearchBox, Select } from "../catalog/catalog";
import { parseJsonObject } from "../../lib/utils";
import { usePageMeta } from "../../lib/seo";
import { useSession, type SessionState } from "../../lib/session";
import {
  clearReportDraft,
  multiplayerObservation,
  readReportDraft,
  readSavedDrafts,
  reportDraftKey,
  reportDraftVersion,
  type MultiplayerAnswer,
  type SavedDraft,
} from "./drafts";

type Device = {
  id: string;
  name: string;
  platform: string;
  distro?: string;
  cpu?: string;
  gpu?: string;
  ram?: string;
  kernel?: string;
  gpuDriver?: string;
};
type Profile = {
  user: { steam_id: string; display_name: string | null; avatar: string | null; reports_muted: number | null };
  devices: Device[];
};
type Answer = "" | "ok" | "issue";
const multiplayerModes = ["online", "local"] as const;
type MultiplayerMode = (typeof multiplayerModes)[number];
type Draft = {
  step: number;
  deviceId: string;
  launcher: string;
  otherLauncher: string;
  runner: string;
  protonVersion: string;
  gameVersion: string;
  testedOn: string;
  launchOptions: string;
  methods: string[];
  tweaks: string;
  controlLayout: string;
  controlChanges: string;
  controlCustomizations: string[];
  batteryChanged?: boolean;
  batteryTuningNotes: string;
  checks: Partial<Record<ReportCheck, Answer>>;
  notesByCheck: Partial<Record<ReportCheck, string>>;
  problems: Partial<Record<ReportCheck, string[]>>;
  multiplayer: Partial<Record<MultiplayerMode, MultiplayerAnswer>>;
  verdict?: ReportDetails["verdict"];
  outOfBox?: ReportDetails["outOfBox"];
  headline: string;
  notes: string;
};
const steps = ["Device", "Setup", "Startup", "Experience", "Multiplayer", "Verdict", "Preview"];
const technical: ReportCheck[] = [
  "performance",
  "graphics",
  "windowing",
  "audio",
  "controls",
  "stability",
  "saves",
  "significantBugs",
];
const startup: ReportCheck[] = ["install", "launch", "gameplay"];
const deckChecks: ReportCheck[] = ["secondaryLauncher", "readability", "battery"];
const yesNo: [string, string][] = [
  ["yes", "Yes"],
  ["no", "No"],
];
const optionalYesNo: [string, string][] = [...yesNo, ["", "Not recorded"]];
const answerValue = (answer: boolean | undefined) => (answer === undefined ? "" : answer ? "yes" : "no");
const outcomeColors = {
  works: "text-emerald-700 dark:text-[#9de5c4]",
  tweaks: "text-amber-700 dark:text-[#f3cd93]",
  issues: "text-orange-700 dark:text-[#f7aa96]",
  blocked: "text-rose-700 dark:text-[#ffacc3]",
  unknown: "text-muted-foreground",
} as const;

const newDraft = (): Draft => ({
  step: 0,
  deviceId: "",
  launcher: "Steam",
  otherLauncher: "",
  runner: "official",
  protonVersion: "",
  gameVersion: "",
  testedOn: new Date().toISOString().slice(0, 10),
  launchOptions: "",
  methods: [],
  tweaks: "",
  controlLayout: "",
  controlChanges: "",
  controlCustomizations: [],
  batteryTuningNotes: "",
  checks: {},
  notesByCheck: {},
  problems: {},
  multiplayer: {},
  headline: "",
  notes: "",
});

function draftFromReport(report: Report): Draft {
  const details = parseJsonObject<ReportDetails>(report.details) ?? {};
  const draft = newDraft();
  const launcher = details.launcher;
  if (launcher && launcher !== "Steam" && launcher !== "Bottles") {
    draft.launcher = "Other";
    draft.otherLauncher = launcher;
  } else if (launcher) {
    draft.launcher = launcher;
  }
  draft.runner =
    report.runner !== "unknown" && Object.hasOwn(runners, report.runner) ? report.runner : "official";
  draft.protonVersion = report.proton_version ?? "";
  draft.gameVersion = report.game_version ?? "";
  const tested = new Date(report.tested_at);
  if (Number.isFinite(tested.getTime())) draft.testedOn = tested.toISOString().slice(0, 10);
  draft.launchOptions = report.launch_options ?? "";
  draft.methods = details.customizationMethods ?? [];
  draft.tweaks = details.tweaks ?? "";
  draft.controlLayout = details.controlLayout ?? "";
  draft.controlChanges = details.controlChanges ?? "";
  draft.controlCustomizations = details.controlCustomizations ?? [];
  draft.batteryChanged = details.batteryChanged;
  draft.batteryTuningNotes = details.batteryTuningNotes ?? "";
  draft.verdict = details.verdict;
  draft.outOfBox = details.outOfBox;
  draft.headline = details.headline ?? "";
  draft.notes = report.notes ?? "";
  for (const [key, check] of Object.entries(details.checks ?? {}) as [
    ReportCheck,
    ReportObservation | undefined,
  ][]) {
    if (!check || !Object.hasOwn(reportChecks, key)) continue;
    if (
      (key === "online" || key === "local") &&
      (check.attempted !== undefined || check.played !== undefined || check.appraisal)
    ) {
      draft.multiplayer[key] = {
        ...(check.attempted !== undefined ? { attempted: check.attempted } : {}),
        ...(check.played !== undefined ? { played: check.played } : {}),
        ...(check.appraisal ? { appraisal: check.appraisal } : {}),
      };
    } else if (check.status) {
      draft.checks[key] = check.status;
    }
    if (check.note) draft.notesByCheck[key] = check.note;
    if (check.problems?.length) draft.problems[key] = check.problems;
  }
  return draft;
}

function Choices({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: [string, string][];
}) {
  return (
    <ShadcnQuestionnaire defaultItem="answer" onSubmit={(event) => event.preventDefault()}>
      <QuestionnaireItem name="answer">
        <QuestionnaireTitle>{label}</QuestionnaireTitle>
        <QuestionnaireChoices>
          {options.map(([key, text]) => (
            <QuestionnaireChoice key={key} value={key} checked={value === key} onChange={() => onChange(key)}>
              {text}
            </QuestionnaireChoice>
          ))}
        </QuestionnaireChoices>
      </QuestionnaireItem>
    </ShadcnQuestionnaire>
  );
}

function CheckboxChoices({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [string, string][];
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const groupId = useId();
  return (
    <FieldSet className="gap-2">
      <FieldLegend>{label}</FieldLegend>
      {options.map(([code, text], index) => (
        <label htmlFor={`${groupId}-${index}`} className="flex items-center gap-2 text-sm" key={code}>
          <Checkbox
            id={`${groupId}-${index}`}
            checked={value.includes(code)}
            onCheckedChange={(checked) =>
              onChange(checked ? [...value, code] : value.filter((item) => item !== code))
            }
          />
          {text}
        </label>
      ))}
    </FieldSet>
  );
}

function TextField({
  label,
  value,
  onChange,
  maxLength,
  multiline = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  multiline?: boolean;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="grid gap-2 text-sm font-medium">
      {label}
      {multiline ? (
        <Textarea
          id={id}
          value={value}
          maxLength={maxLength}
          onChange={(event) => onChange(event.target.value)}
          rows={3}
        />
      ) : (
        <Input id={id} value={value} maxLength={maxLength} onChange={(event) => onChange(event.target.value)} />
      )}
    </label>
  );
}
export function ContributePage({ editId }: { editId?: string }) {
  const query = useSearchParams();
  const session = useSession();
  const currentPath = useRouterState({ select: (state) => state.location.pathname + state.location.searchStr });
  const editing = Boolean(editId);
  usePageMeta(
    editing
      ? {
          title: "Edit report",
          description: "Update your Steam compatibility report on ProtonLog.",
          noindex: true,
        }
      : {
          title: "Submit a report",
          description: "Share how a Steam game runs on Linux or Steam Deck with the ProtonLog community.",
        },
  );
  const saved = useResource<Report>(editId ? `/api/reports/${encodeURIComponent(editId)}/mine` : null);
  const appId = editing ? (saved.data ? String(saved.data.app_id) : "") : (query.get("appId") ?? "");
  const validId = /^\d+$/.test(appId);
  const game = useResource<{ game: Game }>(validId ? `/api/games/${appId}?lite=1` : null);
  const profile: Profile | undefined = session.data
    ? {
        user: {
          steam_id: session.data.steam_id,
          display_name: session.data.display_name,
          avatar: session.data.avatar,
          reports_muted: session.data.reports_muted ?? 0,
        },
        devices: session.data.devices ?? [],
      }
    : undefined;
  const title = editing ? "Edit report" : "Submit a report";
  if (profile?.user.reports_muted)
    return (
      <PageShell width="narrow">
        <h1 className="text-xl font-semibold">{title}</h1>
        <Alert className="mt-4">Your account cannot submit or edit reports.</Alert>
      </PageShell>
    );
  if (!editing && !validId)
    return (
      <ContributeStart key={session.data?.steam_id ?? "guest"} session={session} />
    );
  const signedOut =
    session.data === null || (saved.error instanceof RequestError && saved.error.status === 401);
  if (signedOut)
    return (
      <PageShell width="narrow">
        <h1 className="text-xl font-semibold">{title}</h1>
        <a className="mt-4 inline-flex underline" href={signIn(currentPath)}>
          Sign in with Steam
        </a>
      </PageShell>
    );
  const editReport = editing ? saved.data : undefined;
  if (editing && saved.error)
    return (
      <PageShell width="narrow">
        <h1 className="text-xl font-semibold">{title}</h1>
        <Alert variant="destructive" className="mt-4">
          {saved.error.message}
        </Alert>
        <Button
          className="mt-4"
          nativeButton={false}
          variant="outline"
          render={<NavLink href="/profile#reports" />}
        >
          Back to settings
        </Button>
      </PageShell>
    );
  if (editReport?.visibility && editReport.visibility !== "public")
    return (
      <PageShell width="narrow">
        <h1 className="text-xl font-semibold">{title}</h1>
        <Alert className="mt-4">This report is under moderation review and cannot be edited.</Alert>
        <Button
          className="mt-4"
          nativeButton={false}
          variant="outline"
          render={<NavLink href="/profile#reports" />}
        >
          Back to settings
        </Button>
      </PageShell>
    );
  if (!profile || !game.data || (editing && !editReport))
    return (
      <PageShell width="narrow">
        <Loading error={session.error ?? saved.error ?? game.error} />
      </PageShell>
    );
  return (
    <Questionnaire
      key={editReport ? `edit:${editReport.id}` : `${profile.user.steam_id}:${appId}`}
      game={game.data.game}
      profile={profile}
      editReport={editReport}
    />
  );
}

function DraftRow({ draft }: { draft: SavedDraft }) {
  const game = useResource<{ game: Game }>(draft.title ? null : `/api/games/${draft.appId}?lite=1`);
  const title = draft.title ?? game.data?.game.title ?? `Steam app ${draft.appId}`;
  const imageUrl = draft.imageUrl ?? (draft.title ? undefined : game.data?.game.image_url);
  return (
    <li>
      <NavLink
        href={`/contribute?appId=${draft.appId}`}
        className="group flex min-w-0 items-center gap-4 px-4 py-3 hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring md:px-6"
      >
        <div
          className="relative aspect-[460/215] w-24 shrink-0 overflow-hidden bg-muted @sm:w-32"
          aria-hidden="true"
        >
          <GameArtwork game={{ app_id: Number(draft.appId), image_url: imageUrl }} />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold group-hover:underline">{title}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Step {draft.step + 1} of {steps.length} · {steps[draft.step]}
          </p>
        </div>
        <span className="hidden text-xs text-muted-foreground @sm:inline">Continue</span>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </NavLink>
    </li>
  );
}

function ContributeStart({ session }: { session: SessionState }) {
  const navigate = useNavigate();
  const profile = session.data;
  const error = session.error;
  const [drafts] = useState(() => {
    if (!profile) return [];
    try {
      return readSavedDrafts(localStorage, profile.steam_id, steps.length);
    } catch {
      return [];
    }
  });
  const signedOut = profile === null;
  return (
    <PageShell className="py-0 sm:py-0">
      <div className="-mx-4 -mt-4 md:-mx-6 md:-mt-6">
        <h1 className="sr-only">Submit a report</h1>
        <section aria-labelledby="start-report-title" className="border-b border-border">
          <div className="px-4 pb-4 pt-5 md:px-6">
            <div className="flex items-center gap-2">
              <Search className="size-4 text-muted-foreground" aria-hidden="true" />
              <h2 id="start-report-title" className="text-base font-semibold">
                Choose a game
              </h2>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">Search for a game to start a new report.</p>
          </div>
          <div className="border-t border-border">
            <SearchBox
              appearance="edge"
              onSearch={(q) => void navigate({ to: "/explore", search: q ? { q } : {} })}
              onSelectGame={(id) => void navigate({ to: "/contribute", search: { appId: String(id) } })}
            />
          </div>
        </section>
        <section aria-labelledby="saved-drafts-title" className="border-b border-border">
          <div className="flex items-center gap-2 border-b border-border px-4 py-4 md:px-6">
            <FileText className="size-4 text-muted-foreground" aria-hidden="true" />
            <h2 id="saved-drafts-title" className="text-base font-semibold">
              Saved drafts
            </h2>
          </div>
          {profile ? (
            drafts.length ? (
              <>
                <ul className="divide-y divide-border">
                  {drafts.map((draft) => (
                    <DraftRow key={draft.appId} draft={draft} />
                  ))}
                </ul>
                <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground md:px-6">
                  Drafts are saved on this browser.
                </p>
              </>
            ) : (
              <p className="px-4 py-5 text-sm text-muted-foreground md:px-6">
                Your unfinished reports saved on this browser will appear here.
              </p>
            )
          ) : signedOut ? (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-5 md:px-6">
              <p className="text-sm text-muted-foreground">Sign in to see your saved drafts on this browser.</p>
              <Button nativeButton={false} variant="outline" render={<a href={signIn("/contribute")} />}>
                Sign in with Steam
              </Button>
            </div>
          ) : error ? (
            <div className="px-4 py-4 md:px-6">
              <Alert variant="destructive">{error.message}</Alert>
            </div>
          ) : (
            <p role="status" className="px-4 py-5 text-sm text-muted-foreground md:px-6">
              Loading drafts…
            </p>
          )}
        </section>
      </div>
    </PageShell>
  );
}
function ResetDraftDialog({
  open,
  onOpenChange,
  onReset,
  restore = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onReset: () => void;
  restore?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{restore ? "Reset changes?" : "Start over?"}</DialogTitle>
          <DialogDescription>
            {restore
              ? "This restores the published report's values and discards your unsaved edits."
              : "Starting over deletes this draft and clears the information you entered."}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" onClick={onReset}>
            {restore ? "Reset changes" : "Delete draft and start over"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Questionnaire({
  game,
  profile,
  editReport,
}: {
  game: Game;
  profile: Profile;
  editReport?: Report;
}) {
  const navigate = useNavigate();
  const fieldId = useId();
  const editing = Boolean(editReport);
  const storageKey = reportDraftKey(profile.user.steam_id, game.app_id);
  const [initial] = useState<Partial<Draft> | undefined>(() => {
    if (editReport) return draftFromReport(editReport);
    try {
      return readReportDraft(localStorage, profile.user.steam_id, game.app_id) as Partial<Draft> | undefined;
    } catch {
      return undefined;
    }
  });
  const [draft, setDraft] = useState<Draft>(() => ({
    ...newDraft(),
    ...(initial ?? {}),
    checks: initial?.checks ?? {},
    notesByCheck: initial?.notesByCheck ?? {},
    problems: initial?.problems ?? {},
    methods: initial?.methods ?? [],
    controlCustomizations: initial?.controlCustomizations ?? [],
    multiplayer: initial?.multiplayer ?? {},
  }));
  const [devices, setDevices] = useState(
    profile.devices.filter((device) => Object.hasOwn(platforms, device.platform)),
  );
  const [storageStatus, setStorageStatus] = useState<"saved" | "unavailable">("saved");
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");
  const [confirmReset, setConfirmReset] = useState(false);
  const [started, setStarted] = useState(editing || !initial);
  const originalReport = editReport;
  const originalDetails = parseJsonObject<ReportDetails>(originalReport?.details) ?? {};
  const device = devices.find((item) => item.id === draft.deviceId);
  const platform =
    device?.platform ??
    (originalReport && Object.hasOwn(platforms, originalReport.platform) ? originalReport.platform : "desktop");
  const keepHardware = Boolean(originalReport && !device);
  const existingPlatform: keyof typeof platforms =
    originalReport && Object.hasOwn(platforms, originalReport.platform)
      ? (originalReport.platform as keyof typeof platforms)
      : "desktop";
  const deviceGroups = (["desktop", "deck", "handheld", "unknown"] as const)
    .map((key) => ({
      platform: key,
      label: platforms[key],
      options: [
        ...(originalReport && key === existingPlatform
          ? ([["", "Keep existing hardware"]] as [string, string][])
          : []),
        ...devices
          .filter((item) => item.platform === key)
          .map((item): [string, string] => [item.id, item.name]),
      ],
    }))
    .filter((group) => group.options.length > 0);
  const visibleStartup = startup.filter((_, index) =>
    startup.slice(0, index).every((key) => draft.checks[key] === "ok"),
  );
  const failed = visibleStartup.some((key) => draft.checks[key] === "issue");
  const deckExperience = platform === "deck" && !failed;
  const experienceChecks: ReportCheck[] = [
    ...technical,
    ...multiplayerModes,
    "antiCheat",
    ...(deckExperience ? deckChecks : []),
  ];
  const checks: NonNullable<ReportDetails["checks"]> = {};
  for (const key of failed ? visibleStartup : [...visibleStartup, ...experienceChecks]) {
    const status = draft.checks[key];
    const note = draft.notesByCheck[key]?.trim();
    const problems = draft.problems[key];
    if (key === "online" || key === "local") {
      const observation = multiplayerObservation(draft.multiplayer[key], status, note);
      if (observation) checks[key] = observation;
    } else if (status) {
      checks[key] = {
        status,
        ...(status === "issue" && note ? { note } : {}),
        ...(status === "issue" && problems?.length ? { problems } : {}),
      };
    }
  }
  const hasIssues = experienceChecks.some((key) => checks[key]?.status === "issue");
  const hasTestedExperience = experienceChecks.some((key) => checks[key]?.status === "ok");
  const incompleteMultiplayer =
    !failed &&
    multiplayerModes.some((key) => {
      const answer = draft.multiplayer[key];
      return answer?.attempted === true && answer.played === undefined;
    });
  const usedTweaks = Boolean(
    draft.launchOptions.replace(/%command%/gi, "").trim() ||
      draft.methods.length ||
      ["ge", "custom"].includes(draft.runner),
  );
  const verdict = failed ? undefined : draft.verdict;
  const outOfBox = failed ? undefined : draft.outOfBox;
  const testedOutcome = usedTweaks ? "tweaks" : "works";
  const automaticOutcome = hasIssues ? "issues" : hasTestedExperience ? testedOutcome : "unknown";
  const fallbackOutcome =
    originalReport && originalReport.outcome !== "unknown" && Object.hasOwn(outcomes, originalReport.outcome)
      ? (originalReport.outcome as keyof typeof outcomes)
      : "unknown";
  const outcome: keyof typeof outcomes = failed
    ? "blocked"
    : (reportOutcomeFromVerdict(verdict, outOfBox, usedTweaks) ??
      (automaticOutcome === "unknown" ? fallbackOutcome : automaticOutcome));
  const actualStep = Math.min(Math.max(Number(draft.step) || 0, 0), steps.length - 1);
  function patch(update: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...update }));
    setError("");
  }
  useEffect(() => {
    if (!started || submitted || originalReport) return;
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify({
          version: reportDraftVersion,
          draft,
          title: game.title,
          imageUrl: game.image_url ?? null,
        }),
      );
      setStorageStatus("saved");
    } catch {
      setStorageStatus("unavailable");
    }
  }, [draft, game.image_url, game.title, originalReport, started, storageKey, submitted]);
  function updateCheck(key: ReportCheck, value: Answer) {
    patch({ checks: { ...draft.checks, [key]: value } });
  }
  function updateNote(key: ReportCheck, value: string) {
    patch({ notesByCheck: { ...draft.notesByCheck, [key]: value } });
  }
  function reset() {
    if (!originalReport) {
      try {
        clearReportDraft(localStorage, profile.user.steam_id, game.app_id);
      } catch {}
    }
    setDraft(originalReport ? draftFromReport(originalReport) : newDraft());
    setConfirmReset(false);
    setStarted(true);
  }
  function next() {
    if (actualStep === 0 && !device && !originalReport)
      return setError("Choose a saved device before continuing.");
    if (actualStep === 1 && draft.launcher === "Other" && !draft.otherLauncher.trim())
      return setError("Enter the launcher name.");
    if (actualStep === 1 && draft.runner === "custom" && !draft.protonVersion.trim())
      return setError("Enter the compatibility tool name.");
    if (
      actualStep === 1 &&
      (!/^\d{4}-\d{2}-\d{2}$/.test(draft.testedOn) ||
        draft.testedOn < "2018-08-01" ||
        draft.testedOn > new Date().toISOString().slice(0, 10))
    )
      return setError("Choose a valid test date.");
    if (
      actualStep === 2 &&
      !startup.every((key, index) =>
        index === 0 || startup.slice(0, index).every((previous) => draft.checks[previous] === "ok")
          ? Boolean(draft.checks[key])
          : true,
      )
    )
      return setError("Answer each startup question shown.");
    if (actualStep === 4 && incompleteMultiplayer)
      return setError("Choose whether each multiplayer mode you tried worked.");
    if (actualStep === 5 && draft.notes.trim().length < 10)
      return setError("Add at least 10 characters to your report notes.");
    if (actualStep === 5 && outcome === "unknown")
      return setError("Choose an overall verdict or answer an experience or multiplayer question.");
    patch({
      step: actualStep === 2 && failed ? 5 : actualStep + 1,
    });
  }
  function back() {
    patch({ step: actualStep === 5 && failed ? 2 : Math.max(0, actualStep - 1) });
  }
  const reportDetails: ReportDetails = {
    headline: draft.headline || undefined,
    launcher: draft.launcher === "Other" ? draft.otherLauncher.trim() : draft.launcher,
    customizationMethods: draft.methods,
    tweaks: draft.tweaks || undefined,
    ...(deckExperience && {
      controlLayout: draft.controlLayout || undefined,
      controlChanges: draft.controlChanges || undefined,
      controlCustomizations: draft.controlCustomizations.length ? draft.controlCustomizations : undefined,
      batteryChanged: draft.batteryChanged,
      batteryTuningNotes: draft.batteryChanged ? draft.batteryTuningNotes || undefined : undefined,
    }),
    verdict,
    outOfBox,
    checks,
  };
  const previewReport: Report = {
    id: "preview",
    short_id: "",
    app_id: game.app_id,
    tested_at: new Date(`${draft.testedOn}T00:00:00Z`).getTime(),
    source: "community",
    platform,
    runner: draft.runner,
    outcome,
    proton_version: draft.protonVersion || null,
    game_version: draft.gameVersion || null,
    distro: device?.distro || (keepHardware ? originalReport?.distro : undefined) || null,
    cpu: device?.cpu || (keepHardware ? originalReport?.cpu : undefined) || null,
    gpu: device?.gpu || (keepHardware ? originalReport?.gpu : undefined) || null,
    ram: device?.ram || (keepHardware ? originalReport?.ram : undefined) || null,
    notes: draft.notes,
    launch_options: draft.launchOptions || null,
    fps: originalReport?.fps ?? null,
    details: JSON.stringify({
      ...reportDetails,
      kernel: device?.kernel ?? (keepHardware ? originalDetails.kernel : undefined),
      gpuDriver: device?.gpuDriver ?? (keepHardware ? originalDetails.gpuDriver : undefined),
    }),
    author_name: profile.user.display_name,
    author_steam_id: profile.user.steam_id,
    author_avatar: profile.user.avatar,
    author_report_count: 0,
  };
  async function submit() {
    if (!device && !originalReport) {
      patch({ step: 0 });
      setError("Choose a saved device.");
      return;
    }
    if (incompleteMultiplayer) {
      patch({ step: 4 });
      setError("Choose whether each multiplayer mode you tried worked.");
      return;
    }
    if (outcome === "unknown") {
      patch({ step: 5 });
      setError("Choose an overall verdict or answer an experience or multiplayer question.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const result = await mutate<{ visibility: string }>(
        originalReport ? `/api/reports/${originalReport.id}` : "/api/reports",
        {
          appId: String(game.app_id),
          deviceId: device?.id ?? "",
          platform,
          runner: draft.runner,
          protonVersion: draft.protonVersion,
          gameVersion: draft.gameVersion,
          testedOn: draft.testedOn,
          outcome,
          notes: draft.notes,
          launchOptions: draft.launchOptions,
          fps: originalReport?.fps ?? "",
          details: {
            ...reportDetails,
            ...(keepHardware
              ? { kernel: originalDetails.kernel, gpuDriver: originalDetails.gpuDriver }
              : {}),
          },
          ...(keepHardware && originalReport
            ? {
                distro: originalReport.distro ?? "",
                cpu: originalReport.cpu ?? "",
                gpu: originalReport.gpu ?? "",
                ram: originalReport.ram ?? "",
              }
            : {}),
        },
        originalReport ? "PUT" : "POST",
      );
      setSubmitted(true);
      if (!originalReport) {
        try {
          clearReportDraft(localStorage, profile.user.steam_id, game.app_id);
        } catch {}
      }
      toast.add({
        title: originalReport
          ? "Report updated"
          : result.visibility === "public"
            ? "Your report is published"
            : "Your report was saved",
        type: "success",
      });
      if (originalReport)
        void navigate({
          to: "/contributors/$id",
          params: { id: profile.user.steam_id },
          hash: "reports",
          replace: true,
        });
      else
        void navigate({ to: "/games/$id", params: { id: String(game.app_id) }, hash: "reports", replace: true });
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setPending(false);
    }
  }
  function checkQuestion(key: ReportCheck, prompt: string) {
    return (
      <div key={key} className="grid gap-3">
        <Choices
          label={prompt}
          value={draft.checks[key] ?? ""}
          onChange={(value) => updateCheck(key, value as Answer)}
          options={[
            ["ok", "Yes"],
            ["issue", "No"],
          ]}
        />
        {draft.checks[key] === "issue" && (
          <TextField
            label="What happened? (optional)"
            value={draft.notesByCheck[key] ?? ""}
            maxLength={600}
            multiline
            onChange={(value) => updateNote(key, value)}
          />
        )}
      </div>
    );
  }
  function issueQuestion(key: ReportCheck, prompt: string) {
    const problemCodes = reportProblemOptions[key as keyof typeof reportProblemOptions] ?? [];
    const problemLabels: Record<string, string> = reportProblems[key as keyof typeof reportProblems] ?? {};
    return (
      <div key={key} className="grid gap-3">
        <Choices
          label={prompt}
          value={draft.checks[key] ?? ""}
          onChange={(value) => updateCheck(key, value as Answer)}
          options={[
            ["issue", "Yes"],
            ["ok", "No"],
            ["", "Not tested"],
          ]}
        />
        {draft.checks[key] === "issue" && (
          <div className="grid gap-3">
            {problemCodes.length > 0 && (
              <CheckboxChoices
                label="What kind of problem?"
                options={problemCodes.map((code): [string, string] => [code, problemLabels[code] ?? code])}
                value={draft.problems[key] ?? []}
                onChange={(value) => patch({ problems: { ...draft.problems, [key]: value } })}
              />
            )}
            <TextField
              label="Describe the issue (optional)"
              value={draft.notesByCheck[key] ?? ""}
              maxLength={600}
              multiline
              onChange={(value) => updateNote(key, value)}
            />
          </div>
        )}
      </div>
    );
  }
  function multiplayerQuestion(key: MultiplayerMode) {
    const answer = draft.multiplayer[key];
    const update = (value: MultiplayerAnswer | undefined) =>
      patch({ multiplayer: { ...draft.multiplayer, [key]: value }, checks: { ...draft.checks, [key]: "" } });
    return (
      <FieldSet key={key} className="gap-3">
        <FieldLegend>{reportChecks[key]}</FieldLegend>
        {!answer && draft.checks[key] && (
          <p className="text-sm text-muted-foreground">
            {draft.checks[key] === "issue" ? "This draft recorded a problem." : "This draft recorded no problems."}
          </p>
        )}
        <Choices
          label={`Did you try ${key} multiplayer?`}
          value={answerValue(answer?.attempted)}
          onChange={(value) => {
            if (!draft.checks[key] && value === answerValue(answer?.attempted)) return;
            update(value ? { attempted: value === "yes" } : undefined);
          }}
          options={optionalYesNo}
        />
        {answer?.attempted === true && (
          <>
            <Choices
              label={`Were you able to play ${key} multiplayer?`}
              value={answerValue(answer.played)}
              onChange={(value) => {
                const played = value === "yes";
                update({ attempted: true, played, appraisal: played ? answer.appraisal : undefined });
              }}
              options={yesNo}
            />
            {answer.played && (
              <Choices
                label={`How was ${key} multiplayer?`}
                value={answer.appraisal ?? ""}
                onChange={(value) =>
                  update({ ...answer, appraisal: value ? (value as MultiplayerAnswer["appraisal"]) : undefined })
                }
                options={[...Object.entries(reportAppraisals), ["", "No rating"]]}
              />
            )}
            {answer.played !== undefined && (
              <TextField
                label={`Notes on ${key} multiplayer (optional)`}
                value={draft.notesByCheck[key] ?? ""}
                onChange={(value) => updateNote(key, value)}
                maxLength={600}
                multiline
              />
            )}
          </>
        )}
      </FieldSet>
    );
  }
  if (!started)
    return (
      <PageShell width="narrow" className="py-0 sm:py-0">
        <div className="-mx-4 -mt-4 md:-mx-6 md:-mt-6">
          <header className="border-b border-border px-4 py-6 md:px-6">
            <p className="text-xs text-muted-foreground">Saved draft</p>
            <h1 className="mt-1 text-xl font-semibold tracking-tight">Continue your report</h1>
            <p className="mt-2 text-sm text-muted-foreground">Your draft is saved on this browser.</p>
          </header>
          <div className="flex items-center gap-4 border-b border-border px-4 py-5 md:px-6">
            <div
              className="relative aspect-[460/215] w-28 shrink-0 overflow-hidden bg-muted @sm:w-36"
              aria-hidden="true"
            >
              <GameArtwork game={game} />
            </div>
            <div className="min-w-0">
              <h2 className="break-words text-base font-semibold">{game.title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Step {actualStep + 1} of {steps.length} · {steps[actualStep]}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-4 md:px-6">
            <Button className="min-h-9 px-4" onClick={() => setStarted(true)}>
              Continue draft <ArrowRight data-icon="inline-end" />
            </Button>
            <Button className="min-h-9 px-4" variant="outline" onClick={() => setConfirmReset(true)}>
              Start over
            </Button>
            <Button
              className="min-h-9 px-4"
              variant="ghost"
              nativeButton={false}
              render={<NavLink href="/contribute" />}
            >
              Choose another game
            </Button>
          </div>
        </div>
        <ResetDraftDialog open={confirmReset} onOpenChange={setConfirmReset} onReset={reset} />
      </PageShell>
    );
  return (
    <PageShell width="narrow">
      <div className="-mx-4 -mt-4 mb-6 flex flex-wrap items-center justify-between gap-4 border-b border-border px-4 py-5 md:-mx-6 md:-mt-6 md:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <div
            className="relative hidden aspect-[460/215] w-28 shrink-0 overflow-hidden bg-muted @sm:block"
            aria-hidden="true"
          >
            <GameArtwork game={game} />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{editing ? "Update report" : "Submit a report"}</p>
            <h1 className="mt-1 break-words text-xl font-semibold tracking-tight">{game.title}</h1>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground" role="status">
            {editing
              ? "Editing published report"
              : storageStatus === "saved"
                ? "Draft saved on this browser"
                : "Draft could not be saved"}
          </span>
          <Button type="button" variant="ghost" size="sm" onClick={() => setConfirmReset(true)}>
            {editing ? "Reset changes" : "Start over"}
          </Button>
        </div>
      </div>
      <ResetDraftDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        onReset={reset}
        restore={editing}
      />
      <Stepper
        value={actualStep + 1}
        onValueChange={(value) => {
          if (value - 1 < actualStep && !(failed && value > 3 && value < 6)) patch({ step: value - 1 });
        }}
        orientation="vertical"
        indicators={{ completed: <CheckIcon className="size-3.5" /> }}
        className="grid min-w-0 @2xl:grid-cols-[minmax(0,1fr)_10.5rem] @2xl:items-start @2xl:gap-7"
      >
        <StepperNav
          className="order-first flex w-full !flex-row gap-1 overflow-x-auto border-b border-border pb-4 @2xl:sticky @2xl:top-4 @2xl:order-last @2xl:col-start-2 @2xl:row-start-1 @2xl:w-auto @2xl:!flex-col @2xl:gap-0 @2xl:overflow-visible @2xl:border-b-0 @2xl:border-l @2xl:border-border @2xl:pb-0 @2xl:pl-5"
          aria-label="Report progress"
        >
          <p className="hidden text-[0.625rem] font-semibold tracking-[0.09em] text-muted-foreground uppercase @2xl:mb-3 @2xl:block">
            Steps
          </p>
          {steps.map((label, index) => (
            <StepperItem
              key={label}
              step={index + 1}
              disabled={index > actualStep || (failed && index > 2 && index < 5)}
              className="!flex-row @2xl:!flex-none @2xl:!flex-col @2xl:!items-start @2xl:!justify-start"
            >
              <StepperTrigger
                type="button"
                className="whitespace-nowrap @2xl:w-full @2xl:justify-start @2xl:rounded-md @2xl:px-1 @2xl:py-1 @2xl:hover:bg-card"
              >
                <StepperIndicator>{index + 1}</StepperIndicator>
                <StepperTitle className="hidden sm:block">{label}</StepperTitle>
              </StepperTrigger>
              {index < steps.length - 1 && (
                <StepperSeparator className="!h-0.5 !w-auto !flex-1 @2xl:!my-1 @2xl:!ml-[15px] @2xl:!h-2 @2xl:!w-0.5 @2xl:!flex-none" />
              )}
            </StepperItem>
          ))}
        </StepperNav>
        <StepperPanel className="order-last min-w-0 @2xl:order-first @2xl:col-start-1 @2xl:row-start-1">
          <StepperContent value={actualStep + 1}>
            <section className="mt-8 grid gap-6 @2xl:mt-0" aria-labelledby="report-step-title">
              <h2 id="report-step-title" className="text-lg font-semibold">
                {steps[actualStep]}
              </h2>
              {actualStep === 0 && (
                <div className="grid gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 id={`${fieldId}-device-title`} className="text-sm font-semibold">
                      Which device did you use?
                    </h3>
                    <AddDeviceDialog
                      onAdded={async () => {
                        const updated = await api<Profile>("/api/profile");
                        const ids = new Set(devices.map((item) => item.id));
                        const nextDevices = updated.devices.filter((item) =>
                          Object.hasOwn(platforms, item.platform),
                        );
                        setDevices(nextDevices);
                        const added = nextDevices.find((item) => !ids.has(item.id));
                        if (added) patch({ deviceId: added.id });
                        window.dispatchEvent(new Event("protonlog:profile-updated"));
                      }}
                    />
                  </div>
                  <ShadcnQuestionnaire defaultItem="answer" onSubmit={(event) => event.preventDefault()}>
                    <QuestionnaireItem name="answer" aria-labelledby={`${fieldId}-device-title`}>
                      <div className="grid gap-4">
                        {deviceGroups.map((group) => (
                          <div key={group.platform} className="grid gap-1.5">
                            <p className="text-[0.625rem] font-semibold tracking-[0.09em] text-muted-foreground uppercase">
                              {group.label}
                            </p>
                            <QuestionnaireChoices>
                              {group.options.map(([value, label]) => (
                                <QuestionnaireChoice
                                  key={value || `existing-${group.platform}`}
                                  value={value}
                                  checked={draft.deviceId === value}
                                  onChange={() => patch({ deviceId: value })}
                                >
                                  {label}
                                </QuestionnaireChoice>
                              ))}
                            </QuestionnaireChoices>
                          </div>
                        ))}
                      </div>
                    </QuestionnaireItem>
                  </ShadcnQuestionnaire>
                  {!devices.length && (
                    <p className="text-sm text-muted-foreground">
                      {editing
                        ? "No saved devices yet. Keep the existing hardware or add a device."
                        : "No saved devices yet."}
                    </p>
                  )}
                </div>
              )}
              {actualStep === 1 && (
                <div className="grid gap-6">
                  <Choices
                    label="How do you launch the game?"
                    value={draft.launcher}
                    onChange={(value) => patch({ launcher: value })}
                    options={[
                      ["Steam", "Steam"],
                      ["Bottles", "Bottles"],
                      ["Other", "Other"],
                    ]}
                  />
                  {draft.launcher === "Other" && (
                    <TextField
                      label="Launcher name"
                      value={draft.otherLauncher}
                      onChange={(value) => patch({ otherLauncher: value })}
                      maxLength={80}
                    />
                  )}
                  <Choices
                    label="Which compatibility tool did you use?"
                    value={draft.runner}
                    onChange={(value) => patch({ runner: value })}
                    options={Object.entries(runners).filter(([key]) => key !== "unknown")}
                  />
                  {["ge", "custom", "official"].includes(draft.runner) && (
                    <TextField
                      label={draft.runner === "custom" ? "Tool name and version" : "Version (optional)"}
                      value={draft.protonVersion}
                      onChange={(value) => patch({ protonVersion: value })}
                      maxLength={80}
                    />
                  )}
                  <TextField
                    label="Launch options (optional)"
                    value={draft.launchOptions}
                    onChange={(value) => patch({ launchOptions: value })}
                    maxLength={500}
                  />
                  <CheckboxChoices
                    label="Did you use any of these tweaks?"
                    options={reportMethodOptions.map((code) => [code, reportMethods[code]])}
                    value={draft.methods}
                    onChange={(value) => patch({ methods: value })}
                  />
                  {draft.methods.length > 0 && (
                    <TextField
                      label="Tweak details (optional)"
                      value={draft.tweaks}
                      onChange={(value) => patch({ tweaks: value })}
                      maxLength={1200}
                      multiline
                    />
                  )}
                  <label htmlFor={`${fieldId}-tested`} className="grid gap-2 text-sm font-medium">
                    Date tested
                    <Input
                      id={`${fieldId}-tested`}
                      type="date"
                      max={new Date().toISOString().slice(0, 10)}
                      min="2018-08-01"
                      value={draft.testedOn}
                      onChange={(event) => patch({ testedOn: event.target.value })}
                    />
                  </label>
                </div>
              )}
              {actualStep === 2 && (
                <div className="grid gap-6">
                  {checkQuestion("install", "Were you able to install the game?")}
                  {draft.checks.install === "ok" && checkQuestion("launch", "Did the game open to its menu?")}
                  {draft.checks.install === "ok" &&
                    draft.checks.launch === "ok" &&
                    checkQuestion("gameplay", "Were you able to start playing?")}
                </div>
              )}
              {actualStep === 3 && (
                <div className="grid gap-6">
                  {technical.map((key) =>
                    issueQuestion(
                      key,
                      key === "significantBugs"
                        ? "Did you encounter any other significant bugs?"
                        : `Did you encounter problems with ${reportChecks[key].toLowerCase()}?`,
                    ),
                  )}
                  {deckExperience && (
                    <FieldSet className="gap-6 border-t border-border pt-4">
                      <FieldLegend>Steam Deck</FieldLegend>
                      {issueQuestion("secondaryLauncher", "Did a secondary launcher cause problems?")}
                      {issueQuestion("readability", "Was any in-game text difficult to read?")}
                      <Select
                        name="controlLayout"
                        label="Which control layout did you use?"
                        value={draft.controlLayout || "unrecorded"}
                        onChange={({ value }) => patch({ controlLayout: value === "unrecorded" ? "" : value })}
                        options={{ unrecorded: "Not recorded", ...reportControlLayouts }}
                      />
                      {(draft.controlLayout || draft.controlCustomizations.length > 0 || draft.controlChanges) && (
                        <>
                          <CheckboxChoices
                            label="Which controls did you customize?"
                            options={Object.entries(reportControlCustomizationOptions)}
                            value={draft.controlCustomizations}
                            onChange={(value) => patch({ controlCustomizations: value })}
                          />
                          <TextField
                            label="Control changes (optional)"
                            value={draft.controlChanges}
                            onChange={(value) => patch({ controlChanges: value })}
                            maxLength={600}
                            multiline
                          />
                        </>
                      )}
                      {issueQuestion("battery", "Did you experience battery or power issues?")}
                      <Choices
                        label="Did you change any settings to improve battery life?"
                        value={answerValue(draft.batteryChanged)}
                        onChange={(value) => patch({ batteryChanged: value ? value === "yes" : undefined })}
                        options={optionalYesNo}
                      />
                      {draft.batteryChanged && (
                        <TextField
                          label="Battery settings you changed (optional)"
                          value={draft.batteryTuningNotes}
                          onChange={(value) => patch({ batteryTuningNotes: value })}
                          maxLength={600}
                          multiline
                        />
                      )}
                    </FieldSet>
                  )}
                </div>
              )}
              {actualStep === 4 && (
                <div className="grid gap-6">
                  {multiplayerModes.map(multiplayerQuestion)}
                  {issueQuestion("antiCheat", "Did anti-cheat affect the game?")}
                </div>
              )}
              {actualStep === 5 && (
                <div className="grid gap-6">
                  {!failed && (
                    <>
                      <Choices
                        label="Was the game playable with your test setup?"
                        value={verdict ?? ""}
                        onChange={(value) => patch({ verdict: value ? (value as Draft["verdict"]) : undefined })}
                        options={[...Object.entries(reportVerdicts), ["", "Use compatibility checks"]]}
                      />
                      <Choices
                        label="How did it play without tweaks?"
                        value={outOfBox ?? ""}
                        onChange={(value) => patch({ outOfBox: value ? (value as Draft["outOfBox"]) : undefined })}
                        options={[...Object.entries(reportOutOfBoxResults), ["", "Not recorded"]]}
                      />
                    </>
                  )}
                  <p className={`text-3xl font-bold tracking-tight sm:text-4xl ${outcomeColors[outcome]}`}>
                    {outcomes[outcome]}
                  </p>
                  <TextField
                    label="Short summary (optional)"
                    value={draft.headline}
                    onChange={(value) => patch({ headline: value })}
                    maxLength={120}
                  />
                  <TextField
                    label="What happened?"
                    value={draft.notes}
                    onChange={(value) => patch({ notes: value })}
                    maxLength={3000}
                    multiline
                  />
                  <p className="text-sm text-muted-foreground">
                    Markdown is supported: use links, lists, bold text, and code blocks.
                  </p>
                </div>
              )}
              {actualStep === 6 && (
                <ol aria-label="Report preview" className="grid gap-2">
                  <ReportCard report={previewReport} preview />
                </ol>
              )}
              {actualStep === 6 && (
                <p className="border-t border-border pt-4 text-sm leading-relaxed text-muted-foreground">
                  I agree that my report may be published as part of ProtonLog’s ODbL-licensed database. My Steam
                  display name, avatar, and profile link will appear publicly with this report. Hardware and
                  playtime details may also be public.{" "}
                  <a className="underline underline-offset-4" href="/settings#preferences">
                    Privacy settings
                  </a>{" "}
                  ·{" "}
                  <a className="underline underline-offset-4" href="/about#data-license">
                    Data sources
                  </a>
                </p>
              )}
              {error && <Alert variant="destructive">{error}</Alert>}
              <div className="sticky bottom-0 z-10 flex justify-between gap-3 border-t border-border bg-background py-4">
                <Button variant="outline" disabled={actualStep === 0 || pending} onClick={back}>
                  Back
                </Button>
                {actualStep === 6 ? (
                  <Button disabled={pending} onClick={() => void submit()}>
                    {pending ? (editing ? "Saving…" : "Submitting…") : editing ? "Save changes" : "Submit report"}
                  </Button>
                ) : (
                  <Button onClick={next}>Continue</Button>
                )}
              </div>
            </section>
          </StepperContent>
        </StepperPanel>
      </Stepper>
    </PageShell>
  );
}
