import { useEffect, useState } from "react";

export function usePath(): string {
  const [path, setPath] = useState(() => window.location.pathname.replace(/\/+$/, "") || "/");
  useEffect(() => {
    const sync = () => setPath(window.location.pathname.replace(/\/+$/, "") || "/");
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  return path;
}

export function go(path: string): void {
  const next = path.startsWith("/") ? path : "/" + path;
  if (window.location.pathname !== next) window.history.pushState({}, "", next);
  window.dispatchEvent(new PopStateEvent("popstate"));
}
