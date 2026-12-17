import { outcomes, platforms, runners } from "@protonlog/catalog";
import { Badge } from "@protonlog/ui/components/badge";
import { statusBadgeClassName } from "../features/catalog/catalog";
import { date, NavLink, permalink, type Report } from "../lib/api";
import { GameArtwork } from "./game-artwork";

function dayKey(timestamp: number) {
  const value = new Date(timestamp);
  return Number.isFinite(value.getTime()) ? value.toISOString().slice(0, 10) : "unknown";
}

export function ReportLinks({ reports }: { reports: Report[] }) {
  const days: { key: string; testedAt: number; reports: Report[] }[] = [];
  for (const report of reports) {
    const key = dayKey(report.tested_at);
    const last = days[days.length - 1];
    if (last?.key === key) last.reports.push(report);
    else days.push({ key, testedAt: report.tested_at, reports: [report] });
  }
  return (
    <div className="divide-y divide-border">
      {days.map((day) => (
        <section key={day.key} aria-label={date(day.testedAt)}>
          <h3 className="border-b border-border bg-muted/30 px-4 py-2 text-xs font-medium text-muted-foreground md:px-6">
            <time dateTime={day.key === "unknown" ? undefined : day.key}>{date(day.testedAt)}</time>
          </h3>
          <ol className="divide-y divide-border">
            {day.reports.map((report) => {
              const platform = platforms[report.platform as keyof typeof platforms] ?? report.platform;
              const runner = runners[report.runner as keyof typeof runners] ?? report.runner;
              const outcome = outcomes[report.outcome as keyof typeof outcomes] ?? report.outcome;
              const source = report.source === "protondb" ? "ProtonDB" : "ProtonLog";
              return (
                <li key={report.id}>
                  <NavLink
                    href={permalink(report.app_id, report.short_id)}
                    className="group flex min-w-0 items-center gap-3 px-4 py-3 hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ring md:gap-4 md:px-6"
                  >
                    <div className="relative hidden aspect-[460/215] w-24 shrink-0 overflow-hidden rounded-md border border-border bg-muted @sm:block">
                      <GameArtwork game={{ app_id: report.app_id, image_url: null }} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
                        <h4 className="min-w-0 break-words text-sm font-semibold group-hover:underline">
                          {report.title ?? `Steam app ${report.app_id}`}
                        </h4>
                        <Badge
                          variant="outline"
                          className={`${statusBadgeClassName(report.outcome)} shrink-0`}
                        >
                          {outcome}
                        </Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
                        <span>{platform}</span>
                        <span aria-hidden="true" className="h-3 w-px bg-border" />
                        <span>{report.proton_version || runner}</span>
                        <span aria-hidden="true" className="h-3 w-px bg-border" />
                        <span>{source}</span>
                      </div>
                    </div>
                  </NavLink>
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}
