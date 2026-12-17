"use client";

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@protonlog/ui/components/sidebar";
import { footerNavLinks, navGroups } from "@/components/app-shared";
import { NavUser } from "@/components/nav-user";
import { NavLink, type Session } from "@/lib/api";

export function AppSidebar({ pathname, user }: { pathname?: string; user?: Session | null }) {
  return (
    <Sidebar
      className="static min-h-full *:data-[slot=sidebar-inner]:bg-background"
      collapsible="offcanvas"
      variant="sidebar"
    >
      <SidebarHeader className="relative h-14 justify-center px-2 py-0">
        <NavLink
          className="rounded-2xl flex h-10 w-max items-center justify-center px-3 hover:bg-muted dark:hover:bg-muted/50"
          href="/"
        >
          <img src="/protonlog-black.svg" alt="" className="size-8 dark:hidden" />
          <img src="/protonlog-white.svg" alt="" className="hidden size-8 dark:block" />
          <span className="ml-2 text-sm font-semibold tracking-tight">ProtonLog</span>
        </NavLink>
      </SidebarHeader>
      <SidebarContent>
        {navGroups
          .filter(
            (group) => group.label !== "Administration" || user?.role === "admin" || user?.role === "moderator",
          )
          .map((group) => (
            <SidebarGroup key={group.label}>
              {group.label && <SidebarGroupLabel className="font-normal">{group.label}</SidebarGroupLabel>}
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.title}>
                    <SidebarMenuButton
                      isActive={item.url === pathname || (item.url === "/contribute" && /^\/reports\/[^/]+\/edit$/.test(pathname ?? "")) || (item.url === "/admin" && Boolean(pathname?.startsWith("/admin/"))) || (item.url === "/moderation" && Boolean(pathname?.startsWith("/moderation/")))}
                      tooltip={item.title}
                      render={<NavLink href={item.url} />}
                    >
                      {item.icon}
                      <span>{item.title}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroup>
          ))}
      </SidebarContent>
      <SidebarFooter className="gap-0 p-0">
        <div id="game-sidebar-summary" className="hidden empty:hidden md:block" />
        <SidebarMenu className="border-t p-2">
          {footerNavLinks.map((item) => (
            <SidebarMenuItem key={item.title}>
              <SidebarMenuButton
                className="text-muted-foreground"
                isActive={item.url === pathname}
                size="sm"
                render={<NavLink href={item.url} />}
              >
                {item.icon}
                <span>{item.title}</span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          ))}
        </SidebarMenu>
        <NavUser user={user} />
      </SidebarFooter>
    </Sidebar>
  );
}
