import { Compass, Sparkles, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface NavLink {
  label: string;
  path: string;
  icon: LucideIcon;
}

export const appNav: NavLink[] = [
  { label: "My ikigai", path: "/dashboard", icon: Sparkles },
  { label: "Journey", path: "/ikigai-finder/quick", icon: Compass },
  { label: "Profile", path: "/profile", icon: UserRound },
];

export const footerNav: { name: string; path: string }[] = [
  { name: "Gallery", path: "/gallery" },
  { name: "About", path: "/about" },
  { name: "Support", path: "/support" },
  { name: "Privacy", path: "/privacy-policy" },
  { name: "Terms", path: "/terms-conditions" },
];

export function isActivePath(pathname: string, path: string): boolean {
  if (path === "/ikigai-finder/quick") {
    return pathname === "/" || isActivePath(pathname, "/ikigai-finder") || isActivePath(pathname, "/generate-ikigai");
  }
  return pathname === path || pathname.startsWith(`${path}/`);
}
