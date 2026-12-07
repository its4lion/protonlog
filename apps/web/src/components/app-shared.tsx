import { BookOpenIcon, CompassIcon, FileTextIcon, GaugeIcon, HelpCircleIcon, LibraryIcon, ShieldCheckIcon, UploadIcon, UsersIcon } from "lucide-react";

export const navGroups = [
  { label: "", items: [
    { title: "Explore", url: "/explore", icon: <CompassIcon /> },
    { title: "Contribute", url: "/contribute", icon: <UploadIcon /> },
    { title: "Library", url: "/library", icon: <LibraryIcon /> },
    { title: "Stats", url: "/dashboard", icon: <GaugeIcon /> },
  ] },
  { label: "Administration", items: [
    { title: "Moderation", url: "/moderation", icon: <ShieldCheckIcon /> },
    { title: "Accounts", url: "/admin", icon: <UsersIcon /> },
  ] },
];
export const footerNavLinks = [
  { title: "Help", url: "/help", icon: <HelpCircleIcon /> },
  { title: "About", url: "/about", icon: <BookOpenIcon /> },
  { title: "Data sources", url: "/about#data-license", icon: <FileTextIcon /> },
];
export const navLinks = [...navGroups.flatMap((group) => group.items), ...footerNavLinks];
