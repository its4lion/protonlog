import { Alert } from "@protonlog/ui/components/alert";
import { createFileRoute, Navigate, useRouterState } from "@tanstack/react-router";
import { filledActionLinkClassName } from "../../components/app-styles";
import { PageShell } from "../../components/page-shell";
import { Loading, type Session, signIn, useResource, useSearchParams } from "../../lib/api";
import { usePageMeta } from "../../lib/seo";

export const Route = createFileRoute("/profile/")({ component: ProfileRedirect });

function ProfileRedirect() {
  usePageMeta({
    title: "Profile",
    description: "View your ProtonLog profile and compatibility reports.",
    noindex: true,
  });
  const query = useSearchParams();
  const hash = useRouterState({ select: (state) => state.location.hash });
  const session = useResource<Session | null>("/api/session");
  if (session.data)
    return (
      <Navigate
        to="/contributors/$id"
        params={{ id: session.data.steam_id }}
        search={Object.fromEntries(query)}
        hash={hash.replace(/^#/, "")}
        replace
      />
    );
  if (session.isPending)
    return (
      <PageShell width="narrow">
        <Loading error={session.error} />
      </PageShell>
    );
  const signInStatus = query.get("status");
  const message =
    signInStatus === "signin-expired"
      ? "Steam sign-in expired or was interrupted. Please try again."
      : signInStatus === "signin-unavailable"
        ? "Steam sign-in is unavailable on this instance."
        : signInStatus === "signin-failed"
          ? "Steam sign-in didn’t finish. Please try again."
          : null;
  return (
    <PageShell width="narrow" className="py-0 sm:py-0">
      <h1 className="sr-only">Profile</h1>
      <div className="mt-4 grid gap-3">
        {message && <Alert variant="destructive">{message}</Alert>}
        <a href={signIn("/profile")} className={`w-fit ${filledActionLinkClassName}`}>
          Sign in with Steam
        </a>
      </div>
    </PageShell>
  );
}
