// Adapted from @tailark-oss/veil-call-to-action-3.
import { Button } from "@protonlog/ui/components/button";
import { ChevronRight } from "lucide-react";
import { Panel } from "./page-shell";

export function SupportProtonLog({ href }: { href: string }) {
  return (
    <Panel id="support" aria-labelledby="support-heading" className="@container">
      <div className="grid items-center gap-4 @xl:grid-cols-[1fr_auto] @xl:gap-6">
        <div>
          <h2 id="support-heading">Help keep ProtonLog free</h2>
          <p className="text-balance">Sponsorship goes toward operating costs such as hosting and backups.</p>
        </div>
        <Button
          size="lg"
          nativeButton={false}
          render={<a href={href}>Support ProtonLog</a>}
          className="min-h-11 w-fit"
        >
          Support ProtonLog <ChevronRight data-icon="inline-end" aria-hidden="true" />
        </Button>
      </div>
    </Panel>
  );
}
