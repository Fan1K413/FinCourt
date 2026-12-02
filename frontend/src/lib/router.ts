import { useCallback, useEffect, useState } from "react";

export type WorkspaceTab =
  | "overview"
  | "reviews"
  | "library"
  | "impact"
  | "dossiers"
  | "knowledge";

export type Route =
  | { area: "marketing" }
  | { area: "workspace"; tab: WorkspaceTab };

const TAB_ALIASES: Record<string, WorkspaceTab> = {
  "": "overview",
  overview: "overview",
  reviews: "reviews",
  library: "library",
  impact: "impact",
  dossiers: "dossiers",
  lithium: "dossiers",
  knowledge: "knowledge",
};

export function parseHash(hash: string): Route {
  const clean = hash.replace(/^#/, "").trim();
  if (!clean || clean === "/") {
    return { area: "marketing" };
  }
  const normalized = clean.startsWith("/") ? clean : "/" + clean;
  if (normalized === "/app" || normalized === "/app/") {
    return { area: "workspace", tab: "overview" };
  }
  if (normalized.startsWith("/app/")) {
    const segment = normalized.slice(5).split("/")[0]?.split("?")[0] ?? "";
    const tab = TAB_ALIASES[segment] ?? "overview";
    return { area: "workspace", tab };
  }
  return { area: "marketing" };
}

export function routeToHash(route: Route): string {
  if (route.area === "marketing") return "#/";
  return "#/app/" + route.tab;
}

export function navigateHash(hash: string) {
  const target = hash.startsWith("#") ? hash : "#" + hash;
  if (window.location.hash === target) {
    window.scrollTo(0, 0);
    return;
  }
  window.location.hash = target;
}

export function useRoute() {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));

  useEffect(() => {
    const onHashChange = () => {
      setRoute(parseHash(window.location.hash));
    };
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const navigateTo = useCallback((next: Route) => {
    const nextHash = routeToHash(next);
    if (window.location.hash === nextHash) {
      setRoute(next);
      window.scrollTo(0, 0);
      return;
    }
    window.location.hash = nextHash;
  }, []);

  const navigateTab = useCallback(
    (tab: WorkspaceTab) => {
      navigateTo({ area: "workspace", tab });
    },
    [navigateTo],
  );

  return { route, navigateTo, navigateTab };
}
