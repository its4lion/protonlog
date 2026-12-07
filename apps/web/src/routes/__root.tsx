import { Toaster } from "@protonlog/ui/components/toast";
import { TooltipProvider } from "@protonlog/ui/components/tooltip";
import { createRootRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AppShell } from "../components/app-shell";
import { NavLink, type Session, useResource } from "../lib/api";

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
  );
}

export const Route = createRootRoute({
  component: Layout,
  notFoundComponent: () => (
    <main className="mx-auto grid w-full max-w-[790px] flex-1 content-start gap-3 py-8" id="main">
      <div className="mb-6 grid gap-2">
        <h1>Page not found</h1>
      </div>
      <NavLink href="/" className="w-fit rounded-md border border-input px-3 py-2 text-sm font-semibold">
        Go home
      </NavLink>
    </main>
  ),
});
