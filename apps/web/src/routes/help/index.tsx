import { createFileRoute } from "@tanstack/react-router";
import { HelpFaq } from "../../components/faqs-2";
import { PageShell } from "../../components/page-shell";

export const Route = createFileRoute("/help/")({ component: Help });

function Help() {
  return (
    <PageShell className="py-0 sm:py-0">
      <div className="-mt-4 md:-mt-6"><HelpFaq /></div>
    </PageShell>
  );
}
