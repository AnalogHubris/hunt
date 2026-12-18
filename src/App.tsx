import { useEffect } from "react";
import { Auth } from "./pages/Auth.js";
import { Desk } from "./pages/Desk.js";
import { Landing } from "./pages/Landing.js";
import { usePath } from "./router.js";

export function App() {
  const path = usePath();
  useEffect(() => {
    const titles: Record<string, string> = {
      "/": "DealDesk — a buy and sell desk",
      "/signin": "Sign in · DealDesk",
      "/signup": "Create your desk · DealDesk",
      "/app": "Your desk · DealDesk",
    };
    document.title = titles[path] ?? "DealDesk";
  }, [path]);
  if (path === "/signin" || path === "/signup") return <Auth mode={path === "/signin" ? "in" : "up"} />;
  if (path === "/app") return <Desk />;
  return <Landing />;
}
