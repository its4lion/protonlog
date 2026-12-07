import { platforms, reportViews } from "@protonlog/catalog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@protonlog/ui/components/tabs";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ReportLinks } from "../../components/report-links";
import { PageShell } from "../../components/page-shell";
import { Loading, type Report, useResource, useSearchParams } from "../../lib/api";

export const Route = createFileRoute("/activity/")({ component: Activity });

function Activity() {
  const navigate = useNavigate();
  const requested = useSearchParams().get("device");
  const views = { ...reportViews, unknown: platforms.unknown };
  const device = requested && Object.hasOwn(views, requested) ? requested : "all";
  const result = useResource<Report[]>(device === "all" ? "/api/activity" : `/api/activity?device=${device}`);
  return (
    <PageShell width="narrow">
      <header className="mb-6 grid gap-2">
        <h1 className="text-xl font-semibold tracking-tight">Report activity</h1>
      </header>
      <Tabs
        value={device}
        onValueChange={(value) => {
          void navigate({ to: "/activity", search: value === "all" ? {} : { device: value } });
        }}
      >
        <TabsList
          aria-label="Report device"
          className="max-w-full flex-wrap justify-start border bg-card group-data-horizontal/tabs:h-auto"
        >
          {Object.entries(views).map(([key, title]) => (
            <TabsTrigger key={key} value={key} className="min-h-8">
              {title}
            </TabsTrigger>
          ))}
        </TabsList>
        {Object.keys(views).map((key) => (
          <TabsContent key={key} value={key} className="text-base">
            {result.data ? <ReportLinks reports={result.data} /> : <Loading error={result.error} />}
          </TabsContent>
        ))}
      </Tabs>
    </PageShell>
  );
}
