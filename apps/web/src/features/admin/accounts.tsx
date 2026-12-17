import { useCallback, useMemo, useState } from "react";
import { useNavigate, useParams } from "@tanstack/react-router";
import { flexRender, getCoreRowModel, useReactTable, type ColumnDef } from "@tanstack/react-table";
import { ArrowLeftIcon, ArrowUpDownIcon, MoreHorizontalIcon, XIcon } from "lucide-react";
import { Alert } from "@protonlog/ui/components/alert";
import { Badge } from "@protonlog/ui/components/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@protonlog/ui/components/avatar";
import { Button } from "@protonlog/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@protonlog/ui/components/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@protonlog/ui/components/dialog";
import { Input } from "@protonlog/ui/components/input";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@protonlog/ui/components/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@protonlog/ui/components/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@protonlog/ui/components/tabs";
import { toast } from "@protonlog/ui/components/toast";
import { PageShell } from "../../components/page-shell";
import { PendingButton } from "../../components/widgets";
import { date, Loading, mutate, NavLink, permalink, useResource, useSearchParams } from "../../lib/api";
import { usePageMeta } from "../../lib/seo";
import { Pagination, SearchBox } from "../catalog/catalog";

type Account = {
  id: string;
  steam_id: string;
  name: string;
  image: string | null;
  display_name: string | null;
  role: string;
  banned: number;
  ban_expires: number | null;
  ban_reason?: string | null;
  reports_muted: number | null;
  reports_mute_expires_at: number | null;
  created_at: number;
  can_manage: boolean;
  can_mute: boolean;
};
type AccountDetail = {
  account: Account;
  report_count: number;
  can_manage: boolean;
  can_change_role: boolean;
  can_mute: boolean;
  flag_count: number;
  history_count: number;
  page: number;
  pageSize: number;
  flags: { id: string; reason: string; detail: string; title: string; created_at: number; resolved_at: number | null }[];
  reports: { id: string; short_id: string | null; app_id: number; title: string; visibility: string; tested_at: number }[];
  history: {
    id: string;
    action: string;
    reason: string | null;
    actor_name: string | null;
    created_at: number;
    expires_at: number | null;
  }[];
};
type AccountsResult = {
  items: Account[];
  page: number;
  pageSize: number;
  total: number;
  stats: { total: number; banned: number; muted: number; moderators: number };
};
type Operation = "mute-reports" | "unmute-reports" | "ban" | "unban" | "revoke" | "set-role";
type SortKey = "name" | "role" | "status" | "joined";

function accountName(account: Account) {
  return account.display_name || account.name || account.steam_id;
}
function storedSteamImage(account: Account) {
  try {
    const url = new URL(account.image ?? "");
    return url.protocol === "https:" &&
      /(?:^|\.)(?:steamstatic\.com|steamcdn-a\.akamaihd\.net)$/.test(url.hostname)
      ? url.href
      : null;
  } catch {
    return null;
  }
}
function isBanned(account: Account) {
  return Boolean(account.banned && (!account.ban_expires || account.ban_expires > Date.now()));
}
function isMuted(account: Account) {
  return Boolean(
    account.reports_muted && (!account.reports_mute_expires_at || account.reports_mute_expires_at > Date.now()),
  );
}
function Status({ account }: { account: Account }) {
  const banned = isBanned(account);
  return (
    <div className="flex flex-wrap gap-1.5">
      {banned ? <Badge variant="destructive">Banned</Badge> : <Badge variant="outline">Active</Badge>}
      {isMuted(account) && <Badge variant="secondary">Reports muted</Badge>}
    </div>
  );
}

export function Accounts() {
  usePageMeta({
    title: "Accounts",
    description: "Manage ProtonLog accounts.",
    noindex: true,
  });
  const query = useSearchParams();
  const q = query.get("q") ?? "";
  const role = query.get("role") ?? "all";
  const status = query.get("status") ?? "all";
  const sort = query.get("sort") ?? "steam_id";
  const direction = query.get("direction") ?? "asc";
  const [refresh, setRefresh] = useState(0);
  const [target, setTarget] = useState<{ account: Account; operation: Operation } | null>(null);
  const navigate = useNavigate();
  const result = useResource<AccountsResult>(`/api/admin?${query}`, refresh, true);
  const rows = result.data?.items ?? [];
  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(query);
    if (!value || (key !== "q" && value === "all")) next.delete(key);
    else next.set(key, value);
    next.delete("page");
    void navigate({ to: "/admin", search: Object.fromEntries(next) });
  }
  const queryString = query.toString();
  const sortHeader = useCallback(
    (key: SortKey, label: string) => {
      return (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          title={key === "name" ? "Sort by saved account name" : undefined}
          onClick={() => {
            const next = new URLSearchParams(queryString);
            next.set("sort", key);
            next.set("direction", sort === key && direction === "asc" ? "desc" : "asc");
            next.delete("page");
            void navigate({ to: "/admin", search: Object.fromEntries(next) });
          }}
          aria-label={`Sort by ${key === "name" ? "saved account name" : label}, ${sort === key && direction === "asc" ? "descending" : "ascending"}`}
        >
          {label}
          <ArrowUpDownIcon data-icon="inline-end" />
        </Button>
      );
    },
    [queryString, sort, direction, navigate],
  );
  const columns = useMemo<ColumnDef<Account>[]>(
    () => [
      {
        accessorKey: "name",
        header: () => sortHeader("name", "Account"),
        cell: ({ row }) => (
          <div className="flex min-w-0 items-center gap-3">
            <Avatar className="size-9 shrink-0">
              <AvatarImage src={storedSteamImage(row.original) || undefined} alt="" />
              <AvatarFallback>{accountName(row.original).slice(0, 1).toUpperCase()}</AvatarFallback>
            </Avatar>
            <div className="grid min-w-0 gap-1">
              <NavLink className="truncate font-medium hover:underline" href={`/admin/${row.original.steam_id}`}>
                {accountName(row.original)}
              </NavLink>
              <span className="font-mono text-xs text-muted-foreground">{row.original.steam_id}</span>
            </div>
          </div>
        ),
      },
      {
        accessorKey: "role",
        header: () => sortHeader("role", "Role"),
        cell: ({ row }) => <span className="capitalize">{row.original.role}</span>,
      },
      {
        id: "status",
        header: () => sortHeader("status", "Status"),
        cell: ({ row }) => <Status account={row.original} />,
      },
      {
        id: "joined",
        accessorKey: "created_at",
        header: () => sortHeader("joined", "Joined"),
        cell: ({ row }) => (
          <span className="text-muted-foreground tabular-nums">{date(row.original.created_at)}</span>
        ),
      },
      {
        id: "actions",
        header: "",
        cell: ({ row }) => (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${accountName(row.original)}`} />
              }
            >
              <MoreHorizontalIcon aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuItem render={<NavLink href={`/admin/${row.original.steam_id}`} />}>
                  View account
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    void (async () => {
                      try {
                        if (!navigator.clipboard) throw new Error("Clipboard unavailable");
                        await navigator.clipboard.writeText(row.original.steam_id);
                        toast.add({ title: "Steam ID copied", type: "success" });
                      } catch {
                        toast.add({ title: "Could not copy Steam ID", type: "error" });
                      }
                    })();
                  }}
                >
                  Copy Steam ID
                </DropdownMenuItem>
                {(row.original.can_manage || row.original.can_mute) && (
                  <>
                    <DropdownMenuSeparator />
                    {row.original.can_mute && <DropdownMenuItem
                      onClick={() =>
                        setTarget({
                          account: row.original,
                          operation: isMuted(row.original) ? "unmute-reports" : "mute-reports",
                        })
                      }
                    >
                      {isMuted(row.original) ? "Unmute reports" : "Mute reports"}
                    </DropdownMenuItem>}
                    {row.original.can_manage && <><DropdownMenuItem onClick={() => setTarget({ account: row.original, operation: "revoke" })}>
                      Revoke sessions
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      variant={isBanned(row.original) ? "default" : "destructive"}
                      onClick={() =>
                        setTarget({ account: row.original, operation: isBanned(row.original) ? "unban" : "ban" })
                      }
                    >
                      {isBanned(row.original) ? "Unban account" : "Ban account"}
                    </DropdownMenuItem></>}
                  </>
                )}
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ),
      },
    ],
    [sortHeader],
  );
  const table = useReactTable({ data: rows, columns, getCoreRowModel: getCoreRowModel() });
  const pages = Math.max(1, Math.ceil((result.data?.total ?? 0) / 25));
  return (
    <PageShell className="flex flex-col py-0 sm:py-0">
      <div className="-mx-4 -mt-4 flex flex-1 flex-col md:-mx-6 md:-mt-6">
        <h1 className="sr-only">Accounts</h1>
        {result.data && (
          <section aria-label="Account statistics" className="grid grid-cols-2 border-b sm:grid-cols-4">
            {[
              ["Total accounts", result.data.stats.total],
              ["Banned", result.data.stats.banned],
              ["Reports muted", result.data.stats.muted],
              ["Moderators", result.data.stats.moderators],
            ].map(([label, value]) => (
              <div
                key={label}
                className="border-r border-border px-4 py-4 even:border-r-0 sm:border-r sm:px-6 sm:last:border-r-0"
              >
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-1 text-xl font-semibold tabular-nums">{Number(value).toLocaleString()}</p>
              </div>
            ))}
          </section>
        )}
        <div className="border-b border-border">
          <SearchBox
            appearance="edge"
            initialQuery={q}
            catalogSuggestions={false}
            placeholder="Search saved name or Steam ID"
            ariaLabel="Search accounts"
            onSearch={(value) => setFilter("q", value)}
          />
        </div>
        <div className="flex min-h-12 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2 md:px-6">
          <span className="text-xs text-muted-foreground">
            {result.data ? `${result.data.total.toLocaleString()} matching accounts` : "Accounts"}
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <Select
              value={status}
              onValueChange={(value) => {
                if (value) setFilter("status", value);
              }}
              items={[
                { value: "all", label: "All statuses" },
                { value: "active", label: "Not banned" },
                { value: "banned", label: "Banned" },
                { value: "muted", label: "Reports muted" },
              ]}
            >
              <SelectTrigger aria-label="Filter by status" className="h-9 min-w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="active">Not banned</SelectItem>
                  <SelectItem value="banned">Banned</SelectItem>
                  <SelectItem value="muted">Reports muted</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
            <Select
              value={role}
              onValueChange={(value) => {
                if (value) setFilter("role", value);
              }}
              items={[
                { value: "all", label: "All roles" },
                { value: "user", label: "User" },
                { value: "moderator", label: "Moderator" },
                { value: "admin", label: "Admin" },
              ]}
            >
              <SelectTrigger aria-label="Filter by role" className="h-9 min-w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="all">All roles</SelectItem>
                  <SelectItem value="user">User</SelectItem>
                  <SelectItem value="moderator">Moderator</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>
        {(q || status !== "all" || role !== "all") && (
          <fieldset
            className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-2 md:px-6"
            aria-label="Active filters"
          >
            <legend className="sr-only">Active filters</legend>
            {q && (
              <Button variant="outline" size="sm" onClick={() => setFilter("q", "")}>
                Search: {q}
                <XIcon data-icon="inline-end" />
                <span className="sr-only">Remove search filter</span>
              </Button>
            )}
            {status !== "all" && (
              <Button variant="outline" size="sm" onClick={() => setFilter("status", "all")}>
                Status:{" "}
                {({ active: "Not banned", banned: "Banned", muted: "Reports muted" } as Record<string, string>)[
                  status
                ] ?? status}
                <XIcon data-icon="inline-end" />
                <span className="sr-only">Remove status filter</span>
              </Button>
            )}
            {role !== "all" && (
              <Button variant="outline" size="sm" onClick={() => setFilter("role", "all")}>
                Role: {role}
                <XIcon data-icon="inline-end" />
                <span className="sr-only">Remove role filter</span>
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                const next = new URLSearchParams(query);
                for (const key of ["q", "status", "role", "page"]) next.delete(key);
                void navigate({ to: "/admin", search: Object.fromEntries(next) });
              }}
            >
              Clear filters
            </Button>
          </fieldset>
        )}
        <div
          aria-busy={result.isPending || undefined}
          className="flex flex-1 flex-col [&_td:first-child]:pl-4 [&_th:first-child]:pl-4 md:[&_td:first-child]:pl-6 md:[&_th:first-child]:pl-6"
        >
          {result.error ? (
            <div className="p-4">
              <Alert variant="destructive">{result.error.message}</Alert>
            </div>
          ) : !result.data ? (
            <div className="p-4">
              <Loading />
            </div>
          ) : (
            <>
              <Table>
                <TableHeader>
                  {table.getHeaderGroups().map((group) => (
                    <TableRow key={group.id}>
                      {group.headers.map((header) => (
                        <TableHead
                          key={header.id}
                          aria-sort={
                            header.column.id === sort
                              ? direction === "desc"
                                ? "descending"
                                : "ascending"
                              : undefined
                          }
                        >
                          {header.isPlaceholder
                            ? null
                            : flexRender(header.column.columnDef.header, header.getContext())}
                        </TableHead>
                      ))}
                    </TableRow>
                  ))}
                </TableHeader>
                <TableBody>
                  {table.getRowModel().rows.length ? (
                    table.getRowModel().rows.map((row) => (
                      <TableRow key={row.id}>
                        {row.getVisibleCells().map((cell) => (
                          <TableCell key={cell.id} className="py-3">
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </TableCell>
                        ))}
                      </TableRow>
                    ))
                  ) : (
                    <TableRow>
                      <TableCell colSpan={columns.length} className="py-10 text-center text-muted-foreground">
                        No accounts found.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              <div className="sticky bottom-0 mt-auto bg-background/95 backdrop-blur">
                <Pagination
                  path="/admin"
                  query={query}
                  totalPages={pages}
                  pending={result.isPending}
                  alwaysShow
                  label="Accounts pagination"
                  className="!my-0 border-t border-border py-2"
                />
              </div>
            </>
          )}
        </div>
      </div>
      {target && (
        <AccountRowActionDialog
          target={target}
          onClose={() => setTarget(null)}
          onDone={() => {
            setTarget(null);
            setRefresh((value) => value + 1);
          }}
        />
      )}
    </PageShell>
  );
}

const actionCopy: Record<Operation, { title: string; description: string; label: string }> = {
  "set-role": {
    title: "Change account role?",
    description: "This changes the account's permissions and records the change in moderation history.",
    label: "Change role",
  },
  "mute-reports": {
    title: "Mute reports?",
    description:
      "This account cannot submit or edit reports during the mute. Enter 0 days for an indefinite mute.",
    label: "Mute reports",
  },
  "unmute-reports": {
    title: "Unmute reports?",
    description: "This account will be able to submit and edit reports again.",
    label: "Unmute reports",
  },
  ban: {
    title: "Ban account?",
    description: "This prevents the user from accessing their account. Enter a reason for the ban.",
    label: "Ban account",
  },
  unban: { title: "Unban account?", description: "This restores access to the account.", label: "Unban account" },
  revoke: {
    title: "Revoke sessions?",
    description: "The user will need to sign in again.",
    label: "Revoke sessions",
  },
};

function AccountRowActionDialog({
  target,
  onClose,
  onDone,
}: {
  target: { account: Account; operation: Operation };
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState("7");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function act() {
    const days = Number(duration);
    if (target.operation === "ban" && !reason.trim()) return;
    if (
      target.operation === "mute-reports" &&
      (!/^\d+$/.test(duration) || !Number.isSafeInteger(days) || days > 3650)
    ) {
      setError("Choose a whole number of days between 0 and 3650.");
      return;
    }
    setPending(true);
    setError("");
    try {
      await mutate(`/api/admin/${encodeURIComponent(target.account.id)}`, {
        operation: target.operation,
        ...(target.operation === "ban" || target.operation === "mute-reports" ? { reason: reason.trim() } : {}),
        ...(target.operation === "mute-reports" ? { durationDays: days } : {}),
      });
      toast.add({ title: "Account updated", type: "success" });
      onDone();
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setPending(false);
    }
  }
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !pending) onClose();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{actionCopy[target.operation].title}</DialogTitle>
          <DialogDescription>
            {accountName(target.account)} · {actionCopy[target.operation].description}
          </DialogDescription>
        </DialogHeader>
        {(target.operation === "ban" || target.operation === "mute-reports") && (
          <label htmlFor="row-action-reason" className="grid gap-2 text-sm">
            {target.operation === "ban" ? "Reason for ban" : "Reason (optional)"}
            <Input
              id="row-action-reason"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              maxLength={250}
            />
          </label>
        )}
        {target.operation === "mute-reports" && (
          <label htmlFor="row-action-duration" className="grid gap-2 text-sm">
            Duration in days
            <Input
              id="row-action-duration"
              type="number"
              min={0}
              max={3650}
              step={1}
              value={duration}
              onChange={(event) => setDuration(event.target.value)}
            />
          </label>
        )}
        {error && <Alert variant="destructive">{error}</Alert>}
        <div className="flex justify-end gap-2">
          <Button variant="outline" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <PendingButton
            variant={target.operation === "ban" ? "destructive" : "default"}
            loading={pending}
            disabled={target.operation === "ban" && !reason.trim()}
            onClick={() => void act()}
          >
            {actionCopy[target.operation].label}
          </PendingButton>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AccountDetails() {
  usePageMeta({
    title: "Account details",
    description: "Review and manage a ProtonLog account.",
    noindex: true,
  });
  const { id } = useParams({ strict: false }) as { id: string };
  const navigate = useNavigate();
  const query = useSearchParams();
  const requestedTab = query.get("tab") ?? "reports";
  const activeTab = ["reports", "flags", "history"].includes(requestedTab) ? requestedTab : "reports";
  const [refresh, setRefresh] = useState(0);
  const [operation, setOperation] = useState<Operation | null>(null);
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState("7");
  const [newRole, setNewRole] = useState("user");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const page = Math.max(1, Math.min(100000, Math.floor(Number(query.get("page")) || 1)));
  const fetched = useResource<AccountDetail>(`/api/moderation/accounts/${encodeURIComponent(id)}?page=${page}`, refresh, true);
  const result = { ...fetched, data: fetched.data?.account.steam_id === id ? fetched.data : undefined };
  async function act() {
    if (!operation || !result.data || (operation === "ban" && !reason.trim())) return;
    const days = Number(duration);
    if (operation === "mute-reports" && (!/^\d+$/.test(duration) || !Number.isSafeInteger(days) || days > 3650)) {
      setError("Choose a whole number of days between 0 and 3650.");
      return;
    }
    setPending(true);
    setError("");
    try {
      await mutate(`/api/admin/${encodeURIComponent(result.data.account.id)}`, {
        operation,
        ...(operation === "set-role" ? { role: newRole } : {}),
        ...(operation === "ban" || operation === "mute-reports" ? { reason: reason.trim() } : {}),
        ...(operation === "mute-reports" ? { durationDays: days } : {}),
      });
      setOperation(null);
      setReason("");
      setRefresh((value) => value + 1);
      toast.add({ title: "Account updated", type: "success" });
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setPending(false);
    }
  }
  const account = result.data?.account;
  const formatTime = (value: number) =>
    new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(value);
  return (
    <PageShell className="py-0 sm:py-0">
      <div className="-mx-4 -mt-4 md:-mx-6 md:-mt-6">
        <header className="border-b px-4 py-5 sm:px-6">
          <Button variant="ghost" size="sm" nativeButton={false} render={<NavLink href="/admin" />}>
            <ArrowLeftIcon data-icon="inline-start" /> Accounts
          </Button>
          {account && (
            <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar className="size-10 shrink-0">
                  <AvatarImage src={storedSteamImage(account) || undefined} alt="" />
                  <AvatarFallback>{accountName(account).slice(0, 1).toUpperCase()}</AvatarFallback>
                </Avatar>
                <div>
                  <h1 className="text-xl font-semibold tracking-tight">{accountName(account)}</h1>
                  <p className="mt-1 font-mono text-xs text-muted-foreground">{account.steam_id}</p>
                </div>
              </div>
              <Status account={account} />
            </div>
          )}
        </header>
        {result.error ? (
          <div className="p-4">
            <Alert variant="destructive">{result.error.message}</Alert>
          </div>
        ) : !result.data || !account ? (
          <div className="p-4">
            <Loading />
          </div>
        ) : (
          <>
            <section className="grid gap-4 border-b px-4 py-5 sm:px-6">
              <h2 className="font-semibold">Account details</h2>
              <dl className="grid gap-4 text-sm sm:grid-cols-3">
                <div>
                  <dt className="text-muted-foreground">Role</dt>
                  <dd className="mt-1 capitalize">{account.role}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Joined</dt>
                  <dd className="mt-1 tabular-nums">{date(account.created_at)}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Reports</dt>
                  <dd className="mt-1 tabular-nums">{result.data.report_count}</dd>
                </div>
                {account.ban_reason && (
                  <div className="sm:col-span-3">
                    <dt className="text-muted-foreground">Ban reason</dt>
                    <dd className="mt-1 break-words">{account.ban_reason}</dd>
                  </div>
                )}
                {isMuted(account) && (
                  <div>
                    <dt className="text-muted-foreground">Report mute ends</dt>
                    <dd className="mt-1">
                      {account.reports_mute_expires_at
                        ? formatTime(account.reports_mute_expires_at)
                        : "Indefinite"}
                    </dd>
                  </div>
                )}
              </dl>
              <NavLink
                href={`/contributors/${account.steam_id}`}
                className="w-fit text-sm text-primary hover:underline"
              >
                View public profile
              </NavLink>
            </section>
            {(result.data.can_manage || result.data.can_change_role || result.data.can_mute) && (
              <section className="grid gap-3 border-b px-4 py-5 sm:px-6">
                <div>
                  <h2 className="font-semibold">Account actions</h2>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Manage this account’s access and reporting permissions.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {result.data.can_change_role && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setError("");
                        setNewRole(account.role);
                        setOperation("set-role");
                      }}
                    >
                      Change role
                    </Button>
                  )}
                  {result.data.can_mute && (
                      <Button
                        variant="outline"
                        onClick={() => {
                          setError("");
                          setOperation(isMuted(account) ? "unmute-reports" : "mute-reports");
                        }}
                      >
                        {isMuted(account) ? "Unmute reports" : "Mute reports"}
                      </Button>
                  )}
                  {result.data.can_manage && (
                    <>
                      <Button
                        variant="outline"
                        onClick={() => {
                          setError("");
                          setOperation("revoke");
                        }}
                      >
                        Revoke sessions
                      </Button>
                      <Button
                        variant={isBanned(account) ? "outline" : "destructive"}
                        onClick={() => {
                          setError("");
                          setOperation(isBanned(account) ? "unban" : "ban");
                        }}
                      >
                        {isBanned(account) ? "Unban account" : "Ban account"}
                      </Button>
                    </>
                  )}
                </div>
              </section>
            )}
            <Tabs value={activeTab} onValueChange={(value) => {
              if (!value) return;
              const next = new URLSearchParams(query);
              if (value === "reports") next.delete("tab"); else next.set("tab", value);
              next.delete("page");
              void navigate({ to: "/admin/$id", params: { id }, search: Object.fromEntries(next), resetScroll: false });
            }} className="gap-0">
              <div className="overflow-x-auto border-b border-border"><TabsList aria-label="Account sections" variant="line" className="!h-12 w-full min-w-max justify-start gap-0 p-0">
                <TabsTrigger value="reports" className="h-full min-w-max flex-1 rounded-none px-4 text-sm after:!bottom-0">Reports <span className="ml-1 tabular-nums text-muted-foreground">{result.data.report_count.toLocaleString()}</span></TabsTrigger>
                <TabsTrigger value="flags" className="h-full min-w-max flex-1 rounded-none px-4 text-sm after:!bottom-0">Flags <span className="ml-1 tabular-nums text-muted-foreground">{result.data.flag_count.toLocaleString()}</span></TabsTrigger>
                <TabsTrigger value="history" className="h-full min-w-max flex-1 rounded-none px-4 text-sm after:!bottom-0">History <span className="ml-1 tabular-nums text-muted-foreground">{result.data.history_count.toLocaleString()}</span></TabsTrigger>
              </TabsList></div>
            <TabsContent value="reports" className="m-0"><section className="grid gap-3 border-b px-4 py-5 sm:px-6">
              <div>
                <h2 className="font-semibold">Reports</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Includes non-public reports.
                </p>
              </div>
              {result.data.reports.length ? (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Game</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Tested</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.data.reports.map((report) => (
                      <TableRow key={report.id}>
                        <TableCell>
                          {report.visibility === "public" && report.short_id ? <NavLink href={permalink(report.app_id, report.short_id)} className="font-medium hover:underline">{report.title}</NavLink> : <span className="font-medium">{report.title}</span>}
                        </TableCell>
                        <TableCell className="capitalize">{report.visibility}</TableCell>
                        <TableCell className="text-muted-foreground tabular-nums">
                          {date(report.tested_at)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <p className="text-sm text-muted-foreground">{page > 1 ? "No reports on this page." : "This account has no reports."}</p>
              )}
            </section></TabsContent>
            <TabsContent value="flags" className="m-0"><section className="grid gap-3 border-b px-4 py-5 sm:px-6"><div><h2 className="font-semibold">Flags on reports</h2><p className="mt-1 text-sm text-muted-foreground">Includes resolved flags on retained reports.</p></div>{result.data.flags.length ? <ul className="divide-y divide-border">{result.data.flags.map((flag) => <li key={flag.id} className="grid gap-1 py-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><span className="font-medium">{({ spam: "Spam", harassment: "Harassment", privacy: "Personal information", "wrong-game": "Wrong game or configuration", other: "Other" } as Record<string, string>)[flag.reason] ?? flag.reason} — {flag.title}</span><time className="text-xs text-muted-foreground">{formatTime(flag.created_at)}</time></div><p className="text-xs text-muted-foreground">{flag.resolved_at ? "Resolved" : "Unresolved"}</p>{flag.detail && <p className="break-words">{flag.detail}</p>}</li>)}</ul> : <p className="text-sm text-muted-foreground">{page > 1 ? "No flags on this page." : "No flags on retained reports."}</p>}</section></TabsContent>
            <TabsContent value="history" className="m-0"><section className="grid gap-3 px-4 py-5 sm:px-6">
              <div>
                <h2 className="font-semibold">Moderation history</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Actions recorded since moderation history was enabled.
                </p>
              </div>
              {result.data.history.length ? (
                <ul className="divide-y divide-border">
                  {result.data.history.map((entry) => (
                    <li key={entry.id} className="grid gap-1 py-3 text-sm">
                      <div className="flex flex-wrap justify-between gap-2">
                        <strong className="font-medium capitalize">{entry.action.replaceAll("-", " ")}</strong>
                        <time className="text-xs text-muted-foreground">{formatTime(entry.created_at)}</time>
                      </div>
                      <span className="text-xs text-muted-foreground">
                        By {entry.actor_name || "Deleted account"}
                        {entry.expires_at
                          ? ` · Ends ${formatTime(entry.expires_at)}`
                          : entry.action === "mute-reports"
                            ? " · Indefinite"
                            : ""}
                      </span>
                      {entry.reason && <p className="break-words text-muted-foreground">{entry.reason}</p>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{page > 1 ? "No actions on this page." : "No recorded actions."}</p>
              )}
            </section></TabsContent>
            </Tabs>
            <Pagination
              path={`/admin/${encodeURIComponent(id)}`}
              query={query}
              totalPages={Math.max(1, Math.ceil((activeTab === "reports" ? result.data.report_count : activeTab === "flags" ? result.data.flag_count : result.data.history_count) / result.data.pageSize))}
              pending={result.isPending}
              label={`${activeTab} pagination`}
              className="!my-0 border-t border-border py-2"
              preserveScroll
            />
          </>
        )}
        <Dialog
          open={Boolean(operation)}
          onOpenChange={(open) => {
            if (!open && !pending) {
              setOperation(null);
              setReason("");
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{operation && actionCopy[operation].title}</DialogTitle>
              <DialogDescription>{operation && actionCopy[operation].description}</DialogDescription>
            </DialogHeader>
            {operation === "set-role" && (
              <Select
                value={newRole}
                onValueChange={(value) => {
                  if (value) setNewRole(value);
                }}
                items={[
                  { value: "user", label: "User" },
                  { value: "moderator", label: "Moderator" },
                  { value: "admin", label: "Admin" },
                ]}
              >
                <SelectTrigger aria-label="New role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="user">User</SelectItem>
                    <SelectItem value="moderator">Moderator</SelectItem>
                    <SelectItem value="admin">Admin</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
            {(operation === "ban" || operation === "mute-reports") && (
              <label htmlFor="ban-reason" className="grid gap-2 text-sm">
                {operation === "ban" ? "Reason for ban" : "Reason (optional)"}
                <Input
                  id="ban-reason"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                  maxLength={250}
                  autoFocus
                />
              </label>
            )}
            {operation === "mute-reports" && (
              <label htmlFor="mute-duration" className="grid gap-2 text-sm">
                Duration in days
                <Input
                  id="mute-duration"
                  type="number"
                  min={0}
                  max={3650}
                  step={1}
                  value={duration}
                  onChange={(event) => setDuration(event.target.value)}
                />
              </label>
            )}
            {error && <Alert variant="destructive">{error}</Alert>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" disabled={pending} onClick={() => setOperation(null)}>
                Cancel
              </Button>
              <PendingButton
                variant={operation === "ban" ? "destructive" : "default"}
                loading={pending}
                disabled={
                  (operation === "ban" && !reason.trim()) ||
                  (operation === "set-role" && newRole === account?.role)
                }
                onClick={() => void act()}
              >
                {operation && actionCopy[operation].label}
              </PendingButton>
            </div>
          </DialogContent>
        </Dialog>
      </div>
    </PageShell>
  );
}
