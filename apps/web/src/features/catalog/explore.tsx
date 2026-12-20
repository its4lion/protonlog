import { type CompatibilityTier, compatibilityTiers, deckStatuses } from "@protonlog/catalog";
import { explorePageSize, readFilterValues, writeFilterValues } from "@protonlog/contracts";
import { Button } from "@protonlog/ui/components/button";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Check, LayoutGrid, List, SlidersHorizontal, X } from "lucide-react";
import { GameArtwork } from "../../components/game-artwork";
import { FilterDock } from "../../components/filter-dock";
import { edgeToolbarButtonClassName } from "../../components/app-styles";
import { ProtonDBSettingsLink } from "../../components/protondb-settings-link";
import { EmptyState } from "../../components/widgets";
import { api, date, type Game, Loading, NavLink, useSearchParams } from "../../lib/api";
import { usePageMeta } from "../../lib/seo";
import { Badge, FilterSelect, Pagination, SearchBox } from "./catalog";

const sortOptions = {
  popular: "Most reports",
  recent: "Recently tested",
  rating: "Compatibility rating",
  title: "Title A–Z",
  release: "Release date",
  recommended: "Most recommendations",
  mostBlocked: "Most failed launches",
  match: "Text match",
};
const quickFilters = [
  { name: "deck", value: "verified", label: "Steam Deck Verified" },
  { name: "native", value: "native", label: "Native Linux" },
  { name: "sort", value: "recent", label: "Recently tested" },
];

type ExploreGame = Game & { latestReport?: number | null; steamOnly?: boolean };
type ExplorePage = {
  items: ExploreGame[];
  hasNext: boolean;
  total: number;
  genres: string[];
  steam?: { appId: number; title: string; imageUrl: string | null }[] | null;
};
type Filter = { name: string; label: string; options: Record<string, string> };
const tierTextColors: Record<string, string> = {
  native: "text-sky-600 dark:text-sky-400",
  platinum: "text-teal-600 dark:text-teal-300",
  gold: "text-amber-600 dark:text-amber-300",
  silver: "text-slate-500 dark:text-slate-300",
  bronze: "text-orange-600 dark:text-orange-300",
  borked: "text-rose-600 dark:text-rose-300",
  pending: "text-muted-foreground",
  unrated: "text-muted-foreground",
};

function ExploreResults({ games, grid }: { games: ExploreGame[]; grid: boolean }) {
  if (grid) {
    return (
      <ul className="grid grid-cols-2 gap-2 @lg:grid-cols-3 @3xl:grid-cols-4">
        {games.map((game) => {
          const tier = game.tier as CompatibilityTier;
          const status = game.steamOnly ? "Steam" : compatibilityTiers[tier] ?? game.tier;
          return (
            <li key={game.app_id} className="min-w-0">
              <NavLink
                href={`/games/${game.app_id}`}
                className="group relative block h-full overflow-hidden bg-card focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]"
                title={`${game.title} · ${status}`}
              >
                <div className="relative aspect-[460/215] overflow-hidden bg-muted">
                  <GameArtwork game={game} />
                  <span className={`absolute inset-x-0 bottom-0 h-1 bg-current ${tierTextColors[tier] ?? "text-muted-foreground"}`} aria-hidden="true" />
                </div>
                <div className="flex min-h-11 items-center justify-between gap-2 px-3 py-2">
                  <h3 className="line-clamp-1 min-w-0 text-sm font-medium group-hover:underline">{game.title}</h3>
                  <span className={`shrink-0 text-xs ${tierTextColors[tier] ?? "text-muted-foreground"}`}>{status}</span>
                </div>
              </NavLink>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <ul className="grid grid-cols-1 gap-0">
      {games.map((game) => {
        const deckStatus = deckStatuses[game.deck_status as keyof typeof deckStatuses];
        return (
          <li key={game.app_id}>
            <NavLink
              href={`/games/${game.app_id}`}
              className="group grid grid-cols-[minmax(5rem,32%)_minmax(0,1fr)] items-center gap-3 border-b border-border py-3 hover:bg-card @lg:grid-cols-[minmax(7rem,10rem)_minmax(0,1fr)_auto] @lg:gap-4 @lg:px-3"
            >
              <div
                className="relative row-span-2 aspect-[460/215] overflow-hidden rounded-lg border border-border bg-card @lg:row-span-1"
                aria-hidden
              >
                <GameArtwork game={game} />
              </div>
              <div className="min-w-0">
                <h3 className="line-clamp-2 font-semibold group-hover:text-primary">{game.title}</h3>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  {game.steamOnly ? <span className="text-xs text-muted-foreground">Steam</span> : <Badge tier={game.tier} />}
                  {deckStatus && game.deck_status !== "unknown" && (
                    <span className="text-xs text-muted-foreground">Deck {deckStatus}</span>
                  )}
                </div>
              </div>
              <div className="col-start-2 flex flex-wrap gap-x-3 text-xs tabular-nums text-muted-foreground @lg:col-auto @lg:grid @lg:justify-items-end">
                {game.latestReport != null && <span>Tested {date(game.latestReport)}</span>}
              </div>
            </NavLink>
          </li>
        );
      })}
    </ul>
  );
}

export function Explore() {
  usePageMeta({
    title: "Explore games",
    description:
      "Search Steam games by title or App ID and filter Linux and Steam Deck compatibility reports by device, Proton version, badge, and more.",
  });
  const navigate = useNavigate();
  const [filtersOpen, setFiltersOpen] = useState(false);
  const query = useSearchParams();
  const term = query.get("q") ?? "";
  const grid = query.get("view") !== "list";
  const page = Math.max(1, Number(query.get("page")) || 1);
  const activeFilter =
    ["deck", "tier", "genre", "native", "compatibility", "antiCheat", "minRecommended"].some((name) => {
      const value = query.get(name);
      if (!value || value === "all" || value === "0") return false;
      return ["deck", "tier", "genre"].includes(name) ? readFilterValues(value).length > 0 : true;
    });
  const showSteam = Boolean(term && !activeFilter && (!query.get("page") || query.get("page") === "1"));
  const exploreQuery = new URLSearchParams(query);
  exploreQuery.delete("store");
  exploreQuery.delete("view");
  exploreQuery.set("pageSize", String(explorePageSize));
  exploreQuery.set("includeTotal", "1");
  if (showSteam) exploreQuery.set("includeSteam", "1");
  const explorePath = `/api/explore?${exploreQuery}`;
  const scopeQuery = new URLSearchParams(exploreQuery);
  scopeQuery.delete("page");
  scopeQuery.delete("includeSteam");
  scopeQuery.sort();
  const scope = scopeQuery.toString();
  const [retry, setRetry] = useState(0);
  const [pageState, setPageState] = useState<{ key: string; scope: string; data?: ExplorePage; dataPage?: number; error?: Error }>();
  const resultsRef = useRef<HTMLElement>(null);
  const scrollAfterLoad = useRef<{ scope: string; page: number } | null>(null);
  const requestKey = `${explorePath}:${retry}`;
  useEffect(() => {
    const controller = new AbortController();
    void api<ExplorePage>(explorePath, { signal: controller.signal }).then(
      (data) => {
        if (controller.signal.aborted) return;
        setPageState({ key: requestKey, scope, data, dataPage: page });
        if (scrollAfterLoad.current?.scope === scope && scrollAfterLoad.current.page === page) {
          scrollAfterLoad.current = null;
          resultsRef.current?.scrollIntoView({ block: "start" });
        }
      },
      (error: Error) => {
        if (!controller.signal.aborted) setPageState((previous) => ({ key: requestKey, scope, error, ...(previous?.scope === scope ? { data: previous.data, dataPage: previous.dataPage } : {}) }));
      },
    );
    return () => controller.abort();
  }, [explorePath, requestKey, scope, page]);
  const current = pageState?.key === requestKey ? pageState : undefined;
  const isPending = !current;
  const data = current?.data ?? (isPending && pageState?.scope === scope ? pageState.data : undefined);
  const result = { data, error: current?.error, isPending };
  const genreOptions = data?.genres ?? pageState?.data?.genres ?? [];

  const sidebarFilters: Filter[] = [
    { name: "deck", label: "Steam Deck status", options: { all: "Any status", ...deckStatuses } },
    { name: "tier", label: "Compatibility badge", options: { all: "Any badge", ...compatibilityTiers } },
    { name: "sort", label: "Sort by", options: sortOptions },
    {
      name: "native",
      label: "Linux support",
      options: { all: "Any", native: "Native Linux", proton: "Windows build" },
    },
    {
      name: "genre",
      label: "Genre",
      options: {
        all: "All genres",
        ...Object.fromEntries(genreOptions.map((genre) => [genre, genre])),
      },
    },
    {
      name: "compatibility",
      label: "Community results",
      options: { all: "Any", playable: "Mostly playable", issues: "Mostly issues", unreported: "No reports" },
    },
    {
      name: "antiCheat",
      label: "Anti-cheat",
      options: { all: "Any", present: "Listed by Steam", absent: "Unlisted" },
    },
    {
      name: "minRecommended",
      label: "Recommendations",
      options: { "0": "Any number", "1": "At least 1", "2": "At least 2", "3": "At least 3" },
    },
  ];
  const selected = sidebarFilters.flatMap(({ name, options }) => {
    if (name === "sort") return [];
    const value = query.get(name);
    if (!value || value === "all" || value === "0") return [];
    return readFilterValues(value).map((item) => ({ name, key: item, value: Object.hasOwn(options, item) ? options[item] : item }));
  });
  const hasFilters = Boolean(term || selected.length);

  function changeFilter({ name, value }: { name: string; value: string }) {
    const next = new URLSearchParams(query);
    if (!value || (name !== "q" && (value === "all" || value === "0"))) next.delete(name);
    else next.set(name, value);
    if (next.toString() === query.toString()) return;
    next.delete("page");
    next.delete("store");
    void navigate({ to: "/explore", search: Object.fromEntries(next), resetScroll: false });
  }

  function removeChip(name: string, value: string, label: string) {
    return (
      <Button
        className="mt-2 min-h-9 max-w-full gap-2"
        variant="secondary"
        size="sm"
        type="button"
        aria-label={`Remove ${label}`}
        onClick={() => changeFilter({ name, value: "" })}
      >
        <span className="truncate">{value}</span>
        <X aria-hidden />
      </Button>
    );
  }

  function renderFilter({ name, label, options }: Filter) {
    const current = query.get(name);
    const active = selected.find((filter) => filter.name === name);
    if (["tier", "deck", "genre"].includes(name)) return <FilterSelect multiple key={name} name={name} label={label} options={options} value={current} onChange={changeFilter} />;
    return (
      <div className="min-w-0" key={name}>
        <FilterSelect
          name={name}
          label={label}
          options={options}
          value={current && Object.hasOwn(options, current) ? current : Object.keys(options)[0]}
          onChange={changeFilter}
        />
        {active && removeChip(name, active.value, `${label}: ${active.value}`)}
      </div>
    );
  }

  function changeView(showGrid: boolean) {
    if (showGrid === grid) return;
    const next = new URLSearchParams(query);
    if (showGrid) next.delete("view");
    else next.set("view", "list");
    void navigate({ to: "/explore", search: Object.fromEntries(next), resetScroll: false });
  }

  const reset = (
    <Button
      nativeButton={false}
      variant="ghost"
      render={<NavLink href={grid ? "/explore" : "/explore?view=list"} />}
    >
      Clear filters
    </Button>
  );
  const hasResults = Boolean(result.data?.items.length);
  const catalogIds = new Set(result.data?.items.map((game) => game.app_id) ?? []);
  const steamResults = showSteam ? result.data?.steam : undefined;
  const steamUnavailable = showSteam && steamResults === null;
  const steamGames: ExploreGame[] = (steamResults ?? []).filter((item) => !catalogIds.has(item.appId)).map((item) => ({
    app_id: item.appId, title: item.title, image_url: item.imageUrl, tier: "unrated", steamOnly: true,
  }));
  const showPagination = Boolean(result.data || query.has("page"));
  const nativeOnly = query.get("native") === "native";

  return (
    <main className="@container mx-auto w-full min-w-0 max-w-5xl flex-1" id="main">
      <div className="-mx-4 -mt-4 border-b border-border md:-mx-6 md:-mt-6">
        <SearchBox appearance="edge" initialQuery={term} onSearch={(value) => changeFilter({ name: "q", value })} />
      </div>
      {term && <div className="mt-3">{removeChip("q", `“${term}”`, `search for “${term}”`)}</div>}

      <div className="min-w-0">
        <section ref={resultsRef} className="@container min-w-0 scroll-mt-16" aria-labelledby="explore-results-title">
          <header className="-mx-4 mb-2 flex min-h-12 items-stretch justify-between border-b border-border md:-mx-6">
            <h2 id="explore-results-title" className="sr-only">{term ? "Search results" : "Explore results"}</h2>
            <span className="sr-only" role="status">{result.isPending ? `Loading page ${page}…` : ""}</span>
            <fieldset className="flex items-center gap-1 pl-4 md:pl-6">
              <legend className="sr-only">Results view</legend>
              <Button
                type="button"
                size="icon-sm"
                variant={grid ? "secondary" : "ghost"}
                aria-label="Banner grid"
                title="Banner grid"
                aria-pressed={grid}
                onClick={() => changeView(true)}
              >
                <LayoutGrid aria-hidden />
              </Button>
              <Button
                type="button"
                size="icon-sm"
                variant={!grid ? "secondary" : "ghost"}
                aria-label="List view"
                title="List view"
                aria-pressed={!grid}
                onClick={() => changeView(false)}
              >
                <List aria-hidden />
              </Button>
            </fieldset>
            <Button
              type="button"
              variant={filtersOpen ? "secondary" : "ghost"}
              size="sm"
              className={edgeToolbarButtonClassName}
              aria-expanded={filtersOpen}
              aria-controls="explore-filters"
              onClick={() => setFiltersOpen((open) => !open)}
            >
              <SlidersHorizontal aria-hidden /> Filters
              {selected.length > 0 && (
                <span className="rounded-full bg-secondary px-1.5 text-xs">{selected.length}</span>
              )}
            </Button>
          </header>
          {nativeOnly && (
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {nativeOnly && (
                <p className="text-sm text-muted-foreground">
                  Only games with Native Linux support recorded from Steam are shown.
                </p>
              )}
            </div>
          )}
          {result.error && result.data && <div role="alert" className="mb-2 flex flex-wrap items-center gap-3 text-sm text-muted-foreground">Couldn’t load page {page}. Showing page {pageState?.dataPage}. <Button type="button" variant="outline" size="sm" onClick={() => setRetry((value) => value + 1)}>Try again</Button></div>}
          <div aria-busy={result.isPending} className={result.isPending && result.data ? "opacity-60" : undefined}>
            {result.data && hasResults ? (
              <ExploreResults games={result.data.items} grid={grid} />
            ) : result.error ? (
              <EmptyState title="Couldn’t load games" description={result.error.message} action={<Button type="button" variant="outline" onClick={() => setRetry((value) => value + 1)}>Try again</Button>} />
            ) : result.isPending ? (
              <Loading error={result.error} />
            ) : !steamUnavailable && !steamGames.length ? (
              <EmptyState
                title="No matching games"
                description={
                  hasFilters
                    ? "Try another title or remove a filter."
                    : "Try searching by game title or Steam App ID."
                }
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    {hasFilters && reset}
                  </div>
                }
              />
            ) : null}
          </div>
          {showSteam && selected.length === 0 && (
            <section className={hasResults ? "mt-6" : ""} aria-label="Steam results">
              {steamGames.length > 0 && (
                <>
                  <h2 className="mb-2 text-sm font-medium text-muted-foreground">{hasResults ? "More games from Steam" : "Games from Steam"}</h2>
                  <ExploreResults games={steamGames} grid={grid} />
                </>
              )}
              {result.isPending && <p role="status" className="py-3 text-sm text-muted-foreground">Searching Steam…</p>}
              {steamUnavailable && <p role="status" className="py-3 text-sm text-muted-foreground">Steam search is temporarily unavailable.</p>}
            </section>
          )}
          {term && selected.length > 0 && <p className="mt-4 text-sm text-muted-foreground">Steam results are hidden while filters are active.</p>}
          {showPagination && (
            <Pagination
              path="/explore"
              query={query}
              next={result.data?.hasNext}
              totalPages={result.data ? Math.min(10_000, Math.ceil(result.data.total / explorePageSize)) : undefined}
              pending={result.isPending}
              preserveScroll
              onPageNavigate={(nextPage) => { scrollAfterLoad.current = { scope, page: nextPage }; }}
              label="Game pages below results"
              className="sticky bottom-0 z-20 !my-0 -mx-4 !w-auto border-t border-border bg-background/95 py-2 backdrop-blur md:-mx-6"
            />
          )}
        </section>
        <FilterDock id="explore-filters" open={filtersOpen} onClose={() => setFiltersOpen(false)}>
          <div className="grid gap-5">
            <fieldset className="flex flex-wrap gap-2">
              <legend className="sr-only">Quick filters</legend>
              {quickFilters.map(({ name, value, label }) => {
                const active = name === "deck" ? readFilterValues(query.get(name) ?? undefined).includes(value) : query.get(name) === value;
                return (
                  <Button
                    key={label}
                    type="button"
                    variant={active ? "secondary" : "outline"}
                    size="sm"
                    aria-pressed={active}
                    onClick={() => changeFilter({ name, value: name === "deck" ? writeFilterValues(active ? readFilterValues(query.get(name) ?? undefined).filter((item) => item !== value) : [...readFilterValues(query.get(name) ?? undefined), value]) : active ? "" : value })}
                  >
                    {active && <Check aria-hidden />}
                    {label}
                  </Button>
                );
              })}
            </fieldset>
            <div className="grid gap-4">{sidebarFilters.map(renderFilter)}</div>
            <ProtonDBSettingsLink />
            {hasFilters && <div>{reset}</div>}
          </div>
        </FilterDock>
      </div>

    </main>
  );
}
