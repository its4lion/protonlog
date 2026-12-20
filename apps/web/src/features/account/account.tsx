import { platforms, reportViews } from "@protonlog/catalog";
import { Alert } from "@protonlog/ui/components/alert";
import { Button } from "@protonlog/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@protonlog/ui/components/dialog";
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
import { useEffect, useId, useState } from "react";
import { fieldLabelClassName, filledActionLinkClassName, recordListClassName } from "../../components/app-styles";
import { PageShell } from "../../components/page-shell";
import { PendingButton } from "../../components/widgets";
import { toast } from "@protonlog/ui/components/toast";
import {
  setCommunityReportsOnly,
  Loading,
  mutate,
  type Report,
  RequestError,
  signIn,
  useResource,
  useSearchParams,
} from "../../lib/api";
import { Field, Select } from "../catalog/catalog";
import { usePageMeta } from "../../lib/seo";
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
              toast.add({ title: "Device added", type: "success" });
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

export function Settings() {
  usePageMeta({
    title: "Settings",
    description: "Manage your ProtonLog preferences and saved devices.",
    noindex: true,
  });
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
                        await action.run("/api/auth/update-user", {
                          preferredDevice: value === "all" ? null : value,
                        })
                      )
                        toast.add({ title: "Default report device updated", type: "success" });
                      else setPreferredDevice(user.preferred_device ?? "all");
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
                      if (await action.run("/api/auth/update-user", { reducedEffects: enabled }))
                        toast.add({
                          title: enabled ? "Visual effects reduced" : "Visual effects restored",
                          type: "success",
                        });
                      else setReducedEffects(Boolean(user.reduced_effects));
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

