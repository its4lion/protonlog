import {
  outcomes,
  platforms,
  reportAppraisals,
  type ReportCheck,
  reportChecks,
  reportControlCustomizationOptions,
  reportControlLayouts,
  type ReportDetails,
  type ReportObservation,
  reportOutOfBoxResults,
  reportOutcomeFromVerdict,
  reportProblemOptions,
  reportProblems,
  reportVerdicts,
  reportViews,
  runners,
} from "@protonlog/catalog";
import { Alert } from "@protonlog/ui/components/alert";
import { Button } from "@protonlog/ui/components/button";
import { Checkbox } from "@protonlog/ui/components/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@protonlog/ui/components/dialog";
import { FieldLegend, FieldSet } from "@protonlog/ui/components/field";
import { Switch } from "@protonlog/ui/components/switch";
import {
  Questionnaire,
  QuestionnaireChoice,
  QuestionnaireChoices,
  QuestionnaireItem,
  QuestionnaireTitle,
} from "@protonlog/ui/components/questionnaire";
import { Textarea } from "@protonlog/ui/components/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@protonlog/ui/components/tabs";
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
import { CheckIcon } from "lucide-react";
import { Navigate, useNavigate, useParams } from "@tanstack/react-router";
import { type FormEvent, type ReactNode, useEffect, useId, useState } from "react";
import { Disclosure, TestedDateField } from "../../components/controls";
import {
  fieldLabelClassName,
  filledActionLinkClassName,
  primaryButtonClassName,
  recordListClassName,
  textareaClassName,
  twoColumnFormClassName,
} from "../../components/app-styles";
import { PageShell } from "../../components/page-shell";
import { EmptyState, PendingButton, SuccessAlert } from "../../components/widgets";
import { toast } from "@protonlog/ui/components/toast";
import {
  api,
  setCommunityReportsOnly,
  type Game,
  Loading,
  mutate,
  NavLink,
  type Report,
  RequestError,
  signIn,
  useResource,
  useSearchParams,
} from "../../lib/api";
import { parseJsonObject } from "../../lib/utils";
import { Field, Select } from "../catalog/catalog";
import { parseSteamSystemInfo, type SteamSystemInfo } from "./steam-system-info";
import { mayBeSteamDeck } from "./steam-deck-detection";

type Device = {
  id: string;
  name: string;
  platform: string;
  distro?: string;
  gpu?: string;
  cpu?: string;
  ram?: string;
  kernel?: string;
  gpuDriver?: string;
};
type ProfileData = {
  user: {
    display_name: string | null;
    steam_id: string;
    role: string;
    preferred_device: string | null;
    reduced_effects: number;
    include_protondb: number;
    public_author: number;
    reports_muted: number | null;
  };
  devices: Device[];
  reports: Report[];
  hasNext: boolean;
};

export function AddDeviceDialog({ onAdded }: { onAdded: () => Promise<void> | void }) {
  const steamInfoId = useId();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [steamText, setSteamText] = useState("");
  const [parsed, setParsed] = useState<SteamSystemInfo | null>(null);
  const [parseMessage, setParseMessage] = useState("");
  const [parseVersion, setParseVersion] = useState(0);
  const [inputMode, setInputMode] = useState("steam");
  const [platform, setPlatform] = useState("desktop");
  const [isDeckDisplay, setIsDeckDisplay] = useState(false);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          setStep(0);
          setError("");
          setSteamText("");
          setParsed(null);
          setParseMessage("");
          setInputMode("steam");
          const detected = mayBeSteamDeck(
            navigator.userAgent,
            window.screen.width,
            window.screen.height,
            window.devicePixelRatio,
          );
          setIsDeckDisplay(detected);
          setPlatform(detected ? "deck" : "desktop");
        }
      }}
    >
      <DialogTrigger render={<Button type="button" variant="outline" />}>Add a device</DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add a device</DialogTitle>
          <DialogDescription>Save your system details for future reports.</DialogDescription>
        </DialogHeader>
        <Questionnaire
          defaultItem="platform"
          noValidate={false}
          className="grid gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (step === 0) {
              const name = event.currentTarget.querySelector<HTMLInputElement>('[name="name"]');
              if (name?.reportValidity()) setStep(1);
              return;
            }
            setPending(true);
            setError("");
            try {
              await mutate("/api/devices", Object.fromEntries(new FormData(event.currentTarget)));
              await onAdded();
              setOpen(false);
            } catch (error) {
              setError((error as Error).message);
            } finally {
              setPending(false);
            }
          }}
        >
          <Stepper
            value={step + 1}
            onValueChange={(value) => {
              if (value - 1 < step) setStep(value - 1);
            }}
            indicators={{ completed: <CheckIcon className="size-3.5" /> }}
          >
            <StepperNav aria-label="Add device steps">
              {["Device", "System details"].map((label, index) => (
                <StepperItem key={label} step={index + 1} disabled={index > step}>
                  <StepperTrigger type="button">
                    <StepperIndicator>{index + 1}</StepperIndicator>
                    <StepperTitle>{label}</StepperTitle>
                  </StepperTrigger>
                  {index < 1 && <StepperSeparator />}
                </StepperItem>
              ))}
            </StepperNav>
            <StepperPanel className="pt-4">
              <StepperContent value={1} forceMount>
                <div className="grid gap-4">
                  <Field label="Device name" name="name" required maxLength={60} />
                  <QuestionnaireItem name="platform" required>
                    <QuestionnaireTitle>Which device do you use?</QuestionnaireTitle>
                    <QuestionnaireChoices>
                      {Object.entries({
                        desktop: "PC",
                        deck: "Steam Deck",
                        handheld: "Other handheld",
                      }).map(([value, label]) => (
                        <QuestionnaireChoice
                          key={value}
                          value={value}
                          checked={platform === value}
                          disabled={value === "deck" && !isDeckDisplay}
                          onChange={() => setPlatform(value)}
                          className="items-center [&_[data-slot=questionnaire-choice-indicator]]:translate-y-0"
                        >
                          {label}
                        </QuestionnaireChoice>
                      ))}
                    </QuestionnaireChoices>
                  </QuestionnaireItem>
                </div>
              </StepperContent>
              <StepperContent value={2} forceMount>
                <div className="grid gap-4">
                  <Tabs
                    value={inputMode}
                    onValueChange={(value) => {
                      if (value) setInputMode(value);
                    }}
                  >
                    <TabsList className="w-full" aria-label="System information entry method">
                      <TabsTrigger value="steam">From Steam</TabsTrigger>
                      <TabsTrigger value="manual">Enter manually</TabsTrigger>
                    </TabsList>
                    <TabsContent value="steam" keepMounted className="grid gap-4 pt-2">
                      <p className="text-sm text-muted-foreground">
                        In Steam, open Help → System Information, then copy and paste the text here.
                      </p>
                      <label htmlFor={steamInfoId} className={fieldLabelClassName}>
                        Steam system information
                        <Textarea
                          id={steamInfoId}
                          value={steamText}
                          onChange={(event) => {
                            const text = event.target.value;
                            setSteamText(text);
                            if (!text.trim()) {
                              setParsed(null);
                              setParseMessage("");
                              return;
                            }
                            const info = parseSteamSystemInfo(text);
                            const count = Object.values(info).filter(Boolean).length;
                            if (!count) {
                              setParsed(null);
                              setParseMessage(
                                "No supported system details found. Check the pasted text or enter them manually.",
                              );
                              return;
                            }
                            setParsed(info);
                            setParseVersion((value) => value + 1);
                            setParseMessage(
                              count === 6
                                ? "System information parsed successfully."
                                : `Found ${count} of 6 fields. You can complete the missing details manually.`,
                            );
                          }}
                          className="h-36 max-h-48 resize-y overflow-y-auto"
                          rows={5}
                          placeholder="Paste the output from Steam → Help → System Information"
                        />
                      </label>
                      {parseMessage && <Alert>{parseMessage}</Alert>}
                      {parsed && (
                        <dl className="grid gap-2 text-sm">
                          {Object.entries({
                            OS: parsed.distro,
                            Kernel: parsed.kernel,
                            CPU: parsed.cpu,
                            GPU: parsed.gpu,
                            "GPU driver": parsed.gpuDriver,
                            RAM: parsed.ram,
                          }).map(
                            ([label, value]) =>
                              value && (
                                <div key={label} className="grid grid-cols-[6rem_1fr] gap-2">
                                  <dt className="text-muted-foreground">{label}</dt>
                                  <dd className="break-words">{value}</dd>
                                </div>
                              ),
                          )}
                        </dl>
                      )}
                    </TabsContent>
                    <TabsContent value="manual" keepMounted className="grid gap-4 pt-2">
                      {parseMessage && parsed && <Alert>{parseMessage}</Alert>}
                      <p className="text-sm text-muted-foreground">
                        Review the system details. You can leave fields empty if you’re unsure.
                      </p>
                      <div key={parseVersion} className="grid gap-4">
                        <Field
                          label="Linux distribution"
                          name="distro"
                          defaultValue={parsed?.distro ?? ""}
                          maxLength={80}
                        />
                        <Field label="Kernel" name="kernel" defaultValue={parsed?.kernel ?? ""} maxLength={100} />
                        <Field label="GPU" name="gpu" defaultValue={parsed?.gpu ?? ""} maxLength={120} />
                        <Field
                          label="GPU driver"
                          name="gpuDriver"
                          defaultValue={parsed?.gpuDriver ?? ""}
                          maxLength={120}
                        />
                        <Field label="CPU" name="cpu" defaultValue={parsed?.cpu ?? ""} maxLength={120} />
                        <Field label="RAM" name="ram" defaultValue={parsed?.ram ?? ""} maxLength={40} />
                      </div>
                    </TabsContent>
                  </Tabs>
                </div>
              </StepperContent>
            </StepperPanel>
          </Stepper>
          {error && <Alert variant="destructive">{error}</Alert>}
          <div className="flex justify-between gap-3 border-t border-border pt-4">
            {step ? (
              <Button type="button" variant="outline" onClick={() => setStep(0)}>
                Back
              </Button>
            ) : (
              <span />
            )}
            {step === 0 ? (
              <Button
                type="button"
                onClick={(event) => {
                  const name = event.currentTarget.form?.querySelector<HTMLInputElement>('[name="name"]');
                  if (name?.reportValidity()) setStep(1);
                }}
              >
                Continue
              </Button>
            ) : (
              <PendingButton type="submit" loading={pending} disabled={inputMode === "steam" && !parsed}>
                Save device
              </PendingButton>
            )}
          </div>
        </Questionnaire>
      </DialogContent>
    </Dialog>
  );
}

function DeviceActions({ device, onChanged }: { device: Device; onChanged: () => void }) {
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const action = useMutation(onChanged);
  return (
    <div className="flex shrink-0 items-center gap-1">
      <Dialog open={editing} onOpenChange={setEditing}>
        <DialogTrigger render={<Button type="button" variant="ghost" size="sm" />}>Edit</DialogTrigger>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Edit device</DialogTitle>
            <DialogDescription>Update the details used for future reports.</DialogDescription>
          </DialogHeader>
          <form
            className="grid gap-4"
            onSubmit={async (event) => {
              event.preventDefault();
              if (
                await action.run(
                  `/api/devices/${device.id}`,
                  Object.fromEntries(new FormData(event.currentTarget)),
                  "PUT",
                )
              ) {
                setEditing(false);
                toast.add({ title: "Device updated", type: "success" });
              }
            }}
          >
            <Field label="Device name" name="name" defaultValue={device.name} required maxLength={60} />
            <Select
              label="Device type"
              name="platform"
              value={device.platform}
              options={{ desktop: "PC", deck: "Steam Deck", handheld: "Other handheld" }}
            />
            <Field label="Linux distribution" name="distro" defaultValue={device.distro ?? ""} maxLength={80} />
            <Field label="Kernel" name="kernel" defaultValue={device.kernel ?? ""} maxLength={100} />
            <Field label="GPU" name="gpu" defaultValue={device.gpu ?? ""} maxLength={120} />
            <Field label="GPU driver" name="gpuDriver" defaultValue={device.gpuDriver ?? ""} maxLength={120} />
            <Field label="CPU" name="cpu" defaultValue={device.cpu ?? ""} maxLength={120} />
            <Field label="RAM" name="ram" defaultValue={device.ram ?? ""} maxLength={40} />
            {action.error && <Alert variant="destructive">{action.error}</Alert>}
            <PendingButton type="submit" loading={action.pending}>
              Save device
            </PendingButton>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={deleting} onOpenChange={setDeleting}>
        <DialogTrigger render={<Button type="button" variant="ghost" size="sm" />}>Delete</DialogTrigger>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {device.name}?</DialogTitle>
            <DialogDescription>Your existing reports keep their recorded hardware details.</DialogDescription>
          </DialogHeader>
          {action.error && <Alert variant="destructive">{action.error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setDeleting(false)}>
              Cancel
            </Button>
            <PendingButton
              type="button"
              loading={action.pending}
              onClick={async () => {
                if (await action.run(`/api/devices/${device.id}`, undefined, "DELETE")) {
                  setDeleting(false);
                  toast.add({ title: "Device deleted", type: "success" });
                }
              }}
            >
              Delete device
            </PendingButton>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <PageShell width="narrow">
      <header className="mb-5 grid gap-2">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
      </header>
      {children}
    </PageShell>
  );
}

function useMutation(refresh?: () => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function run(path: string, data?: unknown, method?: string) {
    setPending(true);
    setError("");
    try {
      await mutate(path, data, method);
      refresh?.();
      return true;
    } catch (error) {
      setError((error as Error).message);
      return false;
    } finally {
      setPending(false);
    }
  }
  return { run, pending, error, setError };
}

export function Profile() {
  const [refresh, setRefresh] = useState(0);
  const [preferredDevice, setPreferredDevice] = useState<string | null>(null);
  const [reducedEffects, setReducedEffects] = useState<boolean | null>(null);
  const query = useSearchParams();
  const result = useResource<ProfileData>(`/api/profile?${query}`, refresh, true);
  const action = useMutation(() => {
    setRefresh((v) => v + 1);
    window.dispatchEvent(new Event("protonlog:profile-updated"));
  });
  const user = result.data?.user;
  const effectsId = useId();
  const protondbId = useId();
  const publicAuthorId = useId();
  useEffect(() => {
    if (user) {
      setPreferredDevice(user.preferred_device ?? "all");
      setReducedEffects(Boolean(user.reduced_effects));
    }
  }, [user]);
  return (
    <PageShell width="narrow" className="py-0 sm:py-0">
      <h1 className="sr-only">Settings</h1>
      {result.error instanceof RequestError && result.error.status === 401 ? (
        <a href={signIn("/settings")} className={filledActionLinkClassName}>
          Sign in with Steam
        </a>
      ) : !result.data || !user ? (
        <Loading error={result.error} />
      ) : (
        <div className="grid gap-5">
          {query.get("status") === "report-saved" && <SuccessAlert>Your report was saved.</SuccessAlert>}
          {action.error && <Alert variant="destructive">{action.error}</Alert>}
          <section id="preferences" className="border-b border-border pb-6">
            <div className="mb-4">
              <h2 className="text-base font-semibold">Preferences</h2>
              <p className="mt-1 text-sm text-muted-foreground">Choose how reports appear across your account.</p>
            </div>
            <div className="min-w-0">
              <div
                id="protondb-data"
                className="flex scroll-mt-20 items-center justify-between gap-4 border-b border-border py-4 text-sm"
              >
                <label htmlFor={protondbId} className="min-w-0 font-medium">
                  Include ProtonDB reports and ratings
                </label>
                <Switch
                  id={protondbId}
                  checked={!!user.include_protondb}
                  disabled={action.pending}
                  onCheckedChange={async (enabled) => {
                    if (await action.run("/api/auth/update-user", { includeProtondb: enabled })) {
                      setCommunityReportsOnly(!enabled);
                      toast.add({
                        title: enabled ? "ProtonDB reports included" : "ProtonDB reports hidden",
                        type: "success",
                      });
                    }
                  }}
                />
              </div>
              <div className="flex items-center justify-between gap-4 border-b border-border py-4 text-sm">
                <label htmlFor={publicAuthorId} className="min-w-0 font-medium">
                  Show my Steam profile on reports
                  <span className="mt-1 block text-xs font-normal text-muted-foreground">
                    Link your Steam name and avatar on public reports. Turn off to publish anonymously.
                  </span>
                </label>
                <Switch
                  id={publicAuthorId}
                  checked={!!user.public_author}
                  disabled={action.pending}
                  onCheckedChange={async (enabled) => {
                    if (await action.run("/api/auth/update-user", { publicAuthor: enabled })) {
                      toast.add({
                        title: enabled ? "Steam profile shown on reports" : "Reports will publish anonymously",
                        type: "success",
                      });
                    }
                  }}
                />
              </div>
              <div className="grid gap-4 pt-4">
                <div inert={action.pending}>
                  <Select
                    label="Default report device"
                    name="preferredDevice"
                    value={preferredDevice ?? user.preferred_device ?? "all"}
                    options={reportViews}
                    onChange={async ({ value }) => {
                      setPreferredDevice(value);
                      if (
                        !(await action.run("/api/auth/update-user", {
                          preferredDevice: value === "all" ? null : value,
                        }))
                      )
                        setPreferredDevice(user.preferred_device ?? "all");
                    }}
                  />
                </div>
                <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
                  <label className="text-sm font-medium" htmlFor={effectsId}>
                    Reduce visual effects{" "}
                    <span className="mt-1 block text-xs font-normal text-muted-foreground">
                      Limit interface motion and effects.
                    </span>
                  </label>
                  <Switch
                    id={effectsId}
                    checked={reducedEffects ?? !!user.reduced_effects}
                    disabled={action.pending}
                    onCheckedChange={async (enabled) => {
                      setReducedEffects(enabled);
                      if (!(await action.run("/api/auth/update-user", { reducedEffects: enabled })))
                        setReducedEffects(Boolean(user.reduced_effects));
                    }}
                  />
                </div>
              </div>
            </div>
          </section>
          <section id="devices" className="border-b border-border pb-6">
            <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Devices</h2>
                <p className="mt-1 text-sm text-muted-foreground">Saved hardware for your reports.</p>
              </div>
              <AddDeviceDialog onAdded={() => setRefresh((value) => value + 1)} />
            </div>
            <div className="min-w-0">
              {result.data.devices.length > 0 ? (
                <ul className={recordListClassName}>
                  {result.data.devices.map((device) => (
                    <li key={device.id}>
                      <div className="min-w-0">
                        <strong>{device.name}</strong>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {[platforms[device.platform as keyof typeof platforms], device.distro, device.gpu]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                      <DeviceActions device={device} onChanged={() => setRefresh((value) => value + 1)} />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mb-4 text-sm text-muted-foreground">No devices saved yet.</p>
              )}
            </div>
          </section>
        </div>
      )}
    </PageShell>
  );
}

export function Contribute({ edit = false }: { edit?: boolean }) {
  const query = useSearchParams();
  const params = useParams({ strict: false }) as { id?: string };
  const navigate = useNavigate();
  const saved = useResource<Report>(edit ? `/api/reports/${params.id}/mine` : null);
  const draft = saved.data;
  const game = useResource<{ game: Game }>(draft ? `/api/games/${draft.app_id}` : null);
  const appId = query.get("appId");
  if (!edit && appId && /^\d+$/.test(appId))
    return <Navigate to="/games/$id" params={{ id: appId }} search={{ submit: "1" }} replace />;

  return (
    <Page title={edit ? "Edit report" : "Submit a report"}>
      {!edit ? (
        <EmptyState
          title="Choose a game first"
          action={
            <NavLink
              href="/explore"
              className="text-primary underline-offset-4 hover:text-foreground hover:underline"
            >
              Find a game
            </NavLink>
          }
        />
      ) : saved.error instanceof RequestError && saved.error.status === 401 ? (
        <a className={filledActionLinkClassName} href={signIn(location.pathname + location.search)}>
          Sign in with Steam
        </a>
      ) : draft && game.data ? (
        <ReportForm
          key={draft.id}
          game={game.data.game}
          draft={draft}
          onSaved={() => void navigate({ to: "/settings", search: { status: "report-saved" } })}
          returnTo={location.pathname + location.search}
        />
      ) : (
        <Loading error={saved.error ?? game.error} />
      )}
    </Page>
  );
}

const checkResults = { "": "Not recorded", ok: "Worked", issue: "Had an issue" } as const;
const testAnswers = { "": "Not recorded", yes: "Yes", no: "No" } as const;
const deckChecks = new Set<ReportCheck>(["readability", "secondaryLauncher", "battery"]);
const formAnswer = (value: FormDataEntryValue | null) => (value === "yes" ? true : value === "no" ? false : undefined);
const formChoice = <Key extends string>(value: FormDataEntryValue | null, options: Record<Key, string>) =>
  typeof value === "string" && value && Object.hasOwn(options, value) ? (value as Key) : undefined;

function ReportOptions({
  name,
  label,
  options,
  values,
}: {
  name: string;
  label: string;
  options: Record<string, string>;
  values?: readonly string[];
}) {
  const id = useId();
  return (
    <FieldSet className="gap-2">
      <FieldLegend>{label}</FieldLegend>
      {Object.entries(options).map(([value, title]) => {
        const optionId = `${id}-${value}`;
        return (
          <label key={value} htmlFor={optionId} className="flex items-center gap-2 text-sm">
            <Checkbox id={optionId} name={name} value={value} defaultChecked={values?.includes(value)} />
            {title}
          </label>
        );
      })}
    </FieldSet>
  );
}

function EditReportCheck({ name, observation }: { name: ReportCheck; observation?: ReportObservation }) {
  const label = reportChecks[name];
  const [status, setStatus] = useState(observation?.status ?? "");
  const multiplayer = name === "online" || name === "local";
  const [attempted, setAttempted] = useState(
    observation?.attempted === undefined ? "" : observation.attempted ? "yes" : "no",
  );
  const [played, setPlayed] = useState(observation?.played === undefined ? "" : observation.played ? "yes" : "no");
  const problemCodes = reportProblemOptions[name as keyof typeof reportProblemOptions];
  const problemLabels: Record<string, string> = reportProblems[name as keyof typeof reportProblems] ?? {};
  const problemChoices = Object.fromEntries((problemCodes ?? []).map((code) => [code, problemLabels[code] ?? code]));
  return (
    <div className="grid gap-3">
      {multiplayer && (
        <div className={twoColumnFormClassName}>
          <Select
            name={`attempted-${name}`}
            label={`Tried ${label.toLowerCase()}?`}
            value={attempted}
            options={testAnswers}
            onChange={({ value }) => setAttempted(value)}
          />
          {attempted === "yes" && (
            <Select
              name={`played-${name}`}
              label={`Could you play ${label.toLowerCase()}?`}
              value={played}
              options={testAnswers}
              onChange={({ value }) => setPlayed(value)}
            />
          )}
          {attempted === "yes" && played === "yes" && (
            <Select
              name={`appraisal-${name}`}
              label={`${label} rating`}
              value={observation?.appraisal}
              options={{ "": "Not recorded", ...reportAppraisals }}
            />
          )}
        </div>
      )}
      <div className={twoColumnFormClassName}>
        {(!multiplayer || !attempted) && (
          <Select
            label={label}
            name={`check-${name}`}
            value={status}
            onChange={({ value }) => setStatus(value)}
            options={checkResults}
          />
        )}
        <Field label={`${label} notes`} name={`note-${name}`} defaultValue={observation?.note} maxLength={600} />
      </div>
      {status === "issue" && problemCodes && (
        <ReportOptions
          name={`problem-${name}`}
          label={`${label} problems`}
          options={problemChoices}
          values={observation?.problems}
        />
      )}
    </div>
  );
}

export function ReportForm({
  game,
  draft,
  onSaved,
  returnTo,
}: {
  game: Game;
  draft?: Report;
  onSaved: () => void;
  returnTo: string;
}) {
  const edit = Boolean(draft);
  const result = useResource<ProfileData>("/api/profile");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [updatedDevices, setUpdatedDevices] = useState<Device[] | null>(null);
  const [selectedDevice, setSelectedDevice] = useState("");
  const devices = (updatedDevices ?? result.data?.devices ?? []).filter((device) =>
    Object.hasOwn(platforms, device.platform),
  );
  const selected = devices.find((device) => device.id === selectedDevice);
  const [step, setStep] = useState(0);
  const details: ReportDetails = parseJsonObject<ReportDetails>(draft?.details) ?? {};
  const platform = selected?.platform ?? draft?.platform ?? "desktop";
  const checksForDevice = (Object.keys(reportChecks) as ReportCheck[]).filter(
    (key) => platform === "deck" || !deckChecks.has(key),
  );
  const choices = (value: Record<string, string>) =>
    Object.fromEntries(Object.entries(value).filter(([key]) => key !== "unknown"));
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setError("");
    const fields = new FormData(event.currentTarget);
    const data = Object.fromEntries(fields);
    const checks = Object.fromEntries(
      checksForDevice.flatMap((key): [ReportCheck, ReportObservation][] => {
        const previous = details.checks?.[key];
        const attempted = formAnswer(fields.get(`attempted-${key}`));
        const played = attempted === true ? formAnswer(fields.get(`played-${key}`)) : undefined;
        const appraisal = played === true
          ? formChoice(fields.get(`appraisal-${key}`), reportAppraisals)
          : attempted === undefined && previous?.attempted === undefined
            ? previous?.appraisal
            : undefined;
        const note = String(data[`note-${key}`] ?? "").trim() || undefined;
        let status: ReportObservation["status"];
        if (attempted === undefined) {
          const result = fields.get(`check-${key}`);
          if (result === "issue" || result === "ok") status = result;
        } else if (played === true) {
          status = appraisal === "weak" || appraisal === "awful" ? "issue" : "ok";
        } else if (played === false) {
          status = "issue";
        }
        const options: readonly string[] = reportProblemOptions[key as keyof typeof reportProblemOptions] ?? [];
        const problems = status === "issue"
          ? [
              ...(previous?.problems ?? []).filter((problem) => !options.includes(problem)),
              ...fields.getAll(`problem-${key}`).map(String),
            ]
          : [];
        return status || note || attempted !== undefined || appraisal
          ? [[key, { status, note, attempted, played, appraisal, problems: problems.length ? problems : undefined }]]
          : [];
      }),
    );
    const verdict = formChoice(fields.get("verdict"), reportVerdicts);
    const outOfBox = formChoice(fields.get("outOfBox"), reportOutOfBoxResults);
    const failed = [checks.install, checks.launch, checks.gameplay].some((check) => check?.status === "issue");
    const usedTweaks = Boolean(
      String(data.launchOptions ?? "").replace(/%command%/gi, "").trim() ||
      details.customizationMethods?.length ||
      data.runner === "ge" ||
      data.runner === "custom",
    );
    const outcome = (failed ? "blocked" : reportOutcomeFromVerdict(verdict, outOfBox, usedTweaks)) ?? data.outcome;
    const batteryChanged = platform === "deck" ? formAnswer(fields.get("batteryChanged")) : undefined;
    const controlCustomizations = fields.getAll("controlCustomizations").map(String);
    try {
      await mutate(
        draft ? `/api/reports/${draft.id}` : "/api/reports",
        {
          ...data,
          outcome,
          details: {
            ...details,
            headline: data.headline || undefined,
            tweaks: data.tweaks || undefined,
            kernel: data.kernel || undefined,
            gpuDriver: data.gpuDriver || undefined,
            playtimeHours: data.playtimeHours || undefined,
            verdict,
            outOfBox,
            controlLayout: data.controlLayout || undefined,
            controlChanges: data.controlChanges || undefined,
            controlCustomizations: controlCustomizations.length ? controlCustomizations : undefined,
            batteryChanged,
            batteryTuningNotes: batteryChanged === true ? data.batteryTuningNotes || undefined : undefined,
            checks,
          },
        },
        edit ? "PUT" : "POST",
      );
      onSaved();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setPending(false);
    }
  }
  const today = new Date().toISOString().slice(0, 10);
  if (result.error instanceof RequestError && result.error.status === 401)
    return (
      <a className={filledActionLinkClassName} href={signIn(returnTo)}>
        Sign in with Steam
      </a>
    );
  if (!result.data) return <Loading error={result.error} />;
  if (result.data.user.reports_muted) return <Alert>Your account cannot submit or edit reports.</Alert>;
  return (
    <form className="grid gap-5" onSubmit={submit}>
      <input type="hidden" name="appId" value={String(game.app_id)} />
      <Stepper
        value={step + 1}
        onValueChange={(value) => {
          if (value - 1 < step) setStep(value - 1);
        }}
        indicators={{ completed: <CheckIcon className="size-3.5" /> }}
      >
        <StepperNav aria-label="Report steps">
          {["Device", "Setup", "Your report"].map((label, index) => (
            <StepperItem key={label} step={index + 1} disabled={index > step}>
              <StepperTrigger type="button">
                <StepperIndicator>{index + 1}</StepperIndicator>
                <StepperTitle>{label}</StepperTitle>
              </StepperTrigger>
              {index < 2 && <StepperSeparator />}
            </StepperItem>
          ))}
        </StepperNav>
        <StepperPanel className="pt-5">
          <StepperContent value={1} forceMount>
            <div className="grid gap-4">
              <div>
                <h3 className="font-semibold">Which device did you use?</h3>
                <p className="mt-1 text-sm text-muted-foreground">Choose a device saved to your profile.</p>
              </div>
              {devices.length > 0 ? (
                <div className="grid gap-2">
                  {devices.map((device) => (
                    <label
                      key={device.id}
                      className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3 has-checked:border-primary has-checked:bg-muted"
                    >
                      <input
                        className="mt-1 accent-primary"
                        type="radio"
                        name="deviceId"
                        value={device.id}
                        checked={selectedDevice === device.id}
                        onChange={() => setSelectedDevice(device.id)}
                      />
                      <span>
                        <strong className="block text-sm">{device.name}</strong>
                        <span className="text-sm text-muted-foreground">
                          {platforms[device.platform as keyof typeof platforms] ?? device.platform}
                          {device.gpu ? ` · ${device.gpu}` : ""}
                        </span>
                      </span>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">You haven’t added a device yet.</p>
              )}
              {edit && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="deviceId"
                    value=""
                    checked={!selectedDevice}
                    onChange={() => setSelectedDevice("")}
                  />{" "}
                  Keep this report’s existing hardware
                </label>
              )}
              <div>
                <AddDeviceDialog
                  onAdded={async () => {
                    const profile = await api<ProfileData>("/api/profile");
                    const previousIds = new Set(devices.map((device) => device.id));
                    setUpdatedDevices(profile.devices);
                    const added = profile.devices.find((device) => !previousIds.has(device.id));
                    if (added) setSelectedDevice(added.id);
                  }}
                />
              </div>
            </div>
          </StepperContent>
          <input type="hidden" name="platform" value={platform} />
          <StepperContent value={2} forceMount>
            <div className={twoColumnFormClassName}>
              <Select label="Compatibility tool" name="runner" value={draft?.runner} options={choices(runners)} />
              <Field
                label="Exact Proton version"
                name="protonVersion"
                defaultValue={draft?.proton_version ?? ""}
                maxLength={80}
              />
              <Field
                label="Game version"
                name="gameVersion"
                defaultValue={draft?.game_version ?? ""}
                maxLength={60}
              />
              <TestedDateField
                latest={today}
                value={draft ? new Date(draft.tested_at).toISOString().slice(0, 10) : today}
              />
              {edit ? (
                <input type="hidden" name="outcome" value={draft?.outcome ?? "unknown"} />
              ) : (
                <Select label="Outcome" name="outcome" options={choices(outcomes)} />
              )}
              <Field
                label="Typical FPS (optional)"
                name="fps"
                type="number"
                min={1}
                max={1000}
                defaultValue={draft?.fps ?? undefined}
              />
              {edit &&
                !selectedDevice &&
                (["distro", "gpu", "cpu", "ram"] as const).map((key) => (
                  <Field
                    key={key}
                    label={key === "distro" ? "Linux distribution" : key.toUpperCase()}
                    name={key}
                    defaultValue={draft?.[key] ?? ""}
                  />
                ))}
              <Field label="GPU driver" name="gpuDriver" defaultValue={details.gpuDriver ?? ""} maxLength={120} />
              <Field label="Kernel" name="kernel" defaultValue={details.kernel ?? ""} maxLength={100} />
              <Field
                label="Total game playtime (hours)"
                name="playtimeHours"
                type="number"
                min={0}
                step={0.1}
                defaultValue={details.playtimeHours ?? undefined}
              />
            </div>
          </StepperContent>
          <StepperContent value={3} forceMount>
            <div className="grid gap-4">
              <Field
                label="Report title (optional)"
                name="headline"
                defaultValue={details.headline ?? ""}
                maxLength={120}
              />
              <label className={fieldLabelClassName} htmlFor="report-notes">
                <span>What worked or failed?</span>
                <Textarea
                  id="report-notes"
                  className={textareaClassName}
                  name="notes"
                  defaultValue={draft?.notes ?? ""}
                  rows={6}
                  minLength={10}
                  maxLength={3000}
                  required
                />
                <span className="text-xs font-normal text-muted-foreground">
                  Markdown is supported: use links, lists, bold text, and code blocks.
                </span>
              </label>
              <Field
                label="Launch options (optional)"
                name="launchOptions"
                defaultValue={draft?.launch_options ?? ""}
                maxLength={500}
              />
              <label className={fieldLabelClassName} htmlFor="report-tweaks">
                <span>Settings and tweaks (optional)</span>
                <Textarea
                  id="report-tweaks"
                  className={textareaClassName}
                  name="tweaks"
                  defaultValue={details.tweaks ?? ""}
                  rows={3}
                  maxLength={1200}
                />
              </label>
              <div className={twoColumnFormClassName}>
                <Select
                  label="Playable as tested?"
                  name="verdict"
                  value={details.verdict}
                  options={{ "": "Not recorded", ...reportVerdicts }}
                />
                <Select
                  label="Result without tweaks"
                  name="outOfBox"
                  value={details.outOfBox}
                  options={{ "": "Not recorded", ...reportOutOfBoxResults }}
                />
              </div>
              <Disclosure
                className="mt-[13px] border-border bg-transparent"
                title="Individual test results"
                defaultOpen={Boolean(details.checks)}
              >
                <div className="grid gap-[13px]">
                  {checksForDevice.map((key) => (
                    <EditReportCheck key={key} name={key} observation={details.checks?.[key]} />
                  ))}
                </div>
              </Disclosure>
              {platform === "deck" && (
                <Disclosure className="border-border bg-transparent" title="Steam Deck setup">
                  <div className="grid gap-4">
                    <Select
                      label="Control layout"
                      name="controlLayout"
                      value={details.controlLayout}
                      options={{ "": "Not recorded", ...reportControlLayouts }}
                    />
                    <ReportOptions
                      name="controlCustomizations"
                      label="Control customizations"
                      options={reportControlCustomizationOptions}
                      values={details.controlCustomizations}
                    />
                    <Field
                      label="Control notes"
                      name="controlChanges"
                      defaultValue={details.controlChanges}
                      maxLength={600}
                    />
                    <Select
                      label="Changed settings to improve battery life?"
                      name="batteryChanged"
                      value={details.batteryChanged === undefined ? "" : details.batteryChanged ? "yes" : "no"}
                      options={testAnswers}
                    />
                    <Field
                      label="Battery tuning notes"
                      name="batteryTuningNotes"
                      defaultValue={details.batteryTuningNotes}
                      maxLength={600}
                    />
                  </div>
                </Disclosure>
              )}
            </div>
          </StepperContent>
        </StepperPanel>
      </Stepper>
      {error && <Alert variant="destructive">{error}</Alert>}
      <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
        {step > 0 ? (
          <Button type="button" variant="outline" onClick={() => setStep(step - 1)}>
            Back
          </Button>
        ) : (
          <span />
        )}
        {step < 2 ? (
          <Button
            type="button"
            onClick={(event) => {
              if (step === 0 && !edit && !selectedDevice) {
                setError("Choose a device or add one before continuing.");
                return;
              }
              const fields = event.currentTarget.form?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
                "input, textarea",
              );
              for (const field of fields ?? []) {
                if (!field.closest("[hidden]") && !field.reportValidity()) return;
              }
              setError("");
              setStep(step + 1);
            }}
          >
            Continue
          </Button>
        ) : (
          <PendingButton type="submit" className={primaryButtonClassName} loading={pending}>
            {edit ? "Save changes" : "Submit report"}
          </PendingButton>
        )}
      </div>
    </form>
  );
}
