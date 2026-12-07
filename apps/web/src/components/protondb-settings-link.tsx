import { ArrowRight } from "lucide-react";
import { NavLink, useCommunityReportsOnly } from "../lib/api";

export function ProtonDBSettingsLink() {
  const communityOnly = useCommunityReportsOnly();
  return (
    <div className="grid gap-1 border-t border-border pt-4 text-sm">
      <span className="text-muted-foreground">ProtonDB reports: {communityOnly ? "Hidden" : "Included"}</span>
      <NavLink href="/settings#protondb-data" className="inline-flex w-fit items-center gap-1 underline underline-offset-4 hover:text-foreground">
        Change in Settings <ArrowRight size={14} aria-hidden="true" />
      </NavLink>
    </div>
  );
}
