import { Button } from "@protonlog/ui/components/button";
import { useNavigate } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { GameArtwork } from "../../components/game-artwork";
import { EmptyState } from "../../components/widgets";
import { type Game, Loading, NavLink, useResource } from "../../lib/api";
import { usePageMeta } from "../../lib/seo";
import { GameGrid, SearchBox } from "./catalog";

const shortcuts = [
  { label: "Steam Deck Verified", href: "/explore?deck=verified" },
  { label: "Native Linux", href: "/explore?native=native" },
];

function HomeHero({ featured, onSearch }: { featured?: Game; onSearch: (query: string) => void }) {
  return (
    <section className="relative -mx-4 -mt-4 border-b border-border bg-black md:-mx-6 md:-mt-6" aria-labelledby="home-title">
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        {featured && <GameArtwork game={featured} backdrop />}
        <div className="absolute inset-0 bg-black/70" />
      </div>
      <div className="relative flex min-h-80 flex-col items-center justify-center gap-4 px-4 py-10 text-white md:px-6">
        <div className="text-center">
          <h1 id="home-title" className="mx-auto text-3xl font-semibold tracking-tight @2xl:text-4xl">Will it run on Linux?</h1>
          <p className="mt-2 text-sm leading-relaxed text-white/80">Find community compatibility reports for Linux and Steam Deck.</p>
        </div>
        <div className="w-full max-w-xl text-foreground"><SearchBox appearance="hero" onSearch={onSearch} /></div>
        <nav aria-label="Explore shortcuts" className="flex flex-wrap justify-center gap-2">
          {shortcuts.map(({ href, label }) => (
            <Button key={href} size="sm" variant="outline" nativeButton={false} render={<NavLink href={href} />}>{label}</Button>
          ))}
        </nav>
        {featured && <NavLink className="inline-flex min-h-8 w-fit items-center gap-1.5 text-xs text-white/80 hover:text-white hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white" href={`/games/${featured.app_id}`}>Featured: {featured.title}<ArrowUpRight size={14} aria-hidden="true" /></NavLink>}
      </div>
    </section>
  );
}

const sectionClass = "@container -mx-4 min-w-0 border-b border-border md:-mx-6";
const sectionHeaderClass = "flex min-h-14 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-b border-border px-4 py-3 md:px-6";
const sectionLinkClass = "inline-flex min-h-8 items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring";

function GameSection({ id, title, href, link, games, error, empty, description, external = false, rows = false }: {
  id: string; title: string; href: string; link: string; games?: Game[]; error?: Error;
  empty: string; description?: string; external?: boolean; rows?: boolean;
}) {
  const label = <>{link}{external ? <ArrowUpRight size={15} aria-hidden="true" /> : <ArrowRight size={15} aria-hidden="true" />}</>;
  return (
    <section className={sectionClass} aria-labelledby={id}>
      <header className={sectionHeaderClass}>
        <div className="min-w-0">
          <h2 id={id} className="text-base font-semibold tracking-tight">{title}</h2>
          {description && <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>}
        </div>
        {external ? <a href={href} target="_blank" rel="noreferrer" className={sectionLinkClass}>{label}</a>
          : <NavLink href={href} className={sectionLinkClass}>{label}</NavLink>}
      </header>
      <div className="px-4 py-4 md:px-6">
        {games?.length ? <GameGrid games={games} {...(rows ? { variant: "rows" as const } : { libraryView: "grid" as const })} />
          : games ? <EmptyState title={empty} description="Games will appear here when available." />
          : <Loading variant={rows ? undefined : "catalog"} error={error} />}
      </div>
    </section>
  );
}

export function Home() {
  usePageMeta({
    title: "ProtonLog — Steam compatibility for Linux and Steam Deck",
    description:
      "Find community compatibility reports, Proton versions, fixes, and Steam Deck status for Steam games on Linux.",
  });
  const navigate = useNavigate();
  const [featuredRoll] = useState(() => Math.random());
  const popular = useResource<{ items: Game[] }>("/api/catalog");
  const steamPopular = useResource<{ items: Game[] }>("/api/steam/most-played");
  const recent = useResource<{ items: Game[] }>("/api/catalog?sort=recent");
  const outOfBox = useResource<{ items: Game[] }>("/api/catalog?tier=platinum");
  const stats = useResource<{ games: number; reports: number }>("/api/stats");
  const featured = popular.data?.items[Math.floor(featuredRoll * popular.data.items.length)];
  const recentlyTested = recent.data?.items.filter((game) => (game.reportCount ?? 0) > 0).slice(0, 4);

  return (
    <main className="@container mx-auto w-full min-w-0 max-w-5xl flex-1" id="main">
      <HomeHero featured={featured} onSearch={(q) => void navigate({ to: "/explore", search: q ? { q } : {} })} />

      <GameSection id="steam-most-played" title="Most played on Steam" description="Steam chart · all platforms" href="https://store.steampowered.com/charts/mostplayed" link="Steam charts" games={steamPopular.data?.items} error={steamPopular.error} empty="No Steam chart games are available right now" external />
      <GameSection id="home-popular" title="Most reported" href="/explore" link="Explore all games" games={popular.data?.items.slice(0, 8)} error={popular.error} empty="No games yet" />
      <GameSection id="home-out-of-box" title="Works out of the box" href="/explore?tier=platinum" link="Browse Platinum games" games={outOfBox.data?.items.slice(0, 4)} error={outOfBox.error} empty="No Platinum games yet" />
      <GameSection id="home-recent" title="Recently tested" href="/explore?sort=recent" link="Browse recent tests" games={recentlyTested} error={recent.error} empty="No recent tests" rows />
      {stats.data && (
        <section aria-label="Catalog statistics" className="-mx-4 grid grid-cols-2 border-b border-border md:-mx-6">
          <NavLink href="/activity" className="grid gap-1 border-r border-border px-4 py-5 text-sm text-muted-foreground hover:bg-card hover:text-foreground md:px-6">
            <strong className="text-xl font-semibold tabular-nums text-foreground">{stats.data.reports.toLocaleString()}</strong>Compatibility reports
          </NavLink>
          <NavLink href="/dashboard" className="grid gap-1 px-4 py-5 text-sm text-muted-foreground hover:bg-card hover:text-foreground md:px-6">
            <strong className="text-xl font-semibold tabular-nums text-foreground">{stats.data.games.toLocaleString()}</strong>Games with reports
          </NavLink>
        </section>
      )}
    </main>
  );
}
