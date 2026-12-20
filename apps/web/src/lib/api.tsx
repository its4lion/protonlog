import { Alert } from "@protonlog/ui/components/alert";
import { Skeleton } from "@protonlog/ui/components/skeleton";
import { Link, useRouterState } from "@tanstack/react-router";
import { type ComponentProps, useEffect, useState, useSyncExternalStore } from "react";

export class RequestError extends Error {
  constructor(
    message: string,
    public readonly status: number,
  ) {
    super(message);
  }
}
let onlyCommunity = false;
const preferenceListeners = new Set<() => void>();
export function setCommunityReportsOnly(value: boolean) {
  if (value === onlyCommunity) return;
  onlyCommunity = value;
  for (const listener of preferenceListeners) listener();
}
export function useCommunityReportsOnly() {
  return useSyncExternalStore((listener) => { preferenceListeners.add(listener); return () => preferenceListeners.delete(listener); }, () => onlyCommunity, () => false);
}
const clientCache = new Map<string, { expires: number; data: unknown }>();
const inFlight = new Map<string, Promise<unknown>>();
const clientCacheTtl = 10_000;
let clientCacheVersion = 0;

function clearClientCache() {
  clientCacheVersion += 1;
  clientCache.clear();
  inFlight.clear();
}

function cacheablePath(path: string) {
  if (!path.startsWith("/api/")) return false;
  if (path === "/api/session") return false;
  if (path.startsWith("/api/admin") || path.startsWith("/api/moderation")) return false;
  if (path.startsWith("/api/contributors/") || path === "/api/activity") return false;
  if (path.includes("/reports") || path.includes("includeReports=1")) return false;
  return true;
}

export async function api<T>(path: string, options?: RequestInit) {
  const method = (options?.method ?? "GET").toUpperCase();
  if (method !== "GET") clearClientCache();
  if (method === "GET" && cacheablePath(path)) {
    const useCache = options?.cache !== "no-store";
    if (useCache) {
      const cached = clientCache.get(path);
      if (cached && cached.expires > Date.now()) return cached.data as T;
      const pending = inFlight.get(path);
      if (pending) return pending as T;
    }
    const version = clientCacheVersion;
    const requestOptions: RequestInit = { ...options };
    if (useCache) delete requestOptions.signal;
    const request = (async () => {
      const response = await fetch(path, requestOptions);
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new RequestError(data?.error ?? "The request could not be completed.", response.status);
      if (path === "/api/session") setCommunityReportsOnly(data?.include_protondb === 0 || data?.include_protondb === false);
      if (version === clientCacheVersion) clientCache.set(path, { expires: Date.now() + clientCacheTtl, data });
      return data as T;
    })();
    if (useCache) {
      inFlight.set(path, request);
      void request.finally(() => { if (inFlight.get(path) === request) inFlight.delete(path); }).catch(() => {});
    }
    return request;
  }
  const response = await fetch(path, options);
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new RequestError(data?.error ?? "The request could not be completed.", response.status);
  if (path === "/api/session") setCommunityReportsOnly(data?.include_protondb === 0 || data?.include_protondb === false);
  return data as T;
}
export function mutate<T = { ok: boolean }>(path: string, data?: unknown, method = "POST") {
  return api<T>(path, {
    method,
    headers: { "content-type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
}
export function useResource<T>(path: string | null, refresh = 0, keepPreviousData = false) {
  const [state, setState] = useState<{ key: string; data?: T; error?: Error }>();
  const key = `${path}:${refresh}`;
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, { signal: controller.signal, ...(refresh ? { cache: "no-store" } : {}) }).then(
      (data) => {
        if (!controller.signal.aborted) setState({ key, data });
      },
      (error) => {
        if (!controller.signal.aborted) setState({ key, error });
      },
    );
    return () => controller.abort();
  }, [key, path, refresh]);
  const current = state?.key === key ? state : undefined;
  const isPending = path !== null && !current;
  return {
    data: current?.data ?? (isPending && keepPreviousData ? state?.data : undefined),
    error: current?.error,
    isPending,
  };
}

export function Loading({ error, variant }: { error?: Error; variant?: "catalog" | "reports" }) {
  return error ? (
    <Alert variant="destructive">{error.message}</Alert>
  ) : (
    <div role="status" className="grid gap-3">
      <span className="sr-only">Loading…</span>
      {variant === "catalog" ? (
        <div className="grid grid-cols-2 gap-4 xl:grid-cols-4" aria-hidden="true">
          {["first", "second", "third"].map((key) => (
            <div className="grid gap-3" key={key}>
              <Skeleton className="aspect-[460/215] w-full" />
              <Skeleton className="h-5 w-2/3" />
            </div>
          ))}
        </div>
      ) : (
        <>
          <Skeleton className="h-6 w-2/5" />
          <Skeleton className={variant === "reports" ? "h-36 w-full" : "h-20 w-full"} />
          {variant === "reports" && <Skeleton className="h-36 w-full" />}
        </>
      )}
    </div>
  );
}

export function NavLink({
  href,
  children,
  exact,
  ...props
}: Omit<ComponentProps<"a">, "href"> & { href: string; exact?: boolean }) {
  const url = new URL(href, window.location.origin);
  return (
    <Link
      {...props}
      activeOptions={{ exact }}
      activeProps={{ "aria-current": props["aria-current"] ?? "page" }}
      to={url.pathname}
      search={Object.fromEntries(url.searchParams)}
      hash={url.hash.slice(1)}
    >
      {children}
    </Link>
  );
}

export function useSearchParams() {
  const search = useRouterState({ select: (state) => state.location.searchStr });
  return new URLSearchParams(search);
}
export const signIn = (path: string) => `/api/steam/login?${new URLSearchParams({ next: path })}`;
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });
export function date(value: number | string) {
  const time = new Date(typeof value === "string" && /^\d{10,14}$/.test(value) ? Number(value) : value);
  return Number.isFinite(time.getTime()) ? dateFormat.format(time) : "Unknown date";
}

export type SessionDevice = {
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
export type Session = {
  display_name: string | null;
  avatar: string | null;
  steam_id: string;
  role: string;
  preferred_device: string | null;
  reduced_effects: number;
  include_protondb: number;
  reports_muted?: number;
  devices?: SessionDevice[];
};
export type Game = {
  app_id: number;
  title: string;
  image_url?: string | null;
  tier: string;
  score?: number;
  confidence?: string;
  confidenceScore?: number;
  trendingTier?: string;
  trend?: string;
  recent?: number;
  devices?: number;
  sources?: number;
  deck_status?: string;
  release_date?: string;
  reportCount?: number;
};
export type Report = {
  id: string;
  short_id: string;
  app_id: number;
  tested_at: number;
  source: string;
  platform: string;
  runner: string;
  outcome: string;
  proton_version: string | null;
  game_version: string | null;
  distro: string | null;
  cpu: string | null;
  gpu: string | null;
  ram: string | null;
  notes: string | null;
  launch_options: string | null;
  fps: number | null;
  details: string | null;
  author_name: string | null;
  author_steam_id: string | null;
  author_avatar?: string | null;
  author_report_count: number;
  title?: string;
  visibility?: string;
};

export const permalink = (appId: number, id: string, flag = false) =>
  `/games/${appId}?report=${encodeURIComponent(id)}${flag ? "&flag=1" : ""}`;
