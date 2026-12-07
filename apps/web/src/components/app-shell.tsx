import { SidebarInset, SidebarProvider } from "@protonlog/ui/components/sidebar";
import { FullWidthDivider } from "@/components/full-width-divider";
import { AppHeader } from "@/components/app-header";
import { AppSidebar } from "@/components/app-sidebar";
import type { Session } from "@/lib/api";

export function AppShell({
  children,
  pathname = "#/overview",
  user,
}: {
  children: React.ReactNode;
  pathname?: string;
  user?: Session | null;
}) {
  return (
    <div className="overflow-hidden">
      <SidebarProvider className="relative mx-auto h-svh w-full max-w-5xl lg:border-x">
        <FullWidthDivider className="top-14 z-40" />
        <AppSidebar pathname={pathname} user={user} />
        <SidebarInset>
          <AppHeader pathname={pathname} />
          <div className="flex flex-1 flex-col gap-4 overflow-y-auto p-4 pb-0 md:p-6 md:pb-0">{children}</div>
        </SidebarInset>
      </SidebarProvider>
    </div>
  );
}
