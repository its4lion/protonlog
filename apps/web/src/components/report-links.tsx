import { outcomes, platforms, runners } from "@protonlog/catalog";
import { Badge } from "@protonlog/ui/components/badge";
import { statusBadgeClassName } from "../features/catalog/catalog";
import { date, NavLink, permalink, type Report } from "../lib/api";
import { EmptyState } from "./widgets";
import { activityListClassName, textLinkClassName } from "./app-styles";

export function ReportLinks({ reports }: { reports: Report[] }) {
  if (!reports.length) return <EmptyState title="No matching reports" />;
  return (
    <ol className={activityListClassName}>
      {reports.map((report) => (
        <li key={report.id}>
          <div>
            <NavLink className={textLinkClassName} href={permalink(report.app_id, report.short_id)}>
              {report.title}
            </NavLink>
            <p>
              {platforms[report.platform as keyof typeof platforms] ?? report.platform} ·{" "}
              {runners[report.runner as keyof typeof runners] ?? report.runner} ·{" "}
              {report.source === "protondb" ? "ProtonDB" : "ProtonLog"}
            </p>
          </div>
          <div>
            <Badge variant="outline" className={statusBadgeClassName(report.outcome)}>
              {outcomes[report.outcome as keyof typeof outcomes] ?? report.outcome}
            </Badge>
            <time>{date(report.tested_at)}</time>
          </div>
        </li>
      ))}
    </ol>
  );
}
