import { Avatar, AvatarFallback, AvatarImage } from "@protonlog/ui/components/avatar";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { useState } from "react";
import { PageShell } from "../../../components/page-shell";
import { ReportActions } from "../../../components/report-actions";
import { SuccessAlert } from "../../../components/widgets";
import { Pagination } from "../../../features/catalog/catalog";
import { ReportCard } from "../../../features/game/game";
import { date, Loading, type Report, type Session, useResource, useSearchParams } from "../../../lib/api";
import { usePageMeta } from "../../../lib/seo";

export const Route = createFileRoute("/contributors/$id/")({ component: Contributor });

type ContributorReport = Omit<
  Report,
  "author_name" | "author_steam_id" | "author_avatar" | "author_report_count"
>;

type ContributorData = {
  display_name: string;
  avatar: string | null;
  reports: ContributorReport[];
  hasNext: boolean;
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
        <p className="text-xs text-muted-foreground">{data.is_self ? "Your profile" : "Community contributor"}</p>
        <h1 className="mt-1 break-words text-2xl font-semibold tracking-tight @md:text-3xl">{data.display_name}</h1>
      </div>
    </div>
  );
}

function ProfileReports({
  profileId,
  data,
  user,
  onDeleted,
}: {
  profileId: string;
  data: ContributorData;
  user?: Session | null;
  onDeleted: () => void;
}) {
  if (!data.reports.length)
    return (
      <p className="px-4 py-10 text-sm text-muted-foreground md:px-6">
        {data.is_self ? "You haven’t submitted any reports yet." : "No published reports yet."}
      </p>
    );
  return (
    <ol className="grid content-start gap-2 [&>li]:rounded-none [&>li]:border-x-0">
      {data.reports.map((report) => {
        const cardReport: Report = {
          ...report,
          author_name: data.display_name,
          author_steam_id: profileId,
          author_avatar: data.avatar,
          author_report_count: data.stats.published_reports,
        };
        return (
          <ReportCard
            key={report.id}
            report={cardReport}
            user={user}
            showGameTitle
            actions={
              data.is_self ? (
                <ReportActions report={cardReport} user={user} onDeleted={onDeleted} />
              ) : undefined
            }
          />
        );
      })}
    </ol>
  );
}

function Contributor() {
  const { id } = Route.useParams();
  const query = useSearchParams();
  const navigate = useNavigate();
  const [refresh, setRefresh] = useState(0);
  const result = useResource<ContributorData>(`/api/contributors/${id}?${query}`, refresh, true);
  const session = useResource<Session | null>("/api/session");
  const profile = result.data;
  usePageMeta({
    title: profile ? `${profile.display_name} — ProtonLog contributor` : "Profile",
    description: profile
      ? `Linux and Steam Deck compatibility reports for Steam games shared by ${profile.display_name}.`
      : "Compatibility reports shared by a ProtonLog contributor.",
  });
  const page = Math.max(1, Number(query.get("page")) || 1);
  function handleReportDeleted() {
    if (profile && profile.reports.length <= 1 && page > 1) {
      const next = new URLSearchParams(query);
      if (page === 2) next.delete("page");
      else next.set("page", String(page - 1));
      void navigate({ to: "/contributors/$id", params: { id }, search: Object.fromEntries(next), resetScroll: false });
      return;
    }
    setRefresh((value) => value + 1);
  }
  const reportSection = profile && (
    <section className="min-w-0 scroll-mt-20" id="reports" aria-labelledby="profile-reports">
      <header className="flex min-h-14 flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3 md:px-6">
        <h2 id="profile-reports" className="text-base font-semibold">
          {profile.is_self ? "Your reports" : "Published reports"}
        </h2>
        <span className="text-xs text-muted-foreground">{profile.reports.length} on this page</span>
      </header>
      <ProfileReports profileId={id} data={profile} user={session.data} onDeleted={handleReportDeleted} />
      <Pagination
        path={`/contributors/${id}`}
        query={query}
        next={profile.hasNext}
        label="Profile report pages"
        className="!my-0 border-t border-border py-2"
      />
    </section>
  );
  return (
    <PageShell className="py-0 sm:py-0">
      {profile ? (
        <div className="-mx-4 -mt-4 md:-mx-6 md:-mt-6">
          <header className="border-b border-border px-4 py-7 md:px-6">
            <div className="flex min-w-0 flex-wrap items-start justify-between gap-4">
              <Identity data={profile} />
              <a
                href={`https://steamcommunity.com/profiles/${id}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex min-h-8 shrink-0 items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
              >
                Steam profile <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </div>
            <ProfileStats stats={profile.stats} />
          </header>
          {profile.is_self && query.get("status") === "report-saved" && (
            <div className="border-b border-border px-4 py-3 md:px-6">
              <SuccessAlert>Your report was saved.</SuccessAlert>
            </div>
          )}
          {reportSection}
        </div>
      ) : (
        <Loading error={result.error} />
      )}
    </PageShell>
  );
}
