import { platforms, reportViews } from "@protonlog/catalog";
import { Button } from "@protonlog/ui/components/button";
import { Tabs, TabsList, TabsTrigger } from "@protonlog/ui/components/tabs";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { PageShell } from "../../components/page-shell";
import { ReportLinks } from "../../components/report-links";
import { EmptyState } from "../../components/widgets";
import { Loading, NavLink, type Report, useResource, useSearchParams } from "../../lib/api";
import { usePageMeta } from "../../lib/seo";

export const Route = createFileRoute("/activity/")({ component: Activity });

const views = { ...reportViews, unknown: platforms.unknown };

function Activity() {
  usePageMeta({
    title: "Report activity",
    description: "The latest Linux and Steam Deck compatibility reports from ProtonLog and ProtonDB.",
  });
  const navigate = useNavigate();
  const requested = useSearchParams().get("device");
  const device = requested && Object.hasOwn(views, requested) ? requested : "all";
  const result = useResource<Report[]>(device === "all" ? "/api/activity" : `/api/activity?device=${device}`);
  return (
    <PageShell className="py-0 sm:py-0">
      <h1 className="sr-only">Report activity</h1>
      <div className="-mx-4 -mt-4 md:-mx-6 md:-mt-6">
        <Tabs
          value={device}
          onValueChange={(value) => {
            if (!value || !Object.hasOwn(views, value)) return;
            void navigate({
              to: "/activity",
              search: value === "all" ? {} : { device: value },
              resetScroll: false,
            });
          }}
          className="gap-0"
        >
          <div className="overflow-x-auto border-b border-border">
            <TabsList
              aria-label="Filter reports by device"
              variant="line"
              className="!h-12 w-full min-w-max justify-start gap-0 p-0"
            >
              {Object.entries(views).map(([key, title]) => (
                <TabsTrigger
                  key={key}
                  value={key}
                  className="h-full min-w-max flex-1 rounded-none px-4 text-sm after:!bottom-0 md:px-6"
                >
                  {title}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>
          <section aria-labelledby="activity-reports-title" className="min-w-0">
            <h2 id="activity-reports-title" className="sr-only">
              Latest published reports
            </h2>
            {result.data ? (
              result.data.length ? (
                <ReportLinks reports={result.data} />
              ) : (
                <div className="px-4 py-8 md:px-6">
                  <EmptyState
                    title={device === "all" ? "No reports yet" : "No reports for this device yet"}
                    description={
                      device === "all"
                        ? "Published compatibility reports will appear here."
                        : "Try another device or explore games in the catalog."
                    }
                    action={
                      <Button nativeButton={false} variant="outline" render={<NavLink href="/explore" />}>
                        Explore games
                      </Button>
                    }
                  />
                </div>
              )
            ) : (
              <div className="px-4 py-4 md:px-6">
                <Loading variant="reports" error={result.error} />
              </div>
            )}
          </section>
        </Tabs>
      </div>
    </PageShell>
  );
}
