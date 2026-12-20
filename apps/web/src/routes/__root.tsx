import { Toaster } from "@protonlog/ui/components/toast";
import { TooltipProvider } from "@protonlog/ui/components/tooltip";
import { createRootRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "../components/app-shell";
import { ErrorPage } from "../components/error-page";
import { type Session, useResource } from "../lib/api";
import { SessionContext } from "../lib/session";

function Layout() {
  const [profileVersion, setProfileVersion] = useState(0);
  const user = useResource<Session | null>("/api/session", profileVersion, true);
  useEffect(() => {
    const refreshProfile = () => setProfileVersion(Date.now());
    window.addEventListener("protonlog:profile-updated", refreshProfile);
    return () => window.removeEventListener("protonlog:profile-updated", refreshProfile);
  }, []);
  const pathname = useRouterState({ select: (state) => state.location.pathname.replace(/\/+$/, "") || "/" });
  useEffect(() => {
    document.documentElement.toggleAttribute("data-reduced-effects", Boolean(user.data?.reduced_effects));
  }, [user.data?.reduced_effects]);
  return (
    <SessionContext.Provider value={user}>
      <TooltipProvider>
        <a
          className="absolute left-4 top-[-5rem] z-[60] rounded-md bg-primary px-4 py-2.5 text-primary-foreground focus:top-4"
          href="#main"
        >
          Skip to content
        </a>
        <AppShell pathname={pathname} user={user.data ?? null}>
          <Outlet />
        </AppShell>
        <Toaster />
      </TooltipProvider>
    </SessionContext.Provider>
  );
}

export const Route = createRootRoute({
  component: Layout,
  notFoundComponent: () => (
    <ErrorPage
      description="That link may be broken, or the page was moved. Try exploring the reports catalog instead."
      image={{ height: 400, src: "/404-cat.webp", width: 600 }}
      title="Page not found"
    />
  ),
  errorComponent: ({ error, reset }) => (
    <ErrorPage
      code="500"
      description={
        <>
          The app hit an unexpected error while rendering this page. Try again — if it keeps happening,{" "}
          <a
            className="text-foreground underline underline-offset-4"
            href="https://github.com/its4lion/protonlog/issues/new"
          >
            report it on GitHub
          </a>
          .
        </>
      }
      detail={import.meta.env.DEV ? (error instanceof Error ? error.message : String(error)) : undefined}
      onRetry={reset}
      standalone
      title="Something went wrong"
    />
  ),
});
