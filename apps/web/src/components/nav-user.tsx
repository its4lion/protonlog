"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@protonlog/ui/components/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@protonlog/ui/components/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from "@protonlog/ui/components/sidebar";
import { ChevronsUpDownIcon, LogOutIcon, SettingsIcon, UserIcon } from "lucide-react";
import { clearBrowserReportDrafts } from "@/features/contribute/drafts";
import { NavLink, type Session, signIn } from "@/lib/api";

export function NavUser({ user }: { user?: Session | null }) {
  const { isMobile } = useSidebar();
  if (!user) return <SidebarMenu className="h-14 border-t p-2"><SidebarMenuItem className="h-full"><SidebarMenuButton className="h-full text-muted-foreground" render={<a href={signIn("/settings")} />}><UserIcon /><span>Sign in with Steam</span></SidebarMenuButton></SidebarMenuItem></SidebarMenu>;
  const name = user.display_name || "Steam account";
  const avatar = user.avatar;
  return (
    <SidebarMenu className="h-14 border-t p-2"><SidebarMenuItem className="h-full"><DropdownMenu>
      <DropdownMenuTrigger render={<SidebarMenuButton className="h-full text-muted-foreground" />}><Avatar className="size-7">{avatar ? <AvatarImage src={avatar} alt="" /> : null}<AvatarFallback>{name.charAt(0).toUpperCase()}</AvatarFallback></Avatar><span className="min-w-0 truncate font-medium text-sm">{name}</span><ChevronsUpDownIcon className="ml-auto size-3!" /></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48" side={isMobile ? "bottom" : "right"} sideOffset={4}>
        <DropdownMenuItem render={<NavLink href={`/contributors/${user.steam_id}`} />}><UserIcon />Public profile</DropdownMenuItem>
        <DropdownMenuItem render={<NavLink href="/settings" />}><SettingsIcon />Settings</DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onClick={async () => { const response = await fetch("/api/auth/sign-out", { method: "POST" }); if (response.ok) { clearBrowserReportDrafts(); window.location.assign("/"); } }}><LogOutIcon />Log out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu></SidebarMenuItem></SidebarMenu>
  );
}
