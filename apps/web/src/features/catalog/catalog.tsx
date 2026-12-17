import { readFilterValues, writeFilterValues } from "@protonlog/contracts";
import { Checkbox } from "@protonlog/ui/components/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@protonlog/ui/components/popover";
import { compatibilityTiers, deckStatuses } from "@protonlog/catalog";
import { Badge as UIBadge } from "@protonlog/ui/components/badge";
import { Button } from "@protonlog/ui/components/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@protonlog/ui/components/combobox";
import { FieldLabel, Field as UIField } from "@protonlog/ui/components/field";
import { Input } from "@protonlog/ui/components/input";
import { InputGroupAddon } from "@protonlog/ui/components/input-group";
import {
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
  Pagination as UIPagination,
} from "@protonlog/ui/components/pagination";
import {
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Select as UISelect,
} from "@protonlog/ui/components/select";
import { Tabs, TabsList, TabsTrigger } from "@protonlog/ui/components/tabs";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, ChevronDown, LayoutGrid, List, Search, SlidersHorizontal } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { GameArtwork } from "../../components/game-artwork";
import { FilterDock } from "../../components/filter-dock";
import { ProtonDBSettingsLink } from "../../components/protondb-settings-link";
import {
  edgeToolbarButtonClassName,
  filledActionLinkClassName,
  fieldLabelClassName,
  inputClassName,
  textLinkClassName,
} from "../../components/app-styles";
import { EmptyState } from "../../components/widgets";
import { PageShell } from "../../components/page-shell";
import {
  api,
  type Game,
  Loading,
  NavLink,
  RequestError,
  signIn,
  useResource,
  useSearchParams,
} from "../../lib/api";
import { usePageMeta } from "../../lib/seo";

const badgeTones: Record<string, string> = {
  native: "border-sky-400/45 bg-sky-400/15 text-sky-100",
  platinum: "border-teal-400/45 bg-teal-400/15 text-teal-100",
  gold: "border-amber-400/45 bg-amber-400/15 text-amber-100",
  silver: "border-slate-300/40 bg-slate-300/10 text-slate-100",
  bronze: "border-orange-400/45 bg-orange-400/15 text-orange-100",
  borked: "border-rose-400/45 bg-rose-400/15 text-rose-100",
  works: "border-[#285141] bg-[#162e27] text-[#9de5c4]",
  tweaks: "border-[#604927] bg-[#302619] text-[#f3cd93]",
  issues: "border-[#673c31] bg-[#352220] text-[#f7aa96]",
  blocked: "border-[#6e3543] bg-[#361e29] text-[#ffacc3]",
};

export function statusBadgeClassName(tone: string) {
  return `inline-flex h-auto w-fit items-center gap-1.5 rounded-full border px-2 py-1 text-xs font-semibold leading-tight ${badgeTones[tone] ?? "border-border bg-muted text-muted-foreground"}`;
}

export function Badge({ tier }: { tier: string }) {
  const key = tier as keyof typeof compatibilityTiers;
  return (
    <UIBadge variant="outline" className={statusBadgeClassName(tier)}>
      <span aria-hidden className="size-1.5 flex-none rounded-full bg-current" />
      {compatibilityTiers[key] ?? tier}
    </UIBadge>
  );
}

export function GameGrid({
  games,
  variant,
  className,
  libraryView,
}: {
  games: Game[];
  variant?: "rows";
  className?: string;
  libraryView?: "grid" | "list";
}) {
  const rows = variant === "rows";
  if (libraryView === "grid") {
    const tierColors: Record<string, string> = {
      native: "text-sky-600 dark:text-sky-400", platinum: "text-teal-600 dark:text-teal-300", gold: "text-amber-600 dark:text-amber-300",
      silver: "text-slate-500 dark:text-slate-300", bronze: "text-orange-600 dark:text-orange-300", borked: "text-rose-600 dark:text-rose-300",
    };
    return (
      <div className="grid grid-cols-2 gap-2 @lg:grid-cols-3 @3xl:grid-cols-4">
        {games.map((game) => (
          <NavLink key={game.app_id} href={`/games/${game.app_id}`} className="group min-w-0 overflow-hidden bg-card focus-visible:outline-2 focus-visible:outline-ring focus-visible:outline-offset-[-2px]" title={game.title}>
            <div className="relative aspect-[460/215] overflow-hidden bg-muted">
              <GameArtwork game={game} />
              <span className={`absolute inset-x-0 bottom-0 h-1 bg-current ${tierColors[game.tier] ?? "text-muted-foreground"}`} aria-hidden="true" />
            </div>
            <div className="flex min-h-11 items-center justify-between gap-2 px-3 py-2">
              <h3 className="line-clamp-1 min-w-0 text-sm font-medium group-hover:underline">{game.title}</h3>
              <span className={`shrink-0 text-xs ${tierColors[game.tier] ?? "text-muted-foreground"}`}>{compatibilityTiers[game.tier as keyof typeof compatibilityTiers] ?? game.tier}</span>
            </div>
          </NavLink>
        ))}
      </div>
    );
  }
  return (
    <div
      className={`${rows ? "grid grid-cols-1 gap-0" : "grid grid-cols-2 gap-x-4 gap-y-6 @lg:grid-cols-3"} ${className ?? ""}`}
    >
      {games.map((game) => (
        <article className="flex min-w-0" key={game.app_id}>
          <NavLink
            href={`/games/${game.app_id}`}
            className={`group min-w-0 flex-1 rounded-xl ${
              rows
                ? `grid grid-cols-[minmax(5rem,30%)_minmax(0,1fr)] items-center gap-x-3 gap-y-1 border-b border-border py-3 @lg:grid-cols-[8rem_minmax(0,1fr)_auto] @lg:gap-4 @lg:px-3 ${libraryView === "list" ? "min-h-24 rounded-xl @lg:!grid-cols-[minmax(7rem,9.5rem)_minmax(0,1fr)_minmax(5rem,8rem)]" : ""}`
                : "flex flex-col"
            }`}
          >
            <div
              className={`relative aspect-[460/215] overflow-hidden rounded-xl border border-border bg-card ${rows ? "row-span-2 self-center rounded-md @lg:row-span-1" : ""}`}
              aria-hidden
            >
              <GameArtwork game={game} />
            </div>
            <div className={`min-w-0 ${rows ? "" : "pt-2"}`}>
              <h3 className="wrap-anywhere text-[1.0625rem] font-bold tracking-tight group-hover:text-primary">
                {game.title}
              </h3>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1">
                <Badge tier={game.tier} />
                {game.deck_status && game.deck_status !== "unknown" && (
                  <small className="text-xs text-muted-foreground">
                    Deck {deckStatuses[game.deck_status as keyof typeof deckStatuses]}
                  </small>
                )}
              </div>
            </div>
            <div
              className={
                rows
                  ? "col-start-2 flex gap-3 text-xs tabular-nums text-muted-foreground @lg:col-auto @lg:grid @lg:justify-items-end"
                  : "flex flex-wrap items-center justify-between gap-1 pt-2 text-xs tabular-nums text-muted-foreground"
              }
            >
              {libraryView !== "list" && game.reportCount !== undefined && (
                <span>
                  {game.reportCount.toLocaleString()} {game.reportCount === 1 ? "report" : "reports"}
                </span>
              )}
            </div>
          </NavLink>
        </article>
      ))}
    </div>
  );
}

type SearchEntry = { id: number; title: string; imageUrl?: string | null };

type SearchSuggestion = SearchEntry & { query?: string };

export function SearchBox({
  initialQuery = "",
  onSearch,
  onSelectGame,
  catalogSuggestions = true,
  appearance = "default",
  placeholder = "Game title or Steam App ID",
  ariaLabel = "Search games",
}: {
  initialQuery?: string;
  onSearch?: (query: string) => void;
  onSelectGame?: (appId: number) => void;
  catalogSuggestions?: boolean;
  appearance?: "default" | "hero" | "edge";
  placeholder?: string;
  ariaLabel?: string;
}) {
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);
  const [query, setQuery] = useState(initialQuery);
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<{ term: string; local: SearchEntry[]; steam: SearchEntry[] }>();
  const term = query.trim();
  useEffect(() => setQuery(initialQuery), [initialQuery]);
  useEffect(() => {
    if (!catalogSuggestions || !open || term.length < 2) return;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => {
      const params = new URLSearchParams({ q: term, pageSize: "6" });
      function updateResults(source: "local" | "steam", games: SearchEntry[]) {
        if (controller.signal.aborted) return;
        setResults((previous) => ({
          ...(previous?.term === term ? previous : { term, local: [], steam: [] }),
          [source]: games,
        }));
      }
      void api<{ items: Pick<Game, "app_id" | "title" | "image_url">[] }>(`/api/catalog?${params}`, {
        signal: controller.signal,
      })
        .then(({ items }) => updateResults("local", items.map((item) => ({ id: item.app_id, title: item.title, imageUrl: item.image_url }))))
        .catch(() => updateResults("local", []));
      void api<{ appId: number; title: string; imageUrl: string | null }[]>(`/api/steam/search?${new URLSearchParams({ q: term })}`, {
        signal: controller.signal,
      })
        .then((items) => updateResults("steam", items.map((item) => ({ id: item.appId, title: item.title, imageUrl: item.imageUrl }))))
        .catch(() => updateResults("steam", []));
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [catalogSuggestions, open, term]);

  function search(q: string) {
    setOpen(false);
    if (onSearch) onSearch(q);
    else if (q) void navigate({ to: "/explore", search: { q } });
  }
  const localGames = catalogSuggestions && results?.term === term ? results.local : [];
  const steamGames = catalogSuggestions && results?.term === term
    ? results.steam.filter((game) => !localGames.some((local) => local.id === game.id))
    : [];
  const matchingGames = [...localGames.slice(0, 4), ...steamGames.slice(0, 2), ...localGames.slice(4), ...steamGames.slice(2)].slice(0, 6);
  const suggestions: SearchSuggestion[] = catalogSuggestions && term
    ? [{ id: 0, title: `Search for “${term}”`, query: term }, ...matchingGames]
    : [];

  return (
    <search className={`relative mt-4 w-full max-w-[35rem] ${onSearch ? "!mt-0 !max-w-none" : ""}`}>
      <form
        ref={formRef}
        className={appearance === "edge" ? "flex min-h-12 items-stretch bg-background text-muted-foreground focus-within:bg-card focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring" : appearance === "hero" ? "flex items-center gap-2 rounded-lg border border-input bg-background p-1.5 pl-3 text-muted-foreground focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30" : onSearch ? "flex items-center gap-3 bg-background px-4 py-2 text-muted-foreground focus-within:bg-card focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring md:px-6" : "flex items-center gap-3 rounded-xl border border-input bg-card p-1 pl-4 text-muted-foreground focus-within:border-ring focus-within:ring-1 focus-within:ring-ring"}
        onSubmit={(event) => {
          event.preventDefault();
          search(term);
        }}
      >
        <Combobox<SearchSuggestion>
          autoHighlight
          filter={null}
          inputValue={query}
          onInputValueChange={setQuery}
          items={suggestions}
          itemToStringLabel={(item) => item.title}
          itemToStringValue={(item) => String(item.id)}
          open={catalogSuggestions && open && Boolean(term)}
          onOpenChange={setOpen}
          value={null}
          onValueChange={(item) => {
            if (!item) return;
            if (item.query) search(item.query);
            else if (onSelectGame) onSelectGame(item.id);
            else void navigate({ to: "/games/$id", params: { id: String(item.id) } });
          }}
        >
          <ComboboxInput
            aria-label={ariaLabel}
            className={`min-h-12 w-full min-w-0 bg-transparent has-[[data-slot=input-group-control]:focus-visible]:border-transparent has-[[data-slot=input-group-control]:focus-visible]:ring-0 [&_input]:h-full [&_input]:text-base [&_input]:placeholder:text-muted-foreground ${appearance === "hero" || appearance === "edge" ? "border-0 shadow-none dark:bg-transparent" : ""} ${appearance === "edge" ? "h-auto rounded-none pl-4 md:pl-6" : ""}`}
            maxLength={100}
            placeholder={placeholder}
            showTrigger={false}
            enterKeyHint="search"
            onKeyDown={(event) => {
              if (
                event.key === "Enter" &&
                !event.nativeEvent.isComposing &&
                !event.currentTarget.getAttribute("aria-activedescendant")
              ) {
                event.preventDefault();
                event.currentTarget.form?.requestSubmit();
              }
            }}
          >
            <InputGroupAddon>
              <Search aria-hidden />
            </InputGroupAddon>
          </ComboboxInput>
          <ComboboxContent
            anchor={appearance === "edge" ? formRef : undefined}
            sideOffset={appearance === "edge" ? 0 : 6}
            className={appearance === "edge" ? "w-(--anchor-width) min-w-(--anchor-width) rounded-none border border-t-0 border-border bg-popover shadow-none ring-0" : "min-w-(--anchor-width)"}
          >
            <ComboboxList className={appearance === "edge" ? "p-0" : undefined}>
              {(item: SearchSuggestion) => (
                <ComboboxItem key={item.id} value={item} className={appearance === "edge" ? "min-h-12 cursor-pointer rounded-none px-4 text-sm md:px-6" : "min-h-10 cursor-pointer px-2.5"}>
                  {item.query && appearance === "edge" && <Search className="text-muted-foreground" aria-hidden />}
                  {!item.query && (
                    <span
                      className="relative aspect-[460/215] w-16 shrink-0 overflow-hidden rounded border border-border bg-card"
                      aria-hidden="true"
                    >
                      <GameArtwork game={{ app_id: item.id, image_url: item.imageUrl ?? null }} />
                    </span>
                  )}
                  <span className="min-w-0 truncate">{item.title}</span>
                  {item.query && <ArrowRight className="ml-auto" aria-hidden />}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
        {onSearch && (
          <Button type="submit" variant={appearance === "hero" ? "default" : appearance === "edge" ? "ghost" : "outline"} size="sm" className={appearance === "edge" ? `${edgeToolbarButtonClassName} text-foreground` : "min-h-10 shrink-0 cursor-pointer rounded-md px-4"}>
            Search
          </Button>
        )}
      </form>
    </search>
  );
}
export function MultiSelectFilter({ label, name, options, value, onChange }: {
  label: string; name: string; options: Record<string, string>; value: string | null;
  onChange: (field: { name: string; value: string }) => void;
}) {
  const selected = readFilterValues(value ?? undefined);
  const choices = Object.entries(options).filter(([key]) => key !== "all");
  const id = useId();
  return <UIField className={fieldLabelClassName}>
    <FieldLabel htmlFor={id}>{label}</FieldLabel>
    <Popover>
      <PopoverTrigger id={id} render={<Button type="button" variant="outline" className="h-7 w-full justify-between rounded-lg border-input bg-background px-2 py-1.5 text-xs font-normal text-foreground" />} aria-label={`${label}: ${selected.length ? `${selected.length} selected` : "any"}`}>
        <span className="truncate">{selected.length ? selected.map((key) => options[key] ?? key).join(", ") : options.all ?? "Any"}</span>
        <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="start" className="max-h-72 w-64 overflow-y-auto">
        <fieldset className="grid gap-1"><legend className="sr-only">{label}</legend>
          {choices.map(([key, text], index) => <label key={key} htmlFor={`${id}-${index}`} className="flex min-h-9 cursor-pointer items-center gap-3 rounded px-2 hover:bg-muted">
            <Checkbox id={`${id}-${index}`} checked={selected.includes(key)} onCheckedChange={(checked) => onChange({ name, value: writeFilterValues(checked ? [...selected, key] : selected.filter((item) => item !== key)) })} />{text}
          </label>)}
        </fieldset>
        {selected.length > 0 && <Button type="button" size="sm" variant="ghost" onClick={() => onChange({ name, value: "" })}>Clear selection</Button>}
      </PopoverContent>
    </Popover>
  </UIField>;
}

type FilterSelectProps =
  | (React.ComponentProps<typeof Select> & { multiple?: false })
  | (React.ComponentProps<typeof MultiSelectFilter> & { multiple: true });

export function FilterSelect(props: FilterSelectProps) {
  if (props.multiple) {
    const { multiple: _multiple, ...filter } = props;
    return <MultiSelectFilter {...filter} />;
  }
  const { multiple: _multiple, ...filter } = props;
  return <Select {...filter} />;
}

export function Select({
  label,
  name,
  options,
  value,
  required,
  onChange,
}: {
  label: string;
  name: string;
  options: Record<string, string>;
  value?: string;
  required?: boolean;
  onChange?: (field: { name: string; value: string }) => void;
}) {
  const id = useId();
  const initialValue = value ?? Object.keys(options)[0] ?? "";
  return (
    <UIField className={fieldLabelClassName}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <SelectOptions
        id={id}
        name={name}
        options={Object.entries(options).map(([key, title]) => ({ value: key, label: title }))}
        value={onChange ? initialValue : undefined}
        defaultValue={onChange ? undefined : initialValue}
        onValueChange={onChange ? (value) => onChange({ name, value }) : undefined}
        required={required}
      />
    </UIField>
  );
}

function SelectOptions({
  id,
  name,
  required,
  options,
  onValueChange,
  value,
  defaultValue,
}: {
  id: string;
  name?: string;
  required?: boolean;
  options: { value: string; label: string }[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
}) {
  return (
    <UISelect
      name={name}
      items={options}
      required={required}
      value={value}
      defaultValue={defaultValue}
      modal={false}
      onValueChange={(value) => {
        if (value !== null) onValueChange?.(value);
      }}
    >
      <SelectTrigger id={id} className="h-11 rounded-lg border-input bg-background text-foreground">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false}>
        {options.map(({ value, label }) => (
          <SelectItem key={value} value={value} className="data-selected:bg-accent data-selected:text-(--link)">
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </UISelect>
  );
}

export function Field({ label, ...props }: React.ComponentProps<typeof Input> & { label: string }) {
  const id = useId();
  return (
    <UIField className={fieldLabelClassName}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input className={inputClassName} {...props} id={id} />
    </UIField>
  );
}
export function Pagination({
  path,
  query,
  next,
  totalPages,
  pending = false,
  hash = "",
  label = "Pagination",
  className = "",
  preserveScroll = false,
  onPageNavigate,
  alwaysShow = false,
}: {
  path: string;
  query: URLSearchParams;
  next?: boolean;
  totalPages?: number;
  pending?: boolean;
  hash?: string;
  label?: string;
  className?: string;
  preserveScroll?: boolean;
  onPageNavigate?: (page: number) => void;
  alwaysShow?: boolean;
}) {
  const navigate = useNavigate();
  const page = Math.max(1, Number(query.get("page")) || 1);
  if (!alwaysShow && page === 1 && !next && !(totalPages && totalPages > 1)) return null;
  const hasNext = totalPages ? page < totalPages : Boolean(next);
  const lastKnownPage = totalPages ?? page + Number(hasNext);
  const pages = totalPages
    ? Array.from({ length: Math.min(3, totalPages) }, (_, index) => Math.max(1, Math.min(page - 1, totalPages - 2)) + index)
    : [...new Set([1, page - 1, page, page + 1])].filter((number) => number > 0 && number <= lastKnownPage);

  function pageLink(target: number, disabled = false) {
    if (disabled) return { "aria-disabled": true as const, tabIndex: -1, className: "opacity-50" };
    const params = new URLSearchParams(query);
    if (target > 1) params.set("page", String(target));
    else params.delete("page");
    const hashId = hash.replace(/^#/, "");
    return {
      href: `${path}${params.size ? `?${params}` : ""}${hashId ? `#${hashId}` : ""}`,
      onClick(event: React.MouseEvent<HTMLAnchorElement>) {
        if (
          event.defaultPrevented ||
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        )
          return;
        event.preventDefault();
        onPageNavigate?.(target);
        void navigate({ to: path, search: Object.fromEntries(params), hash: hashId, resetScroll: !preserveScroll });
      },
    };
  }

  return (
    <UIPagination
      className={`my-5 flex min-h-14 items-center justify-center gap-4 text-sm text-muted-foreground ${className}`}
      aria-label={label}
    >
      <PaginationContent className="flex-wrap justify-center">
        <PaginationItem>
          <PaginationPrevious {...pageLink(page - 1, page <= 1 || pending)} />
        </PaginationItem>
        {totalPages && pages[0] > 1 && (
          <PaginationItem className="flex items-center">
            <PaginationLink aria-label="Go to page 1" {...pageLink(1, pending)}>1</PaginationLink>
            {pages[0] > 2 && (pages[0] === 3
              ? <PaginationLink aria-label="Go to page 2" {...pageLink(2, pending)}>2</PaginationLink>
              : <PaginationEllipsis />)}
          </PaginationItem>
        )}
        {pages.map((number, index) => (
          <PaginationItem key={number} className="flex items-center">
            {index > 0 && number - pages[index - 1] > 1 && <PaginationEllipsis />}
            <PaginationLink
              isActive={number === page}
              aria-label={`Go to page ${number}`}
              {...pageLink(number, pending)}
            >
              {number}
            </PaginationLink>
          </PaginationItem>
        ))}
        {totalPages && pages[pages.length - 1] < totalPages && (
          <PaginationItem><PaginationEllipsis /></PaginationItem>
        )}
        <PaginationItem>
          <PaginationNext {...pageLink(page + 1, !hasNext || pending)} />
        </PaginationItem>
      </PaginationContent>
    </UIPagination>
  );
}

export function Library() {
  usePageMeta({
    title: "Library",
    description: "Browse your Steam library and wishlist with Linux and Steam Deck compatibility ratings.",
    noindex: true,
  });
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const navigate = useNavigate();
  const query = useSearchParams();
  const path = "/library";
  const view = query.get("view") === "wishlist" ? "wishlist" : "owned";
  const filters = new URLSearchParams(query);
  for (const name of ["genre", "antiCheat", "minRecommended"]) filters.delete(name);
  filters.set("view", view);
  if (!filters.has("sort")) filters.set("sort", "title");
  const searchTerm = filters.get("q") ?? "";
  const grid = filters.get("layout") !== "list";
  const sortOptions = [
    { value: "popular", label: "Most reports" },
    { value: "recent", label: "Recently tested" },
    { value: "release", label: "Release date" },
    { value: "title", label: "Title A–Z" },
    { value: "rating", label: "Compatibility rating" },
  ];
  if (view === "owned") sortOptions.push({ value: "playtime", label: "Hours played" });
  const sort = filters.get("sort") ?? "popular";
  const linkedSorts: Record<string, string> = {
    recommended: "Most recommendations",
    mostBlocked: "Most failed launches",
    match: "Text match",
  };
  if (Object.hasOwn(linkedSorts, sort)) sortOptions.push({ value: sort, label: linkedSorts[sort] });
  const result = useResource<{ items: Game[]; hasNext: boolean; message?: string; total?: number }>(
    `/api/library?${filters}`, refresh,
  );
  function applyFilters(term: string, field?: { name: string; value: string }) {
    const next = new URLSearchParams(filters);
    if (term.trim()) next.set("q", term);
    else next.delete("q");
    if (field) {
      const { name, value } = field;
      if (!value || value === "all") next.delete(name);
      else next.set(name, value);
    }
    if (next.toString() === filters.toString()) return;
    next.delete("page");
    void navigate({ to: path, search: Object.fromEntries(next), resetScroll: false, replace: !field });
  }

  function changeFilter(field: { name: string; value: string }) {
    applyFilters(searchTerm, field);
  }

  function changeLayout(showGrid: boolean) {
    if (showGrid === grid) return;
    const next = new URLSearchParams(filters);
    if (showGrid) next.delete("layout");
    else next.set("layout", "list");
    next.delete("page");
    void navigate({ to: path, search: Object.fromEntries(next), resetScroll: false });
  }
  return (
    <PageShell className="py-0 pb-0 sm:py-0 sm:pb-0">
      <h1 className="sr-only">Library</h1>
      {result.error instanceof RequestError && result.error.status === 401 ? (
        <section className="flex items-center justify-between gap-6 rounded-2xl border border-border bg-card p-6 max-[520px]:flex-col max-[520px]:items-start">
          <div>
            <h2 className="text-xl font-semibold">Connect your Steam account</h2>
            <p className="mt-1.5 text-muted-foreground">Sign in with Steam to browse your library and wishlist.</p>
          </div>
          <a href={signIn(`${path}?${filters}`)} className={filledActionLinkClassName}>
            Sign in with Steam
          </a>
        </section>
      ) : (
        <>
          <Tabs
            value={view}
            className="-mx-4 -mt-4 border-b border-border md:-mx-6 md:-mt-6"
            onValueChange={(value) => {
              if (value !== "owned" && value !== "wishlist") return;
              const next = new URLSearchParams(filters);
              next.set("view", value);
              next.delete("page");
              if (value === "wishlist" && next.get("sort") === "playtime") next.delete("sort");
              void navigate({
                to: path,
                search: Object.fromEntries(next),
                resetScroll: false,
              });
            }}
          >
            <TabsList
              aria-label="Library views"
              variant="line"
              className="!h-12 w-full justify-start gap-0 p-0"
            >
              <TabsTrigger value="owned" className="h-full min-w-0 flex-1 rounded-none px-4 text-sm after:!bottom-0 md:px-6">
                Steam library
              </TabsTrigger>
              <TabsTrigger value="wishlist" className="h-full min-w-0 flex-1 rounded-none px-4 text-sm after:!bottom-0 md:px-6">
                Steam wishlist
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <div className="-mx-4 border-b border-border md:-mx-6">
            <SearchBox appearance="edge" initialQuery={searchTerm} onSearch={(term) => applyFilters(term)} catalogSuggestions={false} />
          </div>
          <div>
            <FilterDock id="library-filters" open={filtersOpen} onClose={() => setFiltersOpen(false)}>
              <div className="grid gap-4">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm text-muted-foreground">Library filters</span>
                  <NavLink className={textLinkClassName} href={`${path}?view=${view}`}>
                    Clear
                  </NavLink>
                </div>
                <FilterSelect
                  label="Sort by"
                  name="sort"
                  options={Object.fromEntries(sortOptions.map(({ value, label }) => [value, label]))}
                  value={sortOptions.some(({ value }) => value === sort) ? sort : "popular"}
                  onChange={changeFilter}
                />
                <FilterSelect multiple
                  label="Steam Deck status"
                  name="deck"
                  onChange={changeFilter}
                  options={{ all: "Any status", ...deckStatuses }}
                  value={filters.get("deck") ?? "all"}
                />
                <FilterSelect
                  label="Linux support"
                  name="native"
                  onChange={changeFilter}
                  value={filters.get("native") ?? "all"}
                  options={{ all: "Any", native: "Native Linux", proton: "Windows build" }}
                />
                <FilterSelect multiple
                  label="Compatibility badge"
                  name="tier"
                  onChange={changeFilter}
                  value={filters.get("tier") ?? "all"}
                  options={{ all: "Any badge", ...compatibilityTiers }}
                />
                <FilterSelect
                  label="Community results"
                  name="compatibility"
                  onChange={changeFilter}
                  value={filters.get("compatibility") ?? "all"}
                  options={{
                    all: "Any",
                    playable: "Mostly playable",
                    issues: "Mostly issues",
                    unreported: "No reports",
                  }}
                />
                <ProtonDBSettingsLink />
              </div>
            </FilterDock>
            <section className="@container min-w-0" aria-labelledby="library-results-title">
              <header className="-mx-4 mb-2 flex min-h-12 items-stretch justify-between border-b border-border md:-mx-6">
                <h2 id="library-results-title" className="sr-only">Library results</h2>
                <fieldset className="flex items-center gap-1 pl-4 md:pl-6">
                  <legend className="sr-only">Game layout</legend>
                  <Button type="button" size="icon-sm" variant={grid ? "secondary" : "ghost"} aria-label="Grid view" title="Grid view" aria-pressed={grid} onClick={() => changeLayout(true)}><LayoutGrid aria-hidden /></Button>
                  <Button type="button" size="icon-sm" variant={!grid ? "secondary" : "ghost"} aria-label="List view" title="List view" aria-pressed={!grid} onClick={() => changeLayout(false)}><List aria-hidden /></Button>
                </fieldset>
                <Button type="button" variant={filtersOpen ? "secondary" : "ghost"} size="sm" className={edgeToolbarButtonClassName} aria-expanded={filtersOpen} aria-controls="library-filters" onClick={() => setFiltersOpen(!filtersOpen)}><SlidersHorizontal aria-hidden /> Filters</Button>
              </header>
              {result.data ? (
                result.data.items.length ? (
                  <GameGrid games={result.data.items} variant={grid ? undefined : "rows"} libraryView={grid ? "grid" : "list"} />
                ) : result.data.message ? (
                  <EmptyState
                    title="Couldn’t load your Steam list"
                    description="Steam couldn’t return this list. Check your Steam privacy settings and try again."
                    action={<div className="flex flex-wrap justify-center gap-2"><Button type="button" variant="outline" onClick={() => setRefresh((value) => value + 1)}>Try again</Button><Button nativeButton={false} variant="ghost" render={<NavLink href="/help" />}>Get help</Button></div>}
                  />
                ) : (
                  <EmptyState
                    title={searchTerm || filters.get("tier") || filters.get("deck") || filters.get("native") || filters.get("compatibility") ? "No matching games" : `Your Steam ${view === "wishlist" ? "wishlist" : "library"} is empty`}
                    description={searchTerm || filters.get("tier") || filters.get("deck") || filters.get("native") || filters.get("compatibility") ? "Try another search or clear your filters." : "Games will appear here when Steam returns them."}
                    action={(searchTerm || filters.get("tier") || filters.get("deck") || filters.get("native") || filters.get("compatibility")) ? <Button nativeButton={false} variant="outline" render={<NavLink href={`${path}?view=${view}`} />}>Clear filters</Button> : undefined}
                  />
                )
              ) : result.error ? (
                <EmptyState title="Couldn’t load your library" description={result.error.message} action={<Button type="button" variant="outline" onClick={() => setRefresh((value) => value + 1)}>Try again</Button>} />
              ) : <Loading variant="catalog" />}
              <Pagination path={path} query={filters} next={result.data?.hasNext} className="sticky bottom-0 z-20 !my-0 -mx-4 !w-auto border-t border-border bg-background/95 py-2 backdrop-blur md:-mx-6" />
            </section>
          </div>
        </>
      )}
    </PageShell>
  );
}
