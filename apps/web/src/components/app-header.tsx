import { cn } from "@protonlog/ui/lib/utils";
import { Separator } from "@protonlog/ui/components/separator";
import { SidebarTrigger } from "@protonlog/ui/components/sidebar";
import { Button } from "@protonlog/ui/components/button";
import { Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { AppBreadcrumbs } from "@/components/app-breadcrumbs";
import { navLinks } from "@/components/app-shared";

export function AppHeader({ pathname }: { pathname?: string }) {
	const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
	useEffect(() => {
		const syncTheme = (event: StorageEvent) => {
			if (event.key !== "protonlog:theme") return;
			applyTheme(event.newValue !== "light");
			setDark(event.newValue !== "light");
		};
		window.addEventListener("storage", syncTheme);
		return () => window.removeEventListener("storage", syncTheme);
	}, []);
	const activeItem =
		pathname === "/activity"
			? { title: "Report activity" }
			: /^\/reports\/[^/]+\/edit$/.test(pathname ?? "")
				? { title: "Edit report" }
				: navLinks.find((item) => item.url === pathname) ??
					(pathname === "/moderation/history"
						? { title: "Moderation history" }
						: pathname?.startsWith("/moderation/accounts/")
							? { title: "Moderation profile" }
							: pathname?.startsWith("/admin/")
								? { title: "Accounts" }
								: pathname === "/settings"
									? { title: "Settings" }
									: pathname === "/profile"
										? { title: "Profile" }
										: pathname?.startsWith("/contributors/")
											? { title: "Profile" }
											: undefined);
	return (
		<header
			className={cn(
				"sticky top-0 z-50 flex h-14 shrink-0 items-center justify-between gap-2 bg-background px-4 md:px-6"
			)}
		>
			<div className="flex min-w-0 items-center gap-2">
				<SidebarTrigger className="md:hidden" />
				<Separator
					className="mr-2 data-[orientation=vertical]:h-4 md:hidden"
					orientation="vertical"
				/>
				<AppBreadcrumbs page={activeItem} />
			</div>
			<Button type="button" variant="ghost" size="icon-sm" aria-label={dark ? "Switch to light theme" : "Switch to dark theme"} title={dark ? "Switch to light theme" : "Switch to dark theme"} onClick={() => {
				const next = !dark;
				applyTheme(next);
				setDark(next);
				try { localStorage.setItem("protonlog:theme", next ? "dark" : "light"); } catch {}
			}}>
				{dark ? <Sun aria-hidden /> : <Moon aria-hidden />}
			</Button>
		</header>
	);
}

function applyTheme(dark: boolean) {
	document.documentElement.classList.toggle("dark", dark);
	document.documentElement.classList.toggle("scheme-dark", dark);
	document.documentElement.classList.toggle("scheme-light", !dark);
	const color = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
	if (color) color.content = dark ? "#0a0a0a" : "#ffffff";
	const icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
	if (icon) icon.href = dark ? "/protonlog-white.svg" : "/protonlog-black.svg";
}
