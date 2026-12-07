import "@fontsource/ibm-plex-mono/500.css";
import "@protonlog/ui/globals.css";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { createRoot } from "react-dom/client";
import { Loading } from "./lib/api";
import { routeTree } from "./routeTree.gen";

const router = createRouter({
  routeTree,
  defaultPendingComponent: Loading,
  scrollRestoration: true,
  parseSearch: (search) => Object.fromEntries(new URLSearchParams(search)),
  stringifySearch: (search) => {
    const params = new URLSearchParams(
      Object.entries(search)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => [key, String(value)]),
    );
    return params.size ? `?${params}` : "";
  },
});
const container = document.getElementById("root");
if (!container) throw new Error("Missing application root");
createRoot(container).render(<RouterProvider router={router} />);
