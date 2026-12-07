// Adapted from @tailark-oss/veil-stats-1.
import { NavLink } from "../lib/api";

export function CatalogStats({ reports, games }: { reports: number; games: number }) {
  return (
    <section aria-label="Catalog statistics" className="mt-6 grid max-w-md grid-cols-2 gap-4">
      <NavLink
        href="/activity"
        className="grid gap-1 border-y border-border py-3 text-muted-foreground text-sm hover:text-foreground"
      >
        <strong className="font-semibold text-2xl text-foreground tabular-nums">{reports.toLocaleString()}</strong>
        Compatibility reports
      </NavLink>
      <NavLink
        href="/dashboard"
        className="grid gap-1 border-y border-border py-3 text-muted-foreground text-sm hover:text-foreground"
      >
        <strong className="font-semibold text-2xl text-foreground tabular-nums">{games.toLocaleString()}</strong>
        Games with reports
      </NavLink>
    </section>
  );
}
