import { outcomes, platforms, runners } from "@protonlog/catalog";
import { Avatar, AvatarFallback, AvatarImage } from "@protonlog/ui/components/avatar";
import { Badge } from "@protonlog/ui/components/badge";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { GameArtwork } from "../../../components/game-artwork";
import { PageShell } from "../../../components/page-shell";
import { Pagination, statusBadgeClassName } from "../../../features/catalog/catalog";
import { date, Loading, NavLink, permalink, type Report, useResource, useSearchParams } from "../../../lib/api";

export const Route = createFileRoute("/contributors/$id/")({ component: Contributor });

type ContributorData = {
  display_name: string; avatar: string | null; reports: Report[]; hasNext: boolean;
  is_self: boolean;
  stats: { published_reports: number; games_tested: number; latest_report: number | null };
};

function ProfileStats({ stats }: { stats: ContributorData["stats"] }) {
  const items = [
    { label: "Published reports", value: stats.published_reports.toLocaleString() },
    { label: "Games tested", value: stats.games_tested.toLocaleString() },
    { label: "Latest report", value: stats.latest_report === null ? "—" : date(stats.latest_report) },
  ];
  return (
    <dl className="mt-5 grid grid-cols-3 gap-3 border-t border-border pt-4">
      {items.map(({ label, value }) => (
        <div key={label} className="min-w-0">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 text-sm font-semibold tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Identity({ data }: { data: ContributorData }) {
  return (
    <div className="flex min-w-0 items-center gap-4">
      <Avatar className="size-16 shrink-0 @md:size-20">
        {data.avatar && <AvatarImage src={data.avatar} alt="" />}
        <AvatarFallback className="text-xl font-semibold">{data.display_name.charAt(0).toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{data.is_self ? "Your public profile" : "Community contributor"}</p>
        <h1 className="mt-1 break-words text-2xl font-semibold tracking-tight @md:text-3xl">{data.display_name}</h1>
      </div>
    </div>
  );
}

function ProfileNotice({ data }: { data: ContributorData }) {
  if (!data.is_self || data.stats.published_reports > 0) return null;
  return (
    <p className="border-b border-border px-4 py-3 text-sm text-muted-foreground md:px-6">
      This is how your public profile looks. Publish your first report to make it visible to everyone.
    </p>
  );
}

function ProfileReports({ reports }: { reports: Report[] }) {
  if (!reports.length) return <p className="px-4 py-10 text-sm text-muted-foreground md:px-6">No published reports yet.</p>;
  return (
    <ol className="divide-y divide-border">
      {reports.map((report) => (
        <li key={report.id}>
          <NavLink href={permalink(report.app_id, report.short_id)} className="group flex h-full min-w-0 items-center gap-4 px-4 py-4 hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring md:px-6">
            <div className="relative hidden aspect-[460/215] w-28 shrink-0 overflow-hidden bg-muted @sm:block"><GameArtwork game={{ app_id: report.app_id, image_url: `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${report.app_id}/header.jpg` }} /></div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
                <h3 className="min-w-0 break-words text-sm font-semibold group-hover:underline">{report.title ?? `Steam app ${report.app_id}`}</h3>
                <time className="shrink-0 text-xs text-muted-foreground">{date(report.tested_at)}</time>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{platforms[report.platform as keyof typeof platforms] ?? report.platform} · {runners[report.runner as keyof typeof runners] ?? report.runner}</p>
              <Badge variant="outline" className={`mt-2 ${statusBadgeClassName(report.outcome)}`}>{outcomes[report.outcome as keyof typeof outcomes] ?? report.outcome}</Badge>
            </div>
          </NavLink>
        </li>
      ))}
    </ol>
  );
}

function Contributor() {
  const { id } = Route.useParams();
  const query = useSearchParams();
  const result = useResource<ContributorData>(`/api/contributors/${id}?${query}`);
  const profile = result.data;
  const reportSection = profile && (
    <section className="min-w-0" aria-labelledby="profile-reports">
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 md:px-6">
        <h2 id="profile-reports" className="text-base font-semibold">Published reports</h2>
        <span className="text-xs text-muted-foreground">{profile.reports.length} on this page</span>
      </header>
      <ProfileReports reports={profile.reports} />
      <Pagination path={`/contributors/${id}`} query={query} next={profile.hasNext} className="!my-0 border-t border-border py-2" />
    </section>
  );
  return (
    <PageShell className="py-0 sm:py-0">
      {profile ? (
        <div className="-mx-4 -mt-4 md:-mx-6 md:-mt-6">
            <header className="border-b border-border px-4 py-7 md:px-6">
              <Identity data={profile} />
              <div className="mt-4 flex">
                <a href={`https://steamcommunity.com/profiles/${id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">Steam profile <ArrowUpRight size={14} aria-hidden="true" /></a>
              </div>
              <ProfileStats stats={profile.stats} />
            </header>
          <ProfileNotice data={profile} />
          {reportSection}
        </div>
      ) : <Loading error={result.error} />}
    </PageShell>
  );
}
