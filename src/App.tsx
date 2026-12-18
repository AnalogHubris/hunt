import { useEffect } from "react";
import { Auth } from "./pages/Auth.js";
import { Desk } from "./pages/Desk.js";
import { Landing } from "./pages/Landing.js";
import { usePath } from "./router.js";

export function App() {
  const path = usePath();
  useEffect(() => {
    const titles: Record<string, string> = {
      "/": "Hunt — a buy and sell desk",
      "/signin": "Sign in · Hunt",
      "/signup": "Create your desk · Hunt",
      "/app": "Your desk · Hunt",
    };
    document.title = titles[path] ?? "Hunt";
  }, [path]);
  if (path === "/signin" || path === "/signup") return <Auth mode={path === "/signin" ? "in" : "up"} />;
  if (path === "/app") return <Desk />;
  return <Landing />;
}
