import { compatibilityTiers, deckStatuses } from "@protonlog/catalog";
import { createFileRoute } from "@tanstack/react-router";
import { PageShell } from "../../components/page-shell";
import { GameArtwork } from "../../components/game-artwork";
import { Badge } from "../../features/catalog/catalog";
import { date, type Game, Loading, NavLink, useResource } from "../../lib/api";
import { usePageMeta } from "../../lib/seo";

export const Route = createFileRoute("/dashboard/")({ component: Dashboard });

type Coverage = { tiers: Record<string, number>; deck: Record<string, number>; recommended: Record<1 | 2 | 3, number> };

function Breakdown({ title, description, values, labels, parameter }: { title: string; description: string; values: Record<string, number>; labels: Record<string, string>; parameter: string }) {
  const total = Object.values(values).reduce((sum, count) => sum + count, 0);
  return (
    <section className="min-w-0 border-t border-border pt-5">
      <h2 className="font-semibold">{title}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      <ul className="mt-5 grid gap-3">
        {Object.entries(labels).map(([key, label]) => {
          const count = values[key] ?? 0;
          return <li key={key}>
            <NavLink href={`/explore?${parameter}=${key}`} className="group grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-sm hover:text-primary">
              <span>{label}</span><span className="tabular-nums text-muted-foreground">{count.toLocaleString()}</span>
              <span className="col-span-2 h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true"><span className="block h-full rounded-full bg-foreground/60" style={{ width: `${total ? count / total * 100 : 0}%` }} /></span>
            </NavLink>
          </li>;
        })}
      </ul>
    </section>
  );
}

function Dashboard() {
  usePageMeta({
    title: "Stats",
    description:
      "Community totals, compatibility ratings, Steam Deck status coverage, and the most reported Steam games on ProtonLog.",
  });
  const totals = useResource<{ games: number; reports: number; latest: number | null }>("/api/stats");
  const coverage = useResource<Coverage>("/api/coverage");
  const games = useResource<{ items: Game[] }>("/api/catalog?sort=popular");
  const catalogTotal = coverage.data ? Object.values(coverage.data.tiers).reduce((sum, count) => sum + count, 0) : 0;
  return (
    <PageShell>
      <h1 className="sr-only">Stats</h1>
      {totals.data ? <section aria-label="Community totals" className="mb-10 grid grid-cols-2 gap-x-4 gap-y-6 border-y border-border py-5 @lg:grid-cols-4">
        <NavLink href="/activity" className="grid gap-1 hover:text-primary"><span className="text-sm text-muted-foreground">Published reports</span><strong className="text-2xl font-semibold tabular-nums">{totals.data.reports.toLocaleString()}</strong></NavLink>
        <NavLink href="/explore?sort=popular" className="grid gap-1 hover:text-primary"><span className="text-sm text-muted-foreground">Games with reports</span><strong className="text-2xl font-semibold tabular-nums">{totals.data.games.toLocaleString()}</strong></NavLink>
        <NavLink href="/explore" className="grid gap-1 hover:text-primary"><span className="text-sm text-muted-foreground">Games in catalog</span><strong className="text-2xl font-semibold tabular-nums">{coverage.data ? catalogTotal.toLocaleString() : "—"}</strong></NavLink>
        <NavLink href="/activity" className="grid gap-1 hover:text-primary"><span className="text-sm text-muted-foreground">Latest test</span><strong className="text-lg font-semibold tabular-nums">{totals.data.latest ? date(totals.data.latest) : "—"}</strong></NavLink>
      </section> : <div className="mb-8"><Loading error={totals.error} /></div>}
      {coverage.data ? <div className="grid gap-8 @2xl:grid-cols-2">
        <Breakdown title="Compatibility badges" description="Games by their community compatibility rating." values={coverage.data.tiers} labels={compatibilityTiers} parameter="tier" />
        <Breakdown title="Steam Deck" description="Games by their Steam Deck compatibility status." values={coverage.data.deck} labels={deckStatuses} parameter="deck" />
        <section className="border-t border-border pt-5 @2xl:col-span-2">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><div><h2 className="font-semibold">Community recommendations</h2><p className="mt-1 text-sm text-muted-foreground">Games with reports that worked with or without tweaks.</p></div><NavLink href="/explore?sort=mostBlocked" className="text-sm text-muted-foreground hover:text-foreground">Browse failed launches →</NavLink></div>
          <div className="mt-5 grid grid-cols-3 gap-4">{([1, 2, 3] as const).map((minimum) => <NavLink key={minimum} href={`/explore?sort=recommended&minRecommended=${minimum}`} className="grid gap-1 hover:text-primary"><strong className="text-xl tabular-nums">{(coverage.data?.recommended[minimum] ?? 0).toLocaleString()}</strong><span className="text-xs text-muted-foreground">{minimum}+ {minimum === 1 ? "recommendation" : "recommendations"}</span></NavLink>)}</div>
        </section>
      </div> : <Loading error={coverage.error} />}
      <section className="mt-10 border-t border-border pt-5">
        <div className="flex items-baseline justify-between gap-3"><div><h2 className="font-semibold">Most reported games</h2><p className="mt-1 text-sm text-muted-foreground">The games with the most community reports.</p></div><NavLink href="/explore?sort=popular" className="text-sm text-muted-foreground hover:text-foreground">Explore all →</NavLink></div>
        {games.data ? games.data.items.length ? <ol className="mt-4">{games.data.items.slice(0, 5).map((game, index) => <li key={game.app_id}><NavLink href={`/games/${game.app_id}`} className="grid grid-cols-[1.5rem_4.5rem_minmax(0,1fr)_auto] items-center gap-3 border-b border-border py-3 text-sm hover:bg-card"><span className="text-muted-foreground tabular-nums">{index + 1}</span><span className="relative aspect-[460/215] overflow-hidden rounded bg-card"><GameArtwork game={game} /></span><span className="min-w-0 truncate font-medium">{game.title}</span><span className="flex flex-col items-end gap-1"><Badge tier={game.tier} /><span className="text-xs tabular-nums text-muted-foreground">{(game.reportCount ?? 0).toLocaleString()} reports</span></span></NavLink></li>)}</ol> : <p className="mt-4 text-sm text-muted-foreground">No games available yet.</p> : <div className="mt-4"><Loading error={games.error} /></div>}
      </section>
    </PageShell>
  );
}
