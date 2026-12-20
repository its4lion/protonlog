import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { ChevronDownIcon } from "lucide-react";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@protonlog/ui/components/collapsible";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@protonlog/ui/components/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@protonlog/ui/components/table";
import { Alert } from "@protonlog/ui/components/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@protonlog/ui/components/avatar";
import { Button } from "@protonlog/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@protonlog/ui/components/dialog";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@protonlog/ui/components/select";
import { Textarea } from "@protonlog/ui/components/textarea";
import { Tabs, TabsList, TabsTrigger } from "@protonlog/ui/components/tabs";
import { toast } from "@protonlog/ui/components/toast";
import { PageShell } from "../../components/page-shell";
import { usePageMeta } from "../../lib/seo";
import { useSession } from "../../lib/session";
import { PendingButton } from "../../components/widgets";
import { date, Loading, mutate, NavLink, permalink, type Report, useResource, useSearchParams } from "../../lib/api";
import { Pagination } from "../catalog/catalog";
import { ReportCard } from "../game/game";

type Flag = {
  id: string;
  reason: string;
  detail: string;
  created_at: number;
  user_id: string | null;
  user_name: string | null;
  user_avatar: string | null;
  user_steam_id: string | null;
  redacted?: boolean;
};
type QueueReport = Report & {
  title: string;
  visibility: string;
  flags: string;
  author_id: string | null;
  deleted_at: number | null;
  delete_expires_at: number | null;
  delete_reason: string | null;
  deleted_by: string | null;
};
type Queue = {
  items: QueueReport[];
  counts: { total: number; flagged: number };
  page: number;
  pageSize: number;
  total: number;
};
type Decision = "dismiss" | "delete" | "restore" | "permanent";
type ContributorContext = {
  account: { avatar: string | null; created_at: number; reports_muted: number | null; reports_mute_expires_at: number | null; banned: number | null; ban_expires: number | null };
  report_count: number;
  flag_count: number;
  reports: { id: string; short_id: string | null; app_id: number; title: string; visibility: string; tested_at: number }[];
  history: { id: string; action: string; reason: string | null; created_at: number }[];
};
const reasons: Record<string, string> = {
  spam: "Spam",
  harassment: "Harassment",
  privacy: "Personal information",
  "wrong-game": "Wrong game or configuration",
  other: "Other",
};

function readFlags(raw: string): Flag[] {
  try {
    const value: unknown = JSON.parse(raw);
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

export function Moderation() {
  usePageMeta({
    title: "Moderation",
    description: "Review flagged and removed ProtonLog reports.",
    noindex: true,
  });
  const query = useSearchParams();
  const navigate = useNavigate();
  const requestedView = query.get("view") ?? "all";
  const view = ["all", "flagged", "deleted"].includes(requestedView) ? requestedView : "all";
  const [refresh, setRefresh] = useState(0);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [pendingDecision, setPendingDecision] = useState<Decision | null>(null);
  const [error, setError] = useState("");
  const [deleteReason, setDeleteReason] = useState("");
  const [selected, setSelected] = useState<QueueReport | null>(null);
  const [deleting, setDeleting] = useState<QueueReport | null>(null);
  const apiQuery = new URLSearchParams(query);
  const resource = useResource<Queue>(`/api/moderation?${apiQuery}`, refresh, true);
  const queue = resource.data;
  const session = useSession();
  const contributor = useResource<ContributorContext>(selected?.author_steam_id ? `/api/moderation/accounts/${encodeURIComponent(selected.author_steam_id)}` : null);
  async function decide(report: QueueReport, decision: Decision) {
    setPendingId(report.id);
    setPendingDecision(decision);
    setError("");
    try {
      await mutate(`/api/moderation/${encodeURIComponent(report.id)}`, {
        decision,
        ...(decision === "delete" ? { reason: deleteReason } : {}),
      });
      setDeleting(null);
      setSelected(null);
      setDeleteReason("");
      const currentPage = Number(query.get("page")) || 1;
      if (currentPage > 1 && queue?.items.length === 1) {
        const next = new URLSearchParams(query);
        if (currentPage === 2) next.delete("page");
        else next.set("page", String(currentPage - 1));
        void navigate({ to: "/moderation", search: Object.fromEntries(next), resetScroll: false });
      }
      setRefresh((value) => value + 1);
      toast.add({
        title:
          decision === "delete"
            ? "Report removed for 30 days"
            : decision === "restore"
              ? "Report restored"
              : decision === "permanent"
                ? "Report permanently deleted"
                : "Flags dismissed",
        type: "success",
      });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setPendingId(null);
      setPendingDecision(null);
    }
  }
  function changeView(value: string | null) {
    if (!value) return;
    setSelected(null);
    const next = new URLSearchParams(query);
    if (value === "all") next.delete("view");
    else next.set("view", value);
    next.delete("page");
    void navigate({ to: "/moderation", search: Object.fromEntries(next), resetScroll: false });
  }
  function changeFilter(key: string, value: string | null) {
    if (!value) return;
    const next = new URLSearchParams(query);
    if (value === "all" || (key === "sort" && value === "oldest")) next.delete(key);
    else next.set(key, value);
    next.delete("page");
    void navigate({ to: "/moderation", search: Object.fromEntries(next), resetScroll: false });
  }
  const columns: ColumnDef<QueueReport>[] = [
    {
      id: "game",
      header: "Game / contributor",
      cell: ({ row }) => {
        const report = row.original;
        return (
          <div className="min-w-0">
            <Button
              variant="link"
              className="h-auto max-w-full justify-start p-0 text-left font-medium whitespace-normal"
              onClick={() => {
                setError("");
                setSelected(report);
              }}
            >
              {report.title}
            </Button>
            <div className="mt-1 flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              <Avatar className="size-5">{report.author_avatar && <AvatarImage src={report.author_avatar} alt="" />}<AvatarFallback>{report.author_name?.charAt(0).toUpperCase() || "?"}</AvatarFallback></Avatar>
              <span className="truncate">{report.author_name ?? (report.source === "protondb" ? "ProtonDB contributor" : "ProtonLog contributor")}</span>
            </div>
            <p className="mt-1 text-xs text-muted-foreground sm:hidden">
              {view === "deleted"
                ? report.delete_reason || "Deleted"
                : readFlags(report.flags)
                    .map((flag) => reasons[flag.reason] ?? flag.reason)
                    .filter((value, index, values) => values.indexOf(value) === index)
                    .join(", ") || "Deleted"}
            </p>
          </div>
        );
      },
    },
    {
      id: "reason",
      header: view === "deleted" ? "Deletion reason" : "Flag reason",
      cell: ({ row }) => {
        const flags = readFlags(row.original.flags);
        if (view === "deleted")
          return <span className="text-muted-foreground">{row.original.delete_reason || "—"}</span>;
        return (
          <span className="text-muted-foreground">
            {flags.length
              ? [...new Set(flags.map((flag) => reasons[flag.reason] ?? flag.reason))].join(", ")
              : "—"}
          </span>
        );
      },
    },
    { id: "flags", header: "Flags", cell: ({ row }) => readFlags(row.original.flags).length },
    {
      id: "date",
      header: view === "deleted" ? "Delete after" : "Oldest flag",
      cell: ({ row }) => {
        if (view === "deleted")
          return row.original.delete_expires_at
            ? new Date(row.original.delete_expires_at).toLocaleDateString()
            : "—";
        const times = readFlags(row.original.flags)
          .map((flag) => flag.created_at)
          .filter((value) => Number.isFinite(value));
        return times.length ? new Date(Math.min(...times)).toLocaleDateString() : "—";
      },
    },
    {
      id: "action",
      header: () => <span className="sr-only">Review</span>,
      cell: ({ row }) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setError("");
            setSelected(row.original);
          }}
          aria-label={`Review report for ${row.original.title}`}
        >
          Review
        </Button>
      ),
    },
  ];
  const table = useReactTable({ data: queue?.items ?? [], columns, getCoreRowModel: getCoreRowModel() });
  const selectedFlags = selected ? readFlags(selected.flags) : [];
  let hardware: [string, string][] = [];
  if (selected) {
    let details: { kernel?: string; gpuDriver?: string } = {};
    try {
      details = JSON.parse(selected.details ?? "null") ?? {};
    } catch {
      /* Keep the rest of the report available. */
    }
    hardware = Object.entries({
      Distro: selected.distro,
      Kernel: details.kernel,
      GPU: selected.gpu,
      "GPU driver": details.gpuDriver,
      CPU: selected.cpu,
      RAM: selected.ram,
    }).filter((entry): entry is [string, string] => Boolean(entry[1]));
  }
  const pages = Math.max(1, Math.ceil((queue?.total ?? 0) / 10));
  return (
    <PageShell className="flex flex-col py-0 sm:py-0">
      <div className="-mx-4 -mt-4 flex flex-1 flex-col md:-mx-6 md:-mt-6">
        <h1 className="sr-only">Moderation</h1>
        <div className="flex overflow-x-auto border-b border-border">
          <Tabs value={view} onValueChange={changeView} className="min-w-0 flex-1">
            <TabsList
              aria-label="Moderation queue views"
              variant="line"
              className="!h-12 w-full min-w-max justify-start gap-0 p-0"
            >
              <TabsTrigger
                value="all"
                className="h-full min-w-max flex-1 rounded-none px-4 text-sm after:!bottom-0"
              >
                All{queue && <span className="ml-1 tabular-nums text-muted-foreground">{queue.counts.total}</span>}
              </TabsTrigger>
              <TabsTrigger
                value="flagged"
                className="h-full min-w-max flex-1 rounded-none px-4 text-sm after:!bottom-0"
              >
                Flagged
                {queue && <span className="ml-1 tabular-nums text-muted-foreground">{queue.counts.flagged}</span>}
              </TabsTrigger>
              <TabsTrigger
                value="deleted"
                className="h-full min-w-max flex-1 rounded-none px-4 text-sm after:!bottom-0"
              >
                Deleted
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <Button
            variant="ghost"
            nativeButton={false}
            render={<NavLink href="/moderation/history" />}
            className="h-12 min-w-max rounded-none border-l border-border px-4 text-sm"
          >
            History
          </Button>
        </div>
        {view !== "deleted" && (
          <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 md:px-6">
            <span className="text-xs text-muted-foreground">
              {queue ? `${queue.total.toLocaleString()} matching reports` : "Reports"}
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ["reason", "Flag reason", [["all", "All reasons"], ...Object.entries(reasons)]],
                  [
                    "age",
                    "Flag age",
                    [
                      ["all", "Any age"],
                      ["day", "Past day"],
                      ["week", "Past week"],
                      ["month", "Past month"],
                    ],
                  ],
                  [
                    "sort",
                    "Sort reports",
                    [
                      ["oldest", "Oldest first"],
                      ["newest", "Newest first"],
                      ["most-flags", "Most flags"],
                    ],
                  ],
                ] as [string, string, string[][]][]
              ).map(([key, label, options]) => (
                <Select
                  key={key}
                  items={options.map(([value, label]) => ({ value, label }))}
                  value={query.get(key) ?? (key === "sort" ? "oldest" : "all")}
                  onValueChange={(value) => changeFilter(key, value)}
                >
                  <SelectTrigger aria-label={label} className="h-9 min-w-36">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {options.map(([value, text]) => (
                        <SelectItem key={value} value={value}>
                          {text}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              ))}
            </div>
          </div>
        )}
        {error && !deleting && (
          <div className="px-4 pt-4 md:px-6">
            <Alert variant="destructive">{error}</Alert>
          </div>
        )}
        <div className="flex flex-1 flex-col" aria-busy={resource.isPending || undefined}>
          {resource.error ? (
            <div className="p-4 md:p-6">
              <Alert variant="destructive">{resource.error.message}</Alert>
            </div>
          ) : !queue ? (
            <div className="p-4 md:p-6">
              <Loading variant="reports" />
            </div>
          ) : (
            <>
              {queue.items.length ? (
                <Table className="table-fixed">
                  <TableHeader>
                    {table.getHeaderGroups().map((group) => (
                      <TableRow key={group.id}>
                        {group.headers.map((header) => (
                          <TableHead
                            key={header.id}
                            className={
                              header.column.id === "game"
                                ? "w-[45%] pl-4 md:pl-6"
                                : header.column.id === "reason"
                                  ? "hidden w-[23%] sm:table-cell"
                                  : header.column.id === "flags"
                                    ? "hidden w-[8%] sm:table-cell"
                                    : header.column.id === "date"
                                      ? "hidden w-[16%] md:table-cell"
                                      : "w-20 text-right"
                            }
                          >
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </TableHead>
                        ))}
                      </TableRow>
                    ))}
                  </TableHeader>
                  <TableBody>
                    {table.getRowModel().rows.map((row) => (
                      <TableRow key={row.id}>
                        {row.getVisibleCells().map((cell) => (
                          <TableCell
                            key={cell.id}
                            className={
                              cell.column.id === "game"
                                ? "min-w-0 whitespace-normal py-3 pl-4 md:pl-6"
                                : cell.column.id === "reason"
                                  ? "hidden whitespace-normal sm:table-cell"
                                  : cell.column.id === "flags"
                                    ? "hidden sm:table-cell"
                                    : cell.column.id === "date"
                                      ? "hidden md:table-cell"
                                      : "text-right"
                            }
                          >
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <div className="px-4 py-12 text-center md:px-6">
                  <p className="font-medium">
                    {view === "pending"
                      ? "No pending reports"
                      : view === "flagged"
                        ? "No flagged reports"
                        : view === "deleted"
                          ? "No deleted reports"
                          : "The queue is clear"}
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {view === "all"
                      ? "Reports needing attention will appear here."
                      : "There are no reports in this view."}
                  </p>
                </div>
              )}
              <div className="sticky bottom-0 mt-auto bg-background/95 backdrop-blur">
                <Pagination
                  path="/moderation"
                  query={query}
                  totalPages={pages}
                  pending={resource.isPending}
                  alwaysShow
                  label="Moderation pagination"
                  className="!my-0 border-t border-border py-2"
                />
              </div>
            </>
          )}
        </div>
        <Sheet
          open={Boolean(selected)}
          onOpenChange={(open) => {
            if (!open && !pendingId && !deleting) {
              setSelected(null);
              setError("");
            }
          }}
        >
          <SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
            {selected && (
              <>
                <SheetHeader className="border-b border-border pr-12">
                  <SheetTitle className="text-base">Review report</SheetTitle>
                  <SheetDescription>
                    <NavLink href={`/games/${selected.app_id}`} className="underline underline-offset-4 hover:text-foreground">{selected.title}</NavLink>
                    {selected.visibility === "hidden"
                      ? " (Deleted)"
                      : selected.visibility === "author-deleted"
                        ? " (Author deleted)"
                        : ""}
                  </SheetDescription>
                </SheetHeader>
                <div className="min-h-0 flex-1 overflow-y-auto p-4 text-sm sm:p-6">
                  {selected.visibility === "author-deleted" && (
                    <p className="mb-5 rounded-md border border-border bg-muted/40 p-3 text-xs text-muted-foreground">
                      The author deleted this report. It is hidden from the author and the public, but the
                      report data and its flags are kept for moderation.
                    </p>
                  )}
                  {view === "deleted" && (
                    <section aria-label="Deletion details" className="mb-5 grid gap-2 border-b border-border pb-4">
                      <h3 className="font-semibold">Deletion details</h3>
                      <p>
                        <span className="text-muted-foreground">Reason: </span>
                        {selected.delete_reason || "Not recorded"}
                      </p>
                      <p className="text-muted-foreground">
                        Deleted by {selected.deleted_by || "Former moderator"}
                        {selected.deleted_at ? `, ${new Date(selected.deleted_at).toLocaleString()}` : ""}
                      </p>
                      {selected.delete_expires_at && (
                        <p className="text-muted-foreground">
                          Permanently deleted after {new Date(selected.delete_expires_at).toLocaleString()}
                        </p>
                      )}
                    </section>
                  )}
                  <section aria-label="Contributor" className="mb-5 grid gap-3 border-b border-border pb-4">
                    <div className="flex items-center gap-3">
                      <Avatar className="size-12">{selected.author_avatar && <AvatarImage src={selected.author_avatar} alt="" />}<AvatarFallback>{selected.author_name?.charAt(0).toUpperCase() || "?"}</AvatarFallback></Avatar>
                      <div className="min-w-0">
                        <p className="text-xs text-muted-foreground">Contributor</p>
                        {selected.author_steam_id ? <NavLink className="break-words font-semibold underline-offset-4 hover:underline" href={`/contributors/${encodeURIComponent(selected.author_steam_id)}`}>{selected.author_name || "ProtonLog contributor"}</NavLink> : <p className="font-semibold">{selected.author_name ?? (selected.source === "protondb" ? "ProtonDB contributor" : "ProtonLog contributor")}</p>}
                      </div>
                    </div>
                    {selected.author_id && contributor.data && <>
                      <p className="text-xs text-muted-foreground">{contributor.data.report_count.toLocaleString()} retained reports, {contributor.data.flag_count.toLocaleString()} flags on retained reports, joined {date(contributor.data.account.created_at)}</p>
                      {Boolean(contributor.data.account.banned && (!contributor.data.account.ban_expires || contributor.data.account.ban_expires > Date.now())) && <p className="text-xs font-medium text-destructive">Account banned</p>}
                      {Boolean(contributor.data.account.reports_muted && (!contributor.data.account.reports_mute_expires_at || contributor.data.account.reports_mute_expires_at > Date.now())) && <p className="text-xs font-medium text-destructive">Reports muted{contributor.data.account.reports_mute_expires_at ? ` until ${date(contributor.data.account.reports_mute_expires_at)}` : " indefinitely"}</p>}
                      {contributor.data.reports.some((report) => report.id !== selected.id) && <div><p className="text-xs font-medium">Recent reports</p><ul className="mt-1 divide-y divide-border">{contributor.data.reports.filter((report) => report.id !== selected.id).slice(0, 3).map((report) => <li key={report.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs">{report.visibility === "public" && report.short_id ? <NavLink className="font-medium underline-offset-4 hover:underline" href={permalink(report.app_id, report.short_id)}>{report.title}</NavLink> : <span className="font-medium">{report.title} (Removed)</span>}<time className="text-muted-foreground">{date(report.tested_at)}</time></li>)}</ul></div>}
                      {contributor.data.history.length > 0 && <p className="text-xs text-muted-foreground">Latest moderation action: {contributor.data.history[0].action.replaceAll("-", " ")}, {date(contributor.data.history[0].created_at)}</p>}
                    </>}
                    {selected.author_id && contributor.isPending && <p role="status" className="text-xs text-muted-foreground">Loading contributor details…</p>}
                    {selected.author_id && contributor.error && <p role="status" className="text-xs text-muted-foreground">Couldn’t load contributor details.</p>}
                    {!selected.author_id && <p className="text-xs text-muted-foreground">Contributor account details are unavailable for this report.</p>}
                    <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs">
                      {selected.author_steam_id && <NavLink href={`/contributors/${encodeURIComponent(selected.author_steam_id)}`} className="underline">Public profile</NavLink>}
                      {selected.author_steam_id && <NavLink href={`/admin/${encodeURIComponent(selected.author_steam_id)}`} className="underline">Moderation profile and history</NavLink>}
                    </div>
                  </section>
                  <ol aria-label={`Report for ${selected.title}`}>
                    <ReportCard report={selected} preview embedded hideHardware hideAuthor />
                  </ol>
                  {hardware.length > 0 && (
                    <Collapsible className="mt-4 border-t border-border pt-3">
                      <CollapsibleTrigger className="flex min-h-11 w-full items-center justify-between text-left font-medium">
                        Hardware <ChevronDownIcon className="size-4" />
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <dl className="grid grid-cols-1 gap-3 pb-3 text-sm sm:grid-cols-2">
                          {hardware.map(([label, value]) => (
                            <div key={label} className="min-w-0 break-words">
                              <dt className="text-muted-foreground">{label}</dt>
                              <dd>{value}</dd>
                            </div>
                          ))}
                        </dl>
                      </CollapsibleContent>
                    </Collapsible>
                  )}
                  {selectedFlags.length > 0 && (
                    <Collapsible key={selected.id} className="mt-4 border-t border-border">
                      <CollapsibleTrigger className="flex min-h-11 w-full items-center justify-between gap-3 text-left font-medium">
                        Flags ({selectedFlags.length})<ChevronDownIcon className="size-4" aria-hidden="true" />
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <ul className="divide-y divide-border pb-2">
                          {selectedFlags.map((flag) => (
                            <li key={flag.id} className="grid gap-2 py-3">
                              <div className="flex flex-wrap items-center justify-between gap-3">
                                <div className="flex min-w-0 items-center gap-2">
                                  <Avatar className="size-8">{!flag.redacted && flag.user_avatar && <AvatarImage src={flag.user_avatar} alt="" />}<AvatarFallback>{flag.redacted ? "?" : flag.user_name?.charAt(0).toUpperCase() || "?"}</AvatarFallback></Avatar>
                                  <div className="min-w-0"><p className="break-words font-medium">{flag.redacted ? "Identity hidden" : flag.user_name || "Unknown user"}</p><time className="text-xs text-muted-foreground">{new Date(flag.created_at).toLocaleString()}</time></div>
                                </div>
                                <div className="flex flex-wrap gap-2">
                                  {flag.user_steam_id && <Button nativeButton={false} variant="outline" size="sm" render={<NavLink href={`/contributors/${encodeURIComponent(flag.user_steam_id)}`} />}>Public profile</Button>}
                                  {flag.user_steam_id && <Button nativeButton={false} variant="ghost" size="sm" render={<NavLink href={`/admin/${encodeURIComponent(flag.user_steam_id)}`} />}>Moderation profile</Button>}
                                </div>
                              </div>
                              <p><span className="text-muted-foreground">Reason: </span>{reasons[flag.reason] ?? flag.reason}</p>
                              {flag.detail && <p className="break-words">{flag.detail}</p>}
                            </li>
                          ))}
                        </ul>
                      </CollapsibleContent>
                    </Collapsible>
                  )}
                  {error && !deleting && (
                    <Alert variant="destructive" className="mt-4">
                      {error}
                    </Alert>
                  )}
                </div>
                <div className="flex flex-wrap justify-end gap-2 border-t border-border p-4 sm:px-6">
                  {view === "deleted" && (
                    <PendingButton
                      variant="outline"
                      loading={pendingId === selected.id && pendingDecision === "restore"}
                      disabled={resource.isPending || Boolean(pendingId)}
                      onClick={() => void decide(selected, "restore")}
                    >
                      Restore
                    </PendingButton>
                  )}
                  {view !== "deleted" && selectedFlags.length > 0 && (
                    <PendingButton
                      variant="outline"
                      loading={pendingId === selected.id && pendingDecision === "dismiss"}
                      disabled={resource.isPending || Boolean(pendingId)}
                      onClick={() => void decide(selected, "dismiss")}
                    >
                      Dismiss flags
                    </PendingButton>
                  )}
                  {(view !== "deleted" || session.data?.role === "admin") && (
                    <Button
                      variant="destructive"
                      disabled={resource.isPending || Boolean(pendingId)}
                      onClick={() => {
                        setDeleteReason("");
                        setError("");
                        setDeleting(selected);
                      }}
                    >
                      {view === "deleted" ? "Delete permanently" : "Delete report"}
                    </Button>
                  )}
                </div>
              </>
            )}
          </SheetContent>
        </Sheet>
        <Dialog
          open={Boolean(deleting)}
          onOpenChange={(open) => {
            if (!open && !pendingId) {
              setDeleting(null);
              setError("");
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>
                {view === "deleted" ? "Permanently delete this report?" : "Delete this report?"}
              </DialogTitle>
              <DialogDescription>
                {view === "deleted"
                  ? "This cannot be undone."
                  : "The report disappears immediately and can be restored for 30 days."}
              </DialogDescription>
            </DialogHeader>
            {view !== "deleted" && (
              <label htmlFor="moderation-delete-reason" className="grid gap-2 text-sm">
                Reason for deletion
                <Textarea
                  id="moderation-delete-reason"
                  value={deleteReason}
                  maxLength={500}
                  onChange={(event) => setDeleteReason(event.target.value)}
                  placeholder="Explain why this report is being removed"
                />
              </label>
            )}
            {error && <Alert variant="destructive">{error}</Alert>}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={Boolean(pendingId)}
                onClick={() => setDeleting(null)}
              >
                Cancel
              </Button>
              <PendingButton
                type="button"
                variant="destructive"
                loading={Boolean(pendingId)}
                disabled={view !== "deleted" && !deleteReason.trim()}
                onClick={() => {
                  if (deleting) void decide(deleting, view === "deleted" ? "permanent" : "delete");
                }}
              >
                Delete report
              </PendingButton>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </PageShell>
  );
}
