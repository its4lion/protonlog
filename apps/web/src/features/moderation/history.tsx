import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { ArrowLeftIcon } from "lucide-react";
import { Alert } from "@protonlog/ui/components/alert";
import { Avatar, AvatarFallback, AvatarImage } from "@protonlog/ui/components/avatar";
import { Button } from "@protonlog/ui/components/button";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@protonlog/ui/components/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@protonlog/ui/components/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@protonlog/ui/components/table";
import { PageShell } from "../../components/page-shell";
import { Loading, NavLink, permalink, useResource, useSearchParams } from "../../lib/api";
import { usePageMeta } from "../../lib/seo";
import { Pagination, SearchBox } from "../catalog/catalog";

type Entry = {
  id: string; action: string; reason: string | null; actor_name: string | null; actor_id: string | null; actor_steam_id: string | null; actor_avatar: string | null;
  target_user_id: string | null; target_steam_id: string | null; target_name: string | null; target_avatar: string | null;
  report_id: string | null; report_short_id: string | null; report_source: string | null; report_visibility: string | null;
  flags_snapshot: string | null; retained_flags: string; app_id: number | null; game_title: string | null; created_at: number;
};
type History = { items: Entry[]; total: number; pageSize: number };
type Flag = { id: string; reason: string; detail: string; created_at: number; resolved_at?: number | null; user_id: string | null; user_steam_id: string | null; user_name: string | null; redacted?: boolean };
type Related = { items: { id: string; action: string; reason: string | null; created_at: number; actor_name: string | null }[] };
const actionLabels: Record<string, string> = {
  "report-delete": "Report deleted", "report-delete-pending": "Report deleted", "report-permanent": "Permanently deleted", "report-author-delete": "Author deleted",
  "report-restore": "Report restored", "report-dismiss": "Flags dismissed", "report-public": "Report published",
};
const flagReasons: Record<string, string> = { spam: "Spam", harassment: "Harassment", privacy: "Personal information", "wrong-game": "Wrong game or configuration", other: "Other" };
const filterOptions = {
  action: [["all", "All actions"], ["delete", "Deleted"], ["restore", "Restored"], ["dismiss", "Flags dismissed"], ["permanent", "Permanently deleted"], ["public", "Published"]],
  age: [["all", "Any time"], ["7", "Past 7 days"], ["30", "Past 30 days"], ["90", "Past 90 days"]],
  field: [["all", "Search all"], ["game", "Game"], ["moderator", "Moderator"], ["contributor", "Contributor"]],
} as const;

function Person({ name, avatar, id, fallback }: { name: string | null; avatar: string | null; id: string | null; fallback: string }) {
  return <div className="flex min-w-0 items-center gap-2"><Avatar className="size-7">{avatar && <AvatarImage src={avatar} alt="" />}<AvatarFallback>{name?.charAt(0).toUpperCase() || "?"}</AvatarFallback></Avatar>{id ? <NavLink href={`/admin/${encodeURIComponent(id)}`} className="min-w-0 break-words font-medium underline-offset-4 hover:underline">{name || fallback}</NavLink> : <span className="min-w-0 break-words text-muted-foreground">{name || fallback}</span>}</div>;
}
function parseFlags(raw: string | null): Flag[] {
  try { const parsed: unknown = JSON.parse(raw ?? "[]"); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}
function ActionDetails({ entry }: { entry: Entry }) {
  const related = useResource<Related>(`/api/moderation/history/${encodeURIComponent(entry.id)}/related`);
  const snapshotAvailable = entry.flags_snapshot !== null;
  const flags = parseFlags(snapshotAvailable ? entry.flags_snapshot : entry.retained_flags);
  const reportLink = entry.app_id && entry.report_visibility === "public" && entry.report_short_id ? permalink(entry.app_id, entry.report_short_id) : null;
  return <>
    <SheetHeader className="border-b border-border pr-12"><SheetTitle className="text-base">{actionLabels[entry.action] ?? entry.action.replaceAll("-", " ")}</SheetTitle><SheetDescription>{entry.game_title ?? (entry.app_id ? `Steam App ${entry.app_id}` : "Unknown game")}</SheetDescription></SheetHeader>
    <div className="min-h-0 flex-1 overflow-y-auto text-sm">
      <section className="grid gap-3 border-b border-border px-4 py-5 sm:px-6"><h3 className="font-semibold">Decision</h3><dl className="grid gap-4 sm:grid-cols-2"><div><dt className="text-xs text-muted-foreground">Moderator</dt><dd className="mt-1"><Person name={entry.actor_name} avatar={entry.actor_avatar} id={entry.actor_steam_id} fallback="Former moderator" /></dd></div><div><dt className="text-xs text-muted-foreground">Date</dt><dd className="mt-1 tabular-nums">{new Date(entry.created_at).toLocaleString()}</dd></div><div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">Reason</dt><dd className="mt-1 break-words">{entry.reason || "Not recorded"}</dd></div></dl></section>
      <section className="grid gap-3 border-b border-border px-4 py-5 sm:px-6"><h3 className="font-semibold">Report</h3><div><p className="text-xs text-muted-foreground">Contributor</p><div className="mt-1"><Person name={entry.target_name} avatar={entry.target_avatar} id={entry.target_steam_id} fallback={entry.report_source === "protondb" ? "ProtonDB contributor" : "Unknown contributor"} /></div></div><div className="flex flex-wrap items-center gap-x-4 gap-y-2">{reportLink ? <NavLink href={reportLink} className="underline underline-offset-4">View report</NavLink> : <p className="text-xs text-muted-foreground">{entry.report_visibility === "hidden" ? "Report is removed from public view." : "Report is no longer available."}</p>}{entry.app_id && <NavLink href={`/games/${entry.app_id}`} className="underline underline-offset-4">View game</NavLink>}</div></section>
      <section className="grid gap-3 border-b border-border px-4 py-5 sm:px-6"><h3 className="font-semibold">{snapshotAvailable ? "Flags considered" : "Current retained flags"}</h3>{!snapshotAvailable && <p className="text-xs text-muted-foreground">This older action has no saved flag snapshot. These flags are current and may have changed.</p>}{flags.length ? <ul className="divide-y divide-border">{flags.map((flag) => <li key={flag.id} className="grid gap-1 py-3"><p className="font-medium">{flagReasons[flag.reason] ?? flag.reason}{!snapshotAvailable ? flag.resolved_at ? " (Resolved)" : " (Open)" : ""}</p><p className="text-xs text-muted-foreground">{flag.user_steam_id ? <NavLink href={`/admin/${encodeURIComponent(flag.user_steam_id)}`} className="underline">{flag.user_name || "Contributor"}</NavLink> : flag.redacted ? "Identity hidden" : flag.user_name || "Unknown user"}, {new Date(flag.created_at).toLocaleString()}</p>{flag.detail && <p className="break-words">{flag.detail}</p>}</li>)}</ul> : <p className="text-xs text-muted-foreground">{snapshotAvailable ? "No open flags were recorded for this decision." : "No retained flags are available."}</p>}</section>
      <section className="grid gap-3 px-4 py-5 sm:px-6"><h3 className="font-semibold">Related actions</h3>{related.error ? <p className="text-xs text-muted-foreground">Couldn’t load related actions.</p> : !related.data ? <p role="status" className="text-xs text-muted-foreground">Loading related actions…</p> : related.data.items.length ? <ul className="divide-y divide-border">{related.data.items.map((item) => <li key={item.id} className="grid gap-1 py-3"><p className="font-medium">{actionLabels[item.action] ?? item.action.replaceAll("-", " ")}{item.id === entry.id ? " (This action)" : ""}</p><p className="text-xs text-muted-foreground">{item.actor_name || "Former moderator"}, {new Date(item.created_at).toLocaleString()}</p>{item.reason && <p className="break-words text-xs text-muted-foreground">{item.reason}</p>}</li>)}</ul> : <p className="text-xs text-muted-foreground">No related actions available.</p>}</section>
    </div>
  </>;
}

export function ModerationHistory() {
  usePageMeta({
    title: "Moderation history",
    description: "Review ProtonLog moderation actions.",
    noindex: true,
  });
  const query = useSearchParams();
  const navigate = useNavigate();
  const [selected, setSelected] = useState<Entry | null>(null);
  const result = useResource<History>(`/api/moderation/history?${query}`, 0, true);
  const pages = Math.max(1, Math.ceil((result.data?.total ?? 0) / (result.data?.pageSize ?? 10)));
  function changeFilter(key: string, value: string) {
    const next = new URLSearchParams(query);
    if (!value || value === "all") next.delete(key); else next.set(key, value);
    next.delete("page");
    void navigate({ to: "/moderation/history", search: Object.fromEntries(next), resetScroll: false });
  }
  return <PageShell className="flex flex-col py-0 sm:py-0"><div className="-mx-4 -mt-4 flex flex-1 flex-col md:-mx-6 md:-mt-6">
    <div className="flex min-h-12 items-center border-b border-border px-4 md:px-6"><Button variant="ghost" size="sm" nativeButton={false} render={<NavLink href="/moderation" />}><ArrowLeftIcon data-icon="inline-start" />Moderation</Button></div>
    <h1 className="sr-only">Moderation history</h1>
    <div className="border-b border-border"><SearchBox appearance="edge" initialQuery={query.get("q") ?? ""} catalogSuggestions={false} placeholder="Search history" ariaLabel="Search moderation history" onSearch={(value) => changeFilter("q", value)} /></div>
    <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 md:px-6">
      <span className="text-xs text-muted-foreground">{result.data ? `${result.data.total.toLocaleString()} matching actions` : "Actions"}</span>
      <div className="flex flex-wrap items-center gap-2">{(["field", "action", "age"] as const).map((key) => <Select key={key} items={filterOptions[key].map(([value, label]) => ({ value, label }))} value={query.get(key) ?? "all"} onValueChange={(value) => { if (value) changeFilter(key, value); }}><SelectTrigger aria-label={key === "field" ? "Search field" : key === "age" ? "Action date" : "Action"} className="h-9 min-w-32"><SelectValue /></SelectTrigger><SelectContent><SelectGroup>{filterOptions[key].map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}</SelectGroup></SelectContent></Select>)}</div>
    </div>
    <div className="flex flex-1 flex-col" aria-busy={result.isPending || undefined}>{result.error ? <div className="p-4"><Alert variant="destructive">{result.error.message}</Alert></div> : !result.data ? <div className="p-4"><Loading /></div> : <>
      {result.data.items.length ? <Table><TableHeader><TableRow><TableHead className="pl-4 md:pl-6">Action / game</TableHead><TableHead className="hidden sm:table-cell">Contributor</TableHead><TableHead className="hidden sm:table-cell">Moderator</TableHead><TableHead className="hidden md:table-cell">Date</TableHead><TableHead><span className="sr-only">Details</span></TableHead></TableRow></TableHeader><TableBody>{result.data.items.map((entry) => <TableRow key={entry.id} className="cursor-pointer" onClick={(event) => { if (!(event.target as HTMLElement).closest("a, button")) setSelected(entry); }}><TableCell className="min-w-0 whitespace-normal py-3 pl-4 md:pl-6"><button type="button" className="text-left font-medium underline-offset-4 hover:underline" onClick={() => setSelected(entry)}>{actionLabels[entry.action] ?? entry.action.replaceAll("-", " ")}</button><p className="mt-1 text-muted-foreground">{entry.game_title || (entry.app_id ? `Steam App ${entry.app_id}` : "Unknown game")}</p><div className="mt-2 grid gap-1 text-xs text-muted-foreground sm:hidden"><span>Contributor: {entry.target_name || "Unknown contributor"}</span><span>Moderator: {entry.actor_name || "Former moderator"}</span><time>{new Date(entry.created_at).toLocaleString()}</time></div></TableCell><TableCell className="hidden whitespace-normal sm:table-cell"><Person name={entry.target_name} avatar={entry.target_avatar} id={entry.target_steam_id} fallback={entry.report_source === "protondb" ? "ProtonDB contributor" : "Unknown contributor"} /></TableCell><TableCell className="hidden whitespace-normal sm:table-cell"><Person name={entry.actor_name} avatar={entry.actor_avatar} id={entry.actor_steam_id} fallback="Former moderator" /><span className="mt-1 block text-xs text-muted-foreground md:hidden">{new Date(entry.created_at).toLocaleString()}</span></TableCell><TableCell className="hidden text-muted-foreground md:table-cell">{new Date(entry.created_at).toLocaleString()}</TableCell><TableCell><Button variant="ghost" size="sm" onClick={() => setSelected(entry)} aria-label={`View ${actionLabels[entry.action] ?? "action"} details`}>View</Button></TableCell></TableRow>)}</TableBody></Table> : <p className="px-4 py-12 text-center text-muted-foreground">No matching history found.</p>}
      <div className="sticky bottom-0 mt-auto bg-background/95 backdrop-blur"><Pagination path="/moderation/history" query={query} totalPages={pages} pending={result.isPending} alwaysShow label="Moderation history pagination" className="!my-0 border-t border-border py-2" /></div>
    </>}</div>
    <Sheet open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelected(null); }}><SheetContent className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">{selected && <ActionDetails key={selected.id} entry={selected} />}</SheetContent></Sheet>
  </div></PageShell>;
}
