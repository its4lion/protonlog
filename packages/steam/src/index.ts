import { steamAppId, type DeckStatus } from "@protonlog/catalog";
import { deckChecks, type DeckResult } from "./deck";

const store = "https://store.steampowered.com";
const webApi = "https://api.steampowered.com";
const categories: DeckStatus[] = ["unknown", "unsupported", "playable", "verified"];

type StoreBrowseItem = {
  appid?: number;
  success?: number;
  platforms?: {
    windows?: boolean;
    mac?: boolean;
    steamos_linux?: boolean;
    steam_deck_compat_category?: number;
  };
};

type StoreEntry = {
  success?: boolean;
  data?: {
    name?: string;
    type?: string;
    short_description?: string;
    header_image?: string;
    platforms?: { windows?: boolean; mac?: boolean; linux?: boolean };
    pc_requirements?: { minimum?: string };
    mac_requirements?: { minimum?: string };
    linux_requirements?: { minimum?: string };
    genres?: { description: string }[];
    categories?: { description: string }[];
    third_party_drm?: string;
    release_date?: { coming_soon?: boolean; date?: string };
  };
};

async function requestJson<T>(url: URL, cache?: RequestCache, timeoutMs = 10_000): Promise<T> {
  const response = await fetch(url, { cache, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error("Steam responded with status " + response.status);
  return response.json() as Promise<T>;
}

export type SteamPlatformSupport = {
  nativeLinux?: boolean;
  deckStatus?: DeckStatus;
};

export async function fetchSteamPlatformSupport(appIds: number[]) {
  const url = new URL("/IStoreBrowseService/GetItems/v1/", webApi);
  url.searchParams.set(
    "input_json",
    JSON.stringify({
      ids: appIds.map((appid) => ({ appid })),
      context: { country_code: "US", language: "english" },
      data_request: { include_platforms: true, include_deck_compatibility: true },
    }),
  );
  const { response } = await requestJson<{ response?: { store_items?: StoreBrowseItem[] } }>(url);
  if (!response?.store_items?.length) throw new Error("Steam returned no platform data.");
  const platformsById = new Map<number, SteamPlatformSupport>();
  for (const { appid, success, platforms } of response.store_items) {
    if (!appid || success !== 1 || !platforms) continue;
    let nativeLinux: boolean | undefined;
    if (typeof platforms.steamos_linux === "boolean") nativeLinux = platforms.steamos_linux;
    else if (platforms.windows || platforms.mac) nativeLinux = false;
    const deckStatus = categories[platforms.steam_deck_compat_category ?? 0] ?? "unknown";
    platformsById.set(appid, { nativeLinux, deckStatus });
  }
  return platformsById;
}

export async function fetchNativeLinuxSupport(appIds: number[]) {
  const support = await fetchSteamPlatformSupport(appIds);
  return new Map(
    [...support].flatMap(([appid, value]) =>
      value.nativeLinux === undefined ? [] : [[appid, value.nativeLinux] as const],
    ),
  );
}

function plainText(text: string | undefined, max: number) {
  return text?.replace(/<[^>]*>/g, "").replaceAll("&amp;", "&").replaceAll("&quot;", '"')
    .replaceAll("&#39;", "'").trim().slice(0, max) || null;
}

function minimumRequirements(html: string | undefined) {
  const text = (html ?? "").replace(/<(?:br|\/li|\/p)\s*\/?>/gi, "\n").replaceAll("&nbsp;", " ");
  return text.split("\n").flatMap((line) => {
    const result = plainText(line, 300);
    return result && !/^(?:minimum|additional notes):$/i.test(result) ? [result] : [];
  }).slice(0, 16);
}

function steamImage(input: string | undefined) {
  if (!input) return null;
  try {
    const url = new URL(input);
    if (url.protocol === "https:" && /(?:^|\.)(?:steamstatic\.com|steamcdn-a\.akamaihd\.net)$/.test(url.hostname)) return url.href;
  } catch {}
  return null;
}

export async function fetchGameMetadata(appId: number) {
  const detailsURL = new URL("/api/appdetails", store);
  detailsURL.search = new URLSearchParams({ appids: String(appId), l: "english", cc: "us" }).toString();
  const deckURL = new URL("/saleaction/ajaxgetdeckappcompatibilityreport", store);
  deckURL.search = new URLSearchParams({ nAppID: String(appId), l: "english" }).toString();
  const [details, deck] = await Promise.all([
    requestJson<Record<string, StoreEntry>>(detailsURL),
    requestJson<{ success?: number; results?: DeckResult }>(deckURL).catch(() => null),
  ]);
  const entry = details[String(appId)];
  const data = entry?.data;
  const title = plainText(data?.name, 250);
  if (!entry?.success || !data || data.type !== "game" || !title) return null;
  const dateText = data.release_date?.coming_soon ? "" : data.release_date?.date ?? "";
  const releaseTimestamp = /\d{4}/.test(dateText) ? Date.parse(dateText) : NaN;
  const antiCheatText = [data.third_party_drm, ...(data.categories ?? []).map((category) => category.description)].join(" ");
  const deckResult = deck?.success && deck.results?.appid === appId ? deck.results : undefined;
  const platformNames = { windows: "Windows", mac: "macOS", linux: "Linux" } as const;
  const nativePlatforms = Object.entries(platformNames).flatMap(([key, label]) =>
    data.platforms?.[key as keyof typeof platformNames] === true ? [label] : []);
  return {
    appId, title, description: plainText(data.short_description, 800), imageUrl: steamImage(data.header_image),
    genres: [...new Set((data.genres ?? []).map(({ description }) => plainText(description, 60)).filter((v): v is string => Boolean(v)))],
    nativeLinux: data.platforms?.linux ?? null,
    antiCheat: /anti[- ]?cheat|battlEye|easyanticheat|\bVAC\b/i.test(antiCheatText) ? true : null,
    deckStatus: deckResult ? categories[deckResult.resolved_category ?? 0] ?? "unknown" : null,
    deckChecks: deckChecks(deckResult),
    nativePlatforms,
    requirements: [
      { platform: "Windows", items: minimumRequirements(data.pc_requirements?.minimum) },
      { platform: "macOS", items: minimumRequirements(data.mac_requirements?.minimum) },
      { platform: "Linux", items: minimumRequirements(data.linux_requirements?.minimum) },
    ].filter(({ items }) => items.length > 0),
    releaseDate: Number.isFinite(releaseTimestamp) ? new Date(releaseTimestamp).toISOString().slice(0, 10) : null,
  };
}

export async function searchSteam(query: string) {
  const url = new URL("/api/storesearch/", store);
  url.search = new URLSearchParams({ term: query, l: "english", cc: "us" }).toString();
  const result = await requestJson<{ items?: { id: number; name: string; type: string; tiny_image?: string }[] }>(url);
  return (result.items ?? []).filter((item) => item.type === "app" && steamAppId(item.id) && item.name)
    .slice(0, 12).map((item) => ({ appId: item.id, title: item.name, imageUrl: steamImage(item.tiny_image) }));
}

export async function fetchSteamMostPlayed() {
  const charts = await requestJson<{ response?: { ranks?: { appid: number }[] } }>(new URL("/ISteamChartsService/GetMostPlayedGames/v1/", webApi));
  const ids = [...new Set((charts.response?.ranks ?? []).map(({ appid }) => steamAppId(appid)).filter((id): id is number => id !== undefined))].slice(0, 30);
  if (!ids.length) throw new Error("Steam returned no chart data.");
  const url = new URL("/IStoreBrowseService/GetItems/v1/", webApi);
  url.searchParams.set("input_json", JSON.stringify({ ids: ids.map((appid) => ({ appid })), context: { country_code: "US", language: "english" }, data_request: { include_basic_info: true } }));
  const result = await requestJson<{ response?: { store_items?: { appid?: number; success?: number; visible?: boolean; name?: string; type?: number }[] } }>(url);
  if (!Array.isArray(result.response?.store_items)) throw new Error("Steam returned no game data.");
  const items = new Map(result.response.store_items.flatMap((item) => {
    const title = plainText(item.name, 250);
    return item.appid && item.success === 1 && item.visible && item.type === 0 && title ? [[item.appid, { appId: item.appid, title }] as const] : [];
  }));
  return ids.flatMap((id) => items.has(id) ? [items.get(id)!] : []).slice(0, 8);
}

type OwnedGame = { appid: number; playtime_forever?: number; playtime_linux_forever?: number };

async function fetchSteamOwnedGames(steamId: string, key: string, appId?: number) {
  const url = new URL("/IPlayerService/GetOwnedGames/v1/", webApi);
  url.search = new URLSearchParams({ key, steamid: steamId, include_played_free_games: "1" }).toString();
  if (appId !== undefined) url.searchParams.set("appids_filter[0]", String(appId));
  const { response } = await requestJson<{ response?: { game_count?: number; games?: OwnedGame[] } }>(
    url, "no-store", appId !== undefined ? 2_000 : undefined,
  );
  return response;
}

function playtimeMinutes(value: number | undefined) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

export async function fetchSteamLibrary(steamId: string, key: string) {
  const library = await fetchSteamOwnedGames(steamId, key);
  if (typeof library?.game_count !== "number") return null;
  return (library.games ?? []).flatMap(({ appid, playtime_forever }) => steamAppId(appid)
    ? [{ appId: appid, minutes: playtimeMinutes(playtime_forever) ?? 0 }]
    : []);
}

export async function fetchSteamPlaytime(steamId: string, key: string, appId: number) {
  const library = await fetchSteamOwnedGames(steamId, key, appId);
  const game = library?.games?.find(({ appid }) => appid === appId);
  const totalMinutes = playtimeMinutes(game?.playtime_forever);
  const linuxMinutes = playtimeMinutes(game?.playtime_linux_forever);
  return totalMinutes === undefined && linuxMinutes === undefined ? undefined : { totalMinutes, linuxMinutes };
}

export async function fetchSteamWishlist(steamId: string) {
  const url = new URL("/IWishlistService/GetWishlist/v1/", webApi);
  url.searchParams.set("steamid", steamId);
  const result = await requestJson<{ response?: { items?: { appid: number }[] } }>(url);
  if (!Array.isArray(result.response?.items)) return null;
  return result.response.items.map(({ appid }) => steamAppId(appid)).filter((id): id is number => id !== undefined);
}
