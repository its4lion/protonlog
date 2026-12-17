import { useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";

export const siteName = "ProtonLog";
export const defaultDescription = "Find real Steam game compatibility reports for Linux and Steam Deck.";

function setMeta(attribute: "name" | "property", key: string, content: string) {
  let element = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute("content", content);
}

export function usePageMeta({
  title,
  description = defaultDescription,
  noindex = false,
}: {
  title: string;
  description?: string;
  noindex?: boolean;
}) {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  useEffect(() => {
    const fullTitle = title.includes(siteName) ? title : `${title} · ${siteName}`;
    const canonicalPath = pathname.replace(/\/+$/, "") || "/";
    const canonical = `${window.location.origin}${canonicalPath}`;
    const image = `${window.location.origin}/og-image.png`;
    document.title = fullTitle;
    setMeta("name", "description", description);
    setMeta("name", "robots", noindex ? "noindex, nofollow" : "index, follow");
    setMeta("property", "og:title", fullTitle);
    setMeta("property", "og:description", description);
    setMeta("property", "og:url", canonical);
    setMeta("property", "og:image", image);
    setMeta("name", "twitter:title", fullTitle);
    setMeta("name", "twitter:description", description);
    setMeta("name", "twitter:image", image);
    let link = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "canonical";
      document.head.appendChild(link);
    }
    link.href = canonical;
  }, [description, noindex, pathname, title]);
}
