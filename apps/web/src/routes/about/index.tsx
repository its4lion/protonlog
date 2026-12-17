import { compatibilityTiers } from "@protonlog/catalog";
import { Alert } from "@protonlog/ui/components/alert";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { SupportProtonLog } from "../../components/call-to-action-3";
import { PageShell } from "../../components/page-shell";
import { useSearchParams } from "../../lib/api";
import { usePageMeta } from "../../lib/seo";

export const Route = createFileRoute("/about/")({ component: About });

const ratingDescriptions: Record<keyof typeof compatibilityTiers, string> = {
  native: "Listed as a Linux build on Steam.",
  platinum: "At least 75% worked without tweaks, with no failed launches.",
  gold: "At least 75% worked with or without tweaks.",
  silver: "At least half worked with or without tweaks.",
  bronze: "Fewer than half worked, and at least half could launch.",
  borked: "More than half could not launch.",
  pending: "Fewer than three reports have a clear outcome.",
  outdated: "No clear reports from the past year; older reports are still available.",
  unrated: "No clear community outcome.",
};
const tierColors: Record<keyof typeof compatibilityTiers, string> = {
  native: "bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.55)]",
  platinum: "bg-teal-400 shadow-[0_0_8px_rgba(45,212,191,0.55)]",
  gold: "bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.5)]",
  silver: "bg-slate-300 shadow-[0_0_8px_rgba(203,213,225,0.35)]",
  bronze: "bg-orange-400 shadow-[0_0_8px_rgba(251,146,60,0.5)]",
  borked: "bg-rose-400 shadow-[0_0_8px_rgba(251,113,133,0.5)]",
  pending: "bg-muted-foreground",
  outdated: "bg-muted-foreground",
  unrated: "bg-muted-foreground",
};

function About() {
  usePageMeta({
    title: "About ProtonLog",
    description:
      "How ProtonLog compatibility ratings work, where the report data comes from, and licensing information.",
  });
  const status = useSearchParams().get("status");
  const support = (import.meta.env.VITE_SUPPORT_URL as string | undefined)?.trim();
  const supportUrl = support && URL.canParse(support) && new URL(support).protocol === "https:" ? support : null;
  return (
    <PageShell className="py-0 sm:py-0">
      <header className="-mx-4 -mt-4 grid gap-2 border-b border-border px-4 py-6 md:-mx-6 md:-mt-6 md:px-6">
        <h1 className="text-xl font-semibold tracking-tight">About ProtonLog</h1>
        <p className="max-w-[60ch] text-sm leading-relaxed text-muted-foreground">
          A free, independent community catalog for Steam games on Linux and Steam Deck.
        </p>
      </header>
      {status?.startsWith("signin-") && (
        <Alert variant="destructive" className="mt-4">
          {status === "signin-unavailable" ? "Steam sign-in is unavailable on this instance." : "Steam sign-in didn’t finish."}
        </Alert>
      )}
      <div className="grid">
      <section aria-labelledby="about-project" className="-mx-4 border-b border-border px-4 py-6 md:-mx-6 md:px-6">
        <h2 id="about-project" className="text-base font-semibold">Built by the community</h2>
        <div className="mt-3 grid max-w-[65ch] gap-3 text-sm leading-relaxed text-muted-foreground">
          <p>ProtonLog is a free, open-source project made possible by the people who share their experiences playing games on Linux and Steam Deck.</p>
          <p>Game information, artwork, and Steam Deck status come from Steam. Compatibility information includes reports from the ProtonLog community and <a href="https://github.com/bdefore/protondb-data" className="text-foreground underline underline-offset-4">ProtonDB’s published data</a>.</p>
          <p>ProtonLog is independent and is not affiliated with or endorsed by Valve, Steam, or ProtonDB. Game images and logos belong to their respective owners.</p>
        </div>
      </section>
      <section id="ratings" className="-mx-4 scroll-mt-20 border-b border-border px-4 py-6 md:-mx-6 md:px-6">
        <h2 className="text-base font-semibold">How to read the ratings</h2>
        <div className="min-w-0">
        <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-muted-foreground">
          Ratings use reports from the past year, counting each contributor’s latest report per device. ProtonDB reports count individually and can be excluded in Settings. Steam’s Linux and Deck statuses are separate. Confidence weighs report count, recency, outcome agreement, and hardware/source diversity. Trend compares the last 90 days with the 90 days before.
        </p>
        <dl className="mt-5 border-t border-border">
          {(Object.entries(compatibilityTiers) as [keyof typeof compatibilityTiers, string][]).map(([key, title]) => (
            <div key={key} className="grid grid-cols-[minmax(6rem,8rem)_minmax(0,1fr)] gap-3 border-b border-border py-3 text-sm">
              <dt className="flex items-start gap-2 font-medium"><span className={`mt-1.5 size-2 shrink-0 rounded-full ${tierColors[key]}`} aria-hidden="true" />{title}</dt>
              <dd className="leading-relaxed text-muted-foreground">{ratingDescriptions[key]}</dd>
            </div>
          ))}
        </dl>
        </div>
      </section>
      <section id="data" className="-mx-4 flex flex-wrap items-center justify-between gap-4 border-b border-border px-4 py-5 md:-mx-6 md:px-6">
        <div><h2 className="text-sm font-semibold">For developers</h2><p className="mt-1 text-sm text-muted-foreground">Explore the public API and its endpoints.</p></div>
        <a href="/api/v1/docs" className="inline-flex min-h-10 items-center gap-2 text-sm font-medium underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">API documentation <ArrowUpRight aria-hidden className="size-4" /></a>
      </section>
      <section id="data-license" className="-mx-4 border-b border-border px-4 py-6 md:-mx-6 md:px-6">
        <h2 className="text-base font-semibold">Data sources</h2>
        <div className="mt-3 grid max-w-[65ch] gap-2 text-sm leading-relaxed text-muted-foreground">
          <p>
            ProtonDB report data is provided by ProtonDB and its contributors via{" "}
            <a className="text-foreground underline underline-offset-4" href="https://github.com/bdefore/protondb-data">
              github.com/bdefore/protondb-data
            </a>
            , under the{" "}
            <a className="text-foreground underline underline-offset-4" href="https://opendatacommons.org/licenses/odbl/1-0/">
              Open Database License 1.0
            </a>{" "}
            and{" "}
            <a className="text-foreground underline underline-offset-4" href="https://opendatacommons.org/licenses/dbcl/1-0/">
              Database Contents License 1.0
            </a>
            . ProtonLog’s report database is a derivative database and is available under ODbL 1.0 through the{" "}
            <a className="text-foreground underline underline-offset-4" href="/api/v1/docs">
              public API documentation
            </a>
            .
          </p>
        </div>
      </section>
      {supportUrl && <SupportProtonLog href={supportUrl} />}
      </div>
    </PageShell>
  );
}
