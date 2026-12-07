import {
  compatibilityTiers,
  confidenceLevels,
  deckStatuses,
  type OutcomeCounts,
  outcomes,
  periods,
  platforms,
  normalizeProblem,
  type ReportDetails,
  reportAppraisals,
  reportChecks,
  reportControlCustomizationOptions,
  reportControlLayouts,
  reportMethods,
  reportOutOfBoxResults,
  reportProblems,
  reportVerdicts,
  reportViews,
  runners,
  steamStoreUrl,
  summarize,
  trendDirections,
} from "@protonlog/catalog";
import { reportPageSize } from "@protonlog/contracts";
import { Alert } from "@protonlog/ui/components/alert";
import { Badge } from "@protonlog/ui/components/badge";
import { Button } from "@protonlog/ui/components/button";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "@protonlog/ui/components/code-block";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@protonlog/ui/components/combobox";
import { DialogClose } from "@protonlog/ui/components/dialog";
import { Tabs, TabsList, TabsTrigger } from "@protonlog/ui/components/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@protonlog/ui/components/dropdown-menu";
import { FilterDock } from "../../components/filter-dock";
import { Switch } from "@protonlog/ui/components/switch";
import { Textarea } from "@protonlog/ui/components/textarea";
import { useNavigate, useParams } from "@tanstack/react-router";
import { ChevronDown, CircleAlert, CircleCheck, Flag, SlidersHorizontal, TrendingDown, TrendingUp } from "lucide-react";
import { type FormEvent, useEffect, useId, useState } from "react";
import { createPortal } from "react-dom";
import steamIcon from "../../assets/steam.svg";
import { Disclosure } from "../../components/controls";
import {
  actionLinkClassName,
  dialogActionsClassName,
  edgeToolbarButtonClassName,
  fieldLabelClassName,
  filledActionLinkClassName,
  primaryButtonClassName,
  textareaClassName,
} from "../../components/app-styles";
import { CopyLinkButton } from "../../components/copy-link-button";
import { GameArtwork } from "../../components/game-artwork";
import { ReportText } from "../../components/report-text";
import { ProtonDBSettingsLink } from "../../components/protondb-settings-link";
import {
  ContributorAvatar,
  EmptyState,
  PendingButton,
  ReportDialog,
  SuccessAlert,
} from "../../components/widgets";
import { PageShell } from "../../components/page-shell";
import {
  date,
  type Game,
  Loading,
  mutate,
  NavLink,
  permalink,
  type Report,
  type Session,
  signIn,
  useResource,
  useSearchParams,
} from "../../lib/api";
import { parseJsonObject } from "../../lib/utils";
import { Field, FilterSelect, Pagination, Select, statusBadgeClassName } from "../catalog/catalog";

const filterNames = ["q", "outcome", "cpu", "gpu", "distro", "runner", "age", "version", "issue", "sort"];
const filterKey = "protonlog-report-filters";
function remembered() {
  try {
    return new URLSearchParams(localStorage.getItem(filterKey) ?? "");
  } catch {
    return new URLSearchParams();
  }
}

function FlagDialog({
  report,
  user,
  initial,
}: {
  report: Report;
  user: Session | null | undefined;
  initial: boolean;
}) {
  const detailsId = useId();
  const [open, setOpen] = useState(initial);
  const [status, setStatus] = useState("");
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    const input = Object.fromEntries(new FormData(event.currentTarget));
    if (!input.reason) {
      setStatus("Choose a reason.");
      setPending(false);
      return;
    }
    try {
      await mutate(`/api/reports/${report.id}/flag`, input);
      setStatus("sent");
    } catch (error) {
      setStatus((error as Error).message);
    } finally {
      setPending(false);
    }
  }
  const close = (label: string) => <DialogClose className={actionLinkClassName}>{label}</DialogClose>;
  return (
    <ReportDialog
      open={open}
      onOpenChange={setOpen}
      className="max-h-[min(34rem,calc(100dvh-2rem))] overflow-auto border-input bg-card"
      title="Flag report"
      description={`Report from ${date(report.tested_at)}. Your flag goes to ProtonLog moderators.`}
      trigger={
        <Button
          variant="ghost"
          type="button"
          className="inline-flex min-h-8 items-center gap-2 text-muted-foreground hover:text-foreground"
        >
          <Flag size={14} aria-hidden />
          {status === "sent" ? "Flag sent" : "Flag report"}
        </Button>
      }
    >
      {status === "sent" ? (
        <div className="grid gap-[13px]">
          <SuccessAlert>Report flagged for review.</SuccessAlert>
          <div className={dialogActionsClassName}>{close("Done")}</div>
        </div>
      ) : !user ? (
        <div className={dialogActionsClassName}>
          {close("Cancel")}
          <a className={filledActionLinkClassName} href={signIn(permalink(report.app_id, report.short_id, true))}>
            Sign in with Steam
          </a>
        </div>
      ) : (
        <form className="grid gap-[13px]" onSubmit={submit}>
          <Select
            required
            label="Reason"
            name="reason"
            options={{
              "": "Choose a reason",
              spam: "Spam",
              harassment: "Harassment",
              privacy: "Private information",
              "wrong-game": "Wrong game or configuration",
              other: "Other",
            }}
          />
          <label className={fieldLabelClassName} htmlFor={detailsId}>
            <span>Details (optional)</span>
            <Textarea id={detailsId} className={textareaClassName} name="detail" maxLength={400} rows={4} />
          </label>
          {status && <Alert variant="destructive">{status}</Alert>}
          <div className={dialogActionsClassName}>
            {close("Cancel")}
            <PendingButton className={primaryButtonClassName} type="submit" loading={pending}>
              Send to moderators
            </PendingButton>
          </div>
        </form>
      )}
    </ReportDialog>
  );
}
function label(values: Record<string, string>, key: string) {
  return values[key] ?? key;
}

const rankedTiers: readonly string[] = ["borked", "bronze", "silver", "gold", "platinum"];

function GameRating({ game, tier }: { game: Game; tier: string }) {
  const rank = rankedTiers.indexOf(tier);
  const confidence = game.confidence as keyof typeof confidenceLevels | undefined;
  const trend = game.trend as keyof typeof trendDirections | undefined;
  const trendingTier = game.trendingTier as keyof typeof compatibilityTiers | undefined;
  return (
    <span
      className={`${statusBadgeClassName(tier)} !inline-flex !min-h-0 !w-fit !flex-col !items-start !gap-1 !rounded-none !border-0 !bg-transparent !p-0`}
    >
      <span className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
        <strong className="text-base leading-tight">{label(compatibilityTiers, tier)}</strong>
        {typeof game.score === "number" && (game.reportCount ?? 0) > 0 && (
          <span className="text-xs font-medium text-white/80" title="Weighted compatibility score">
            {game.score}/100
          </span>
        )}
        {confidence && (
          <span className="text-xs text-white/75" title="How strong the report evidence is">
            {confidenceLevels[confidence]} confidence
          </span>
        )}
      </span>
      {rank >= 0 && (
        <span className="flex w-28 items-center gap-1" aria-hidden>
          {rankedTiers.map((value, index) => (
            <span
              key={value}
              className={`h-1 flex-1 rounded-full ${index === rank ? "bg-current" : "bg-current/20"}`}
            />
          ))}
        </span>
      )}
      {trend && trend !== "unknown" && (
        <span className="flex items-center gap-1 text-xs text-white/75">
          {trend === "up" ? <TrendingUp size={13} aria-hidden /> : trend === "down" ? <TrendingDown size={13} aria-hidden /> : null}
          {trendDirections[trend]}
          {trendingTier && trend !== "stable" ? ` · ${compatibilityTiers[trendingTier]}` : ""}
        </span>
      )}
    </span>
  );
}

function SteamStoreMenu({ appId }: { appId: number }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button className={actionLinkClassName} />}>
        <img className="size-4 dark:invert" src={steamIcon} width="16" height="16" alt="" />
        Steam store <ChevronDown size={14} aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="min-w-44">
        <DropdownMenuItem render={<a href={steamStoreUrl(appId)} target="_blank" rel="noreferrer" />}>
          Open in browser
        </DropdownMenuItem>
        <DropdownMenuItem render={<a href={`steam://store/${appId}`} />}>Open in Steam app</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const multiplayerChecks = new Set(["online", "local", "antiCheat"]);

function ReportChecks({ checks }: { checks: NonNullable<ReportDetails["checks"]> }) {
  const entries = Object.entries(checks);
  const findings = entries.filter(
    ([key, check]) =>
      !multiplayerChecks.has(key) &&
      check &&
      (check.status === "issue" || check.appraisal || check.note || check.problems?.length),
  );
  return (
    <>
      {findings.length > 0 && (
        <ul className="mt-2.5 grid gap-1.5 text-sm" aria-label="Test issues and observations">
          {findings.map(([key, check]) => {
            const problemLabels: Record<string, string> = reportProblems[key as keyof typeof reportProblems] ?? {};
            const problems = check?.problems?.map(
              (problem) => problemLabels[normalizeProblem(key, problem)] ?? problem,
            );
            return (
              <li key={key}>
                <strong>{label(reportChecks, key)}</strong>
                {check?.status === "issue" && !check.appraisal && (
                  <span className="ml-2 text-muted-foreground">Had an issue</span>
                )}
                {check?.appraisal && (
                  <span className="ml-2 text-muted-foreground">{reportAppraisals[check.appraisal]}</span>
                )}
                {problems?.length ? (
                  <span className="ml-2 text-muted-foreground">{problems.join(", ")}</span>
                ) : null}
                {check?.note && <ReportText className="text-muted-foreground">{check.note}</ReportText>}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function ReportMultiplayer({ checks }: { checks: NonNullable<ReportDetails["checks"]> }) {
  const rows = [
    ["Online multiplayer", checks.online],
    ["Local multiplayer", checks.local],
    ["Anti-cheat", checks.antiCheat],
  ] as const;
  if (!rows.some(([, check]) => check)) return null;
  return (
    <section className="mt-3" aria-label="Multiplayer">
      <h3 className="mb-1 text-xs font-bold">Multiplayer</h3>
      <ul className="grid gap-1.5 text-sm">
        {rows.map(([name, check]) => {
          if (!check) return null;
          const problems =
            name === "Anti-cheat"
              ? check.problems
                  ?.map(
                    (problem) =>
                      reportProblems.antiCheat?.[problem as keyof typeof reportProblems.antiCheat] ?? problem,
                  )
                  .join(", ")
              : null;
          let progress: string | undefined;
          if (check.played !== undefined) progress = check.played ? "Played" : "Could not play";
          else if (check.attempted !== undefined) progress = check.attempted ? "Attempted" : "Not tried";
          const appraisal = check.appraisal ? reportAppraisals[check.appraisal] : null;
          const status = check.status === "issue" ? "Had an issue" : check.status === "ok" ? "No issues" : null;
          const value = problems || [progress, appraisal].filter(Boolean).join(" · ") || status || "Not recorded";
          return (
            <li key={name}>
              <strong>{name}</strong>
              <span className="ml-2 text-muted-foreground">{value}</span>
              {check.note && <ReportText className="text-muted-foreground">{check.note}</ReportText>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function formatPlaytime(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  return `${(minutes / 60).toLocaleString(undefined, { maximumFractionDigits: 1 })} h`;
}

function reportPlaytime(details: ReportDetails | null): string | null {
  const { totalMinutes, linuxMinutes } = details?.steamPlaytime ?? {};
  const breakdown = [
    totalMinutes !== undefined ? `${formatPlaytime(totalMinutes)} overall` : null,
    linuxMinutes !== undefined ? `${formatPlaytime(linuxMinutes)} on Linux` : null,
  ].filter(Boolean);
  if (breakdown.length) return breakdown.join(" · ");
  return details?.playtimeHours === undefined ? null : `${details.playtimeHours.toLocaleString()} h played`;
}

const importedVerdicts: Partial<Record<string, keyof typeof reportVerdicts>> = {
  works: "playable",
  tweaks: "playable",
  issues: "unplayable",
};

export function ReportCard({
  report,
  user,
  highlighted = false,
  flag = false,
  preview = false,
  embedded = false,
  hideHardware = false,
  hideAuthor = false,
}: {
  report: Report;
  user?: Session | null;
  highlighted?: boolean;
  flag?: boolean;
  preview?: boolean;
  embedded?: boolean;
  hideHardware?: boolean;
  hideAuthor?: boolean;
}) {
  const details = parseJsonObject<ReportDetails>(report.details);
  const playtime = reportPlaytime(details);
  const verdict =
    details?.verdict ??
    (report.source === "protondb" && details?.outOfBox ? importedVerdicts[report.outcome] : undefined);
  const controls = [
    details?.controlLayout && label(reportControlLayouts, details.controlLayout),
    ...(details?.controlCustomizations ?? []).map((option) => label(reportControlCustomizationOptions, option)),
    details?.controlChanges,
  ].filter(Boolean);
  const hardware = hideHardware
    ? []
    : Object.entries({
        Distro: report.distro,
        Kernel: details?.kernel,
        GPU: report.gpu,
        "GPU driver": details?.gpuDriver,
        CPU: report.cpu,
        RAM: report.ram,
      }).filter(([, value]) => value);
  const name =
    report.author_name ?? (report.source === "protondb" ? "ProtonDB contributor" : "ProtonLog contributor");
  return (
    <li
      id={`report-${report.id}`}
      className={`@container/report-card scroll-mt-4 min-w-0 ${embedded ? "" : "rounded-xl border border-border bg-card p-4 target:border-primary target:ring-2 target:ring-primary/20"} ${highlighted ? "border-primary ring-2 ring-primary/20" : ""}`}
    >
      <div className="grid gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2">
          {!hideAuthor && (
            <div className="flex min-w-0 items-center gap-3">
              <ContributorAvatar
                src={report.author_avatar || undefined}
                fallback={report.author_name?.[0]?.toUpperCase() ?? "?"}
              />
              <div className="grid min-w-0 gap-1 wrap-anywhere text-xs">
                {report.author_steam_id && !preview ? (
                  <NavLink href={`/contributors/${report.author_steam_id}`}>
                    <strong>{name}</strong>
                    <small className="block text-xs text-muted-foreground">
                      {report.author_report_count} {report.author_report_count === 1 ? "report" : "reports"}
                    </small>
                  </NavLink>
                ) : (
                  <strong>{name}</strong>
                )}
                {playtime && <small className="block text-xs text-muted-foreground">{playtime}</small>}
              </div>
            </div>
          )}
          <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {!hideAuthor && (
                <span className="text-muted-foreground" aria-hidden="true">
                  |
                </span>
              )}
              <strong>{label(platforms, report.platform)}</strong>
              {hideAuthor && playtime && <span className="text-xs text-muted-foreground">{playtime}</span>}
              <Badge variant="outline" className={statusBadgeClassName(report.outcome)}>
                <span aria-hidden />
                {label(outcomes, report.outcome)}
              </Badge>
            </div>
            {preview || (report.visibility && report.visibility !== "public") ? (
              <time>{date(report.tested_at)}</time>
            ) : (
              <CopyLinkButton
                href={permalink(report.app_id, report.short_id)}
                date={{
                  dateTime: Number.isFinite(new Date(report.tested_at).getTime())
                    ? new Date(report.tested_at).toISOString()
                    : "",
                  label: date(report.tested_at),
                }}
              />
            )}
          </div>
        </div>
        <div className="min-w-0">
          <div
            className={
              hardware.length
                ? "mt-2.5 grid gap-3 @min-[35.625rem]/report-card:grid-cols-[minmax(0,1fr)_minmax(10.625rem,27%)] @min-[35.625rem]/report-card:gap-4"
                : undefined
            }
          >
            <div className="min-w-0 [overflow-wrap:anywhere]">
              {details?.headline && <h3 className="mb-2 text-base font-semibold">{details.headline}</h3>}
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm text-muted-foreground">
                <span>{report.proton_version || label(runners, report.runner)}</span>
                {details?.launcher && <span>Launcher: {details.launcher}</span>}
                {report.game_version && <span>Game {report.game_version}</span>}
                {report.fps && <span>{report.fps} FPS reported</span>}
              </div>
              {(verdict || details?.outOfBox) && (
                <dl className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {verdict && (
                    <div className="flex gap-1.5">
                      <dt className="text-muted-foreground">As tested</dt>
                      <dd>{reportVerdicts[verdict]}</dd>
                    </div>
                  )}
                  {details?.outOfBox && (
                    <div className="flex gap-1.5">
                      <dt className="text-muted-foreground">Without tweaks</dt>
                      <dd>{reportOutOfBoxResults[details.outOfBox]}</dd>
                    </div>
                  )}
                </dl>
              )}
              {report.notes && <ReportText className="pt-2.5">{report.notes}</ReportText>}
              {details?.tweaks && (
                <div className="pt-2.5">
                  <strong className="mb-1 block">Settings and tweaks</strong>
                  <ReportText>{details.tweaks}</ReportText>
                </div>
              )}
              {details?.customizationMethods?.length ? (
                <p className="mt-2 text-sm text-muted-foreground">
                  Tweaks:{" "}
                  {details.customizationMethods
                    .map((method) => reportMethods[method as keyof typeof reportMethods] ?? method)
                    .join(", ")}
                </p>
              ) : null}
              {controls.length > 0 && (
                <p className="mt-2 text-sm text-muted-foreground">
                  <strong className="mr-1.5 text-foreground">Controls</strong>
                  {controls.join(" · ")}
                </p>
              )}
              {(details?.batteryChanged !== undefined || details?.batteryTuningNotes) && (
                <div className="mt-2 text-sm">
                  <strong>Battery tuning</strong>
                  {details.batteryChanged !== undefined && (
                    <span className="ml-1.5 text-muted-foreground">
                      {details.batteryChanged ? "Power settings adjusted" : "No adjustments"}
                    </span>
                  )}
                  {details.batteryTuningNotes && (
                    <ReportText className="text-muted-foreground">{details.batteryTuningNotes}</ReportText>
                  )}
                </div>
              )}
              {report.launch_options && (
                <CodeBlock className="my-2.5" size="sm">
                  <CodeBlockHeader>
                    <CodeBlockTitle>Launch options</CodeBlockTitle>
                    <CodeBlockActions>
                      <CodeBlockCopyButton value={report.launch_options} aria-label="Copy launch options" />
                    </CodeBlockActions>
                  </CodeBlockHeader>
                  <CodeBlockContent wrap>{report.launch_options}</CodeBlockContent>
                </CodeBlock>
              )}
              {details?.checks && <ReportChecks checks={details.checks} />}
              {details?.checks && <ReportMultiplayer checks={details.checks} />}
            </div>
            {hardware.length > 0 && (
              <section className="min-w-0 self-start border-t border-border pt-3 @min-[35.625rem]/report-card:border-l @min-[35.625rem]/report-card:border-t-0 @min-[35.625rem]/report-card:pl-4 @min-[35.625rem]/report-card:pt-0">
                <h3 className="mb-2 text-xs font-bold">Hardware</h3>
                <dl className="grid grid-cols-2 gap-x-2.5 gap-y-1.5 text-xs leading-relaxed @min-[35.625rem]/report-card:grid-cols-1">
                  {hardware.map(([key, value]) => (
                    <div key={key} className="min-w-0 [overflow-wrap:anywhere]">
                      <dt className="text-muted-foreground">{key}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            )}
          </div>
          {!preview && !report.visibility && (
            <div className="mt-3 flex justify-end">
              <FlagDialog report={report} user={user} initial={flag} />
            </div>
          )}
        </div>
      </div>
    </li>
  );
}
type SteamGameDetails = {
  deckStatus: string | null;
  deckChecks: { label: string; positive: boolean }[];
  nativePlatforms: string[];
  requirements: { platform: string; items: string[] }[];
  tier?: string;
};

function SteamDetails({
  game,
  info,
  open,
  onOpenChange,
}: {
  game: Game;
  info: ReturnType<typeof useResource<SteamGameDetails>>;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const id = game.app_id;
  const deck = info.data?.deckStatus ?? game.deck_status ?? "unknown";
  return (
    <Disclosure
      className="border-0 border-t border-border bg-transparent [&_[data-slot=collapsible-trigger]]:min-h-12 [&_[data-slot=collapsible-trigger]]:rounded-none [&_[data-slot=collapsible-trigger]]:px-4 sm:[&_[data-slot=collapsible-trigger]]:px-6"
      open={open}
      onOpenChange={onOpenChange}
      title={
        <span className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <span className="inline-flex flex-wrap gap-1.5 text-muted-foreground [&_strong]:text-foreground">
            Steam Deck <strong>{label(deckStatuses, deck)}</strong>
          </span>
          <span className="text-xs text-muted-foreground">View details</span>
        </span>
      }
    >
      <div className="grid gap-5 border-t border-border py-4 sm:px-3">
        {open &&
          (info.data ? (
            <div className="grid gap-6 @xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] [&_h2]:mb-3 [&_h2]:text-sm [&_h2]:font-semibold [&_p]:text-sm [&_p]:text-muted-foreground">
              <section>
                <h2>Steam Deck checklist</h2>
                {info.data.deckChecks.length ? (
                  <ul className="grid gap-2 text-sm">
                    {info.data.deckChecks.map(({ positive, label: check }) => (
                      <li
                        key={check}
                        data-passed={positive}
                        className="flex items-start gap-2.5 leading-relaxed text-muted-foreground [&_svg]:mt-0.5 [&_svg]:shrink-0 [&_svg]:text-foreground data-[passed=false]:[&_svg]:text-muted-foreground"
                      >
                        {positive ? <CircleCheck size={16} aria-hidden /> : <CircleAlert size={16} aria-hidden />}
                        <span className="sr-only">{positive ? "Passed. " : "Caveat. "}</span>
                        <span>{check}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p>No checklist published by Valve.</p>
                )}
              </section>
              <section>
                <h2>Native platforms</h2>
                <p>{info.data.nativePlatforms.join(" · ") || "Platform details unavailable"}</p>
                {info.data.requirements.map(({ platform, items }) => (
                  <Disclosure
                    className="mt-2 border-t border-border text-sm [&_button]:cursor-pointer [&_button]:px-0 [&_button]:text-foreground [&_ul]:my-1.5 [&_ul]:mb-2.5 [&_ul]:list-disc [&_ul]:wrap-anywhere [&_ul]:pl-5 [&_ul]:text-muted-foreground"
                    key={platform}
                    title={`${platform} minimum requirements`}
                  >
                    <ul>
                      {[...new Set(items)].map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </Disclosure>
                ))}
              </section>
            </div>
          ) : (
            <Loading error={info.error} />
          ))}
        <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
          <a className="hover:text-foreground hover:underline" href={`https://steamdb.info/app/${id}/`}>
            SteamDB ↗
          </a>
          <a
            className="hover:text-foreground hover:underline"
            href={`https://www.pcgamingwiki.com/api/appid.php?appid=${id}`}
          >
            PCGamingWiki ↗
          </a>
          <a
            className="hover:text-foreground hover:underline"
            href={`https://github.com/ValveSoftware/Proton/issues?q=${encodeURIComponent(id)}`}
          >
            Proton issue search ↗
          </a>
        </div>
      </div>
    </Disclosure>
  );
}

function HardwarePicker({
  label,
  name,
  initial,
  suggestions,
}: {
  label: string;
  name: string;
  initial: string;
  suggestions: string[];
}) {
  const id = useId();
  const [value, setValue] = useState(initial);
  const term = value.trim();
  const matches = [...new Set([initial, ...suggestions].filter(Boolean))]
    .filter((entry) => entry.toLowerCase().includes(term.toLowerCase()))
    .map((entry) => ({
      label: entry,
      value: entry,
    }));
  const options = [{ label: "Any", value: "" }, ...matches];
  if (term && !matches.some(({ value }) => value === term)) {
    options.push({ label: `Use “${term}”`, value: term });
  }
  return (
    <div className={fieldLabelClassName}>
      <label htmlFor={id}>{label}</label>
      <input type="hidden" name={name} value={term} />
      <Combobox<(typeof options)[number]>
        filter={null}
        items={options}
        value={null}
        inputValue={value}
        itemToStringLabel={(item) => item.value}
        itemToStringValue={(item) => item.value}
        onInputValueChange={(next, details) => {
          if (details.reason === "input-change") setValue(next);
        }}
        onValueChange={(item) => setValue(item?.value ?? "")}
      >
        <ComboboxInput
          id={id}
          placeholder="Any"
          maxLength={80}
          className="h-9 w-full rounded-md border border-input bg-background px-3 text-foreground placeholder:text-muted-foreground"
        />
        <ComboboxContent className="min-w-(--anchor-width)">
          <ComboboxList>
            {(item: (typeof options)[number]) => (
              <ComboboxItem key={item.value} value={item}>
                {item.label}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}

export function GamePage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const query = useSearchParams();
  const persistId = useId();
  const navigate = useNavigate();
  const path = `/games/${id}`;
  const session = useResource<Session | null>("/api/session");
  const resource = useResource<{ game: Game }>(`/api/games/${id}`);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [summarySlot, setSummarySlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setSummarySlot(document.getElementById("game-sidebar-summary"));
  }, []);
  const [steamDisclosure, setSteamDisclosure] = useState<{ id: string; open: boolean }>();
  const steamDetails = useResource<SteamGameDetails>(steamDisclosure?.id === id ? `/api/games/${id}/steam` : null);
  const stored = remembered();
  const filters = new URLSearchParams(query);
  filters.delete("card");
  filters.delete("rating");
  filters.delete("submit");
  if (!filters.has("filters") && !filterNames.some((name) => filters.has(name)))
    for (const [key, value] of stored) filters.set(key, value);
  if (!filters.has("filters") && !filters.has("device") && session.data?.preferred_device)
    filters.set("device", session.data.preferred_device);
  filters.delete("origin");
  if (!filters.has("age")) filters.set("age", "365");
  const result = useResource<{
    items: Report[];
    counts: { outcome: keyof OutcomeCounts; total: number }[];
    linked: Report | null;
  }>(`/api/games/${id}/reports${filters.size ? `?${filters}` : ""}`);
  const selected = filters.get("device") ?? "all";
  const reportId = query.get("report");
  const legacySubmit = query.get("submit") === "1";
  useEffect(() => {
    if (legacySubmit) void navigate({ to: "/contribute", search: { appId: id }, replace: true });
  }, [legacySubmit, id, navigate]);
  useEffect(() => {
    if (result.data && reportId) {
      const target = result.data.linked ?? result.data.items.find((report) => report.short_id === reportId);
      if (target) document.getElementById(`report-${target.id}`)?.scrollIntoView({ block: "nearest" });
    }
  }, [result.data, reportId]);
  const counts = { works: 0, tweaks: 0, issues: 0, blocked: 0, unknown: 0 };
  for (const item of result.data?.counts ?? []) counts[item.outcome] = item.total;
  const summary = summarize(counts);
  if (!resource.data)
    return (
      <PageShell width="narrow">
        <Loading error={resource.error} />
      </PageShell>
    );
  const game = resource.data.game;
  const summaryContent = (
    <section className="min-w-0 border-t border-border px-4 py-4" aria-label="Compatibility summary">
      <h3 className="mb-2 text-sm font-semibold">Compatibility summary</h3>
      {result.data ? (
        <>
          <Badge variant="outline" className={statusBadgeClassName(summary.tone)}>
            {summary.label}
          </Badge>
          <dl className="mt-3 grid gap-2">
            {Object.entries(outcomes).map(([key, title]) => (
              <div key={key} className="flex justify-between gap-2 text-xs text-muted-foreground">
                <dt>{title}</dt>
                <dd className="font-mono tabular-nums text-foreground">
                  {counts[key as keyof OutcomeCounts].toLocaleString()}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 border-t border-border pt-3">
            <h3 className="text-xs font-semibold">Why this rating</h3>
            <dl className="mt-2 grid gap-1.5 text-xs text-muted-foreground">
              {game.confidence && (
                <div className="flex justify-between gap-2">
                  <dt>Confidence</dt>
                  <dd className="text-right text-foreground">
                    {confidenceLevels[game.confidence as keyof typeof confidenceLevels] ?? game.confidence}
                    {typeof game.confidenceScore === "number" ? ` · ${game.confidenceScore}/100` : ""}
                  </dd>
                </div>
              )}
              {typeof game.score === "number" && (game.reportCount ?? 0) > 0 && (
                <div className="flex justify-between gap-2">
                  <dt>Compatibility score</dt>
                  <dd className="tabular-nums text-foreground">{game.score}/100</dd>
                </div>
              )}
              {game.trend && game.trend !== "unknown" && (
                <div className="flex justify-between gap-2">
                  <dt>Trend</dt>
                  <dd className="text-right text-foreground">
                    {trendDirections[game.trend as keyof typeof trendDirections] ?? game.trend}
                    {game.trendingTier
                      ? ` · ${compatibilityTiers[game.trendingTier as keyof typeof compatibilityTiers] ?? game.trendingTier}`
                      : ""}
                  </dd>
                </div>
              )}
              {typeof game.recent === "number" && game.recent > 0 && (
                <div className="flex justify-between gap-2">
                  <dt>Recent rated reports</dt>
                  <dd className="tabular-nums text-foreground">{game.recent}</dd>
                </div>
              )}
              {typeof game.devices === "number" && game.devices > 0 && (
                <div className="flex justify-between gap-2">
                  <dt>Report spread</dt>
                  <dd className="text-right text-foreground">
                    {game.devices} device {game.devices === 1 ? "type" : "types"}
                    {typeof game.sources === "number" && game.sources > 0
                      ? ` · ${game.sources} ${game.sources === 1 ? "source" : "sources"}`
                      : ""}
                  </dd>
                </div>
              )}
            </dl>
            <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
              Confidence weighs report count, recency, outcome agreement, and hardware/source diversity.
            </p>
          </div>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          {result.error ? "Summary unavailable" : "Loading summary…"}
        </p>
      )}
    </section>
  );
  const items = result.data?.items ?? [];
  const linked = result.data?.linked;
  function changeDevice(device: string) {
    const next = new URLSearchParams(filters);
    next.set("device", device);
    next.set("filters", "1");
    next.delete("page");
    next.delete("report");
    next.delete("flag");
    void navigate({ to: path, search: Object.fromEntries(next), hash: "reports", resetScroll: false });
  }
  function updateFilters(data: FormData, reset = false) {
    const next = new URLSearchParams();
    if (!reset)
      for (const field of filterNames) {
        const value = data.get(field);
        if (typeof value === "string" && value && (field === "age" || value !== "all") && value !== "newest")
          next.set(field, value);
      }
    try {
      if (data.get("persist") === "1") localStorage.setItem(filterKey, next.toString());
      else localStorage.removeItem(filterKey);
    } catch {}
    next.set("device", selected);
    next.set("filters", "1");
    void navigate({ to: path, search: Object.fromEntries(next), hash: "reports" });
  }
  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    updateFilters(new FormData(event.currentTarget));
  }
  return (
    <PageShell className="py-4 pb-0 sm:py-6 sm:pb-0">
      <div className="-mx-4 -mt-8 mb-6 overflow-hidden bg-card sm:-mt-10 md:-mx-6 md:-mt-12">
        <section aria-labelledby="game-title" className="relative isolate overflow-hidden">
          <div
            className="absolute inset-0 -z-10 bg-muted after:absolute after:inset-0 after:bg-gradient-to-r after:from-black/95 after:via-black/80 after:to-black/40"
            aria-hidden="true"
          >
            <GameArtwork game={game} backdrop />
          </div>
          <div className="flex min-h-56 flex-wrap items-end justify-between gap-4 px-5 py-6 text-white sm:min-h-64 sm:px-7">
            <div className="grid min-w-0 gap-2">
              <h1
                id="game-title"
                className="wrap-anywhere text-[clamp(1.6rem,4vw,2.5rem)] font-bold leading-tight tracking-tight"
              >
                {game.title}
              </h1>
              <GameRating game={game} tier={steamDetails.data?.tier ?? game.tier} />
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <SteamStoreMenu appId={game.app_id} />
              <Button
                className="min-h-9 px-3 text-sm font-semibold"
                nativeButton={false}
                render={<NavLink href={`/contribute?appId=${game.app_id}`} />}
              >
                Submit a report
              </Button>
            </div>
          </div>
        </section>
        <SteamDetails
          game={game}
          info={steamDetails}
          open={steamDisclosure?.id === id && steamDisclosure.open}
          onOpenChange={(open) => setSteamDisclosure({ id, open })}
        />
      </div>
      <section id="reports" className="-mx-4 scroll-mt-[18px] md:-mx-6" aria-labelledby="reports-title">
        <header className="flex flex-wrap items-center justify-between gap-x-[18px] gap-y-3 px-4 py-[3px] pb-3 md:px-6">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h2 id="reports-title" className="text-[clamp(1.37rem,3.3vw,1.75rem)] font-bold tracking-[-0.04em]">
              Compatibility reports
            </h2>
            {result.data && (
              <span className="font-mono text-xs tabular-nums text-muted-foreground">
                {summary.total.toLocaleString()} matching
              </span>
            )}
          </div>
        </header>
        <div className="mb-3 flex min-h-12 flex-wrap items-stretch justify-between border-y border-border">
          <Tabs value={selected} onValueChange={changeDevice} className="min-w-0 flex-1 overflow-x-auto">
            <TabsList
              aria-label="Report device"
              variant="line"
              className="!h-12 w-full min-w-max justify-start gap-0 p-0"
            >
              {Object.entries(reportViews).map(([device, title]) => (
                <TabsTrigger
                  key={device}
                  value={device}
                  className="h-full min-w-max flex-1 rounded-none px-4 text-sm after:!bottom-0"
                >
                  {title}
                </TabsTrigger>
              ))}
            </TabsList>
          </Tabs>

          <div className="ml-auto flex items-stretch">
            <Button
              className={`${edgeToolbarButtonClassName} text-muted-foreground hover:text-foreground`}
              variant={filtersOpen ? "secondary" : "ghost"}
              aria-expanded={filtersOpen}
              aria-controls="report-filters"
              onClick={() => setFiltersOpen(!filtersOpen)}
            >
              <SlidersHorizontal size={16} aria-hidden />
              Filters
            </Button>
            <FilterDock id="report-filters" open={filtersOpen} onClose={() => setFiltersOpen(false)}>
              <form key={filters.toString()} className="grid gap-2.5" onSubmit={apply}>
                <div className="-m-1 grid gap-2 overflow-auto p-1 [&_label]:gap-1 [&_[data-slot=select-trigger]]:!h-9 [&_[data-slot=select-trigger]]:w-full">
                  <Field
                    label="Query"
                    name="q"
                    defaultValue={filters.get("q") ?? ""}
                    maxLength={100}
                    className="h-9 min-h-0"
                  />
                  <FilterSelect
                    label="Type"
                    name="outcome"
                    value={filters.get("outcome") ?? "all"}
                    options={{ all: "Any", ...outcomes }}
                  />
                  {(["cpu", "gpu", "distro"] as const).map((name) => (
                    <HardwarePicker
                      key={name}
                      label={name === "distro" ? "Distro" : name.toUpperCase()}
                      name={name}
                      initial={filters.get(name) ?? ""}
                      suggestions={items.flatMap((report) => (report[name] ? [report[name]] : []))}
                    />
                  ))}
                  <FilterSelect
                    label="Proton build"
                    name="runner"
                    value={filters.get("runner") ?? "all"}
                    options={{ all: "All builds", ...runners }}
                  />
                  <FilterSelect
                    label="Report age"
                    name="age"
                    value={filters.get("age") ?? "all"}
                    options={periods}
                  />
                  <Field
                    label="Exact version contains"
                    name="version"
                    defaultValue={filters.get("version") ?? ""}
                    maxLength={80}
                    className="h-9 min-h-0"
                  />
                  <FilterSelect
                    label="Reported issue"
                    name="issue"
                    value={filters.get("issue") ?? "all"}
                    options={{ all: "Any issue", ...reportChecks }}
                  />
                  <FilterSelect
                    label="Date order"
                    name="sort"
                    value={filters.get("sort") ?? "newest"}
                    options={{ newest: "Newest first", oldest: "Oldest first" }}
                  />
                  <label className="flex min-h-8 cursor-pointer items-center gap-2 text-sm" htmlFor={persistId}>
                    <Switch id={persistId} name="persist" value="1" defaultChecked={stored.size > 0} />
                    Remember filters across games
                  </label>
                  <ProtonDBSettingsLink />
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={(event) => {
                      if (event.currentTarget.form) updateFilters(new FormData(event.currentTarget.form), true);
                    }}
                  >
                    Reset
                  </Button>
                  <Button type="submit" className={primaryButtonClassName}>
                    Save
                  </Button>
                </div>
              </form>
            </FilterDock>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 text-sm text-muted-foreground md:px-6">
          <span>
            {filters.get("age") === "365"
              ? "Showing reports from the past year"
              : filters.get("age") === "all"
                ? "Showing reports from all time"
                : "Showing reports for the selected date range"}
          </span>
          {result.data && summary.total === 0 && filters.get("age") !== "all" && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                const next = new URLSearchParams(filters);
                next.set("age", "all");
                next.set("filters", "1");
                next.delete("page");
                void navigate({ to: path, search: Object.fromEntries(next), hash: "reports", resetScroll: false });
              }}
            >
              Show older reports
            </Button>
          )}
        </div>
        {summarySlot && createPortal(summaryContent, summarySlot)}
        <div className={summarySlot ? "md:hidden" : ""}>{summaryContent}</div>
        <div className="grid items-start gap-4">
          <div className="min-w-0">
            {linked && !items.some((report) => report.id === linked.id) && (
              <section className="mb-6" aria-label="Linked report">
                <h3 className="mb-2 px-4 text-sm text-muted-foreground md:px-6">Linked report</h3>
                <ol className="grid content-start gap-2 [&>li]:rounded-none [&>li]:border-x-0">
                  <ReportCard report={linked} user={session.data} highlighted flag={query.get("flag") === "1"} />
                </ol>
              </section>
            )}
            {result.data ? (
              items.length ? (
                <ol className="grid content-start gap-2 [&>li]:rounded-none [&>li]:border-x-0">
                  {items.map((report) => (
                    <ReportCard
                      key={report.id}
                      report={report}
                      user={session.data}
                      highlighted={reportId === report.short_id}
                      flag={reportId === report.short_id && query.get("flag") === "1"}
                    />
                  ))}
                </ol>
              ) : (
                <EmptyState
                  title="No reports match this view"
                  description="Try a different query or fewer filters."
                />
              )
            ) : (
              <Loading variant="reports" error={result.error} />
            )}
            <Pagination
              path={path}
              query={filters}
              next={(Number(filters.get("page")) || 1) * reportPageSize < summary.total}
              totalPages={Math.ceil(summary.total / reportPageSize)}
              hash="#reports"
              label="Report pages below results"
              className="sticky bottom-0 z-20 !my-0 border-t border-border bg-background/95 py-2 backdrop-blur"
            />
          </div>
        </div>
      </section>
    </PageShell>
  );
}
