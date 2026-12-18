import { useEffect, useState } from "react";
import { applyTheme, preferredTheme, type ThemeName } from "../theme.js";

function currentTheme(): ThemeName {
  const set = document.documentElement.dataset.theme;
  return set === "dark" || set === "light" ? set : preferredTheme();
}

export function ThemeToggle() {
  const [theme, setTheme] = useState<ThemeName>(currentTheme);
  useEffect(() => {
    if (document.documentElement.dataset.theme !== "dark" && document.documentElement.dataset.theme !== "light") {
      const next = preferredTheme();
      document.documentElement.dataset.theme = next;
      document.documentElement.style.colorScheme = next;
      setTheme(next);
    }
    const sync = () => setTheme(currentTheme());
    window.addEventListener("hunt-theme", sync);
    return () => window.removeEventListener("hunt-theme", sync);
  }, []);
  return (
    <div className="theme-toggle" role="group" aria-label="Theme">
      <button type="button" aria-pressed={theme === "light"} onClick={() => applyTheme("light")}>Light</button>
      <button type="button" aria-pressed={theme === "dark"} onClick={() => applyTheme("dark")}>Dark</button>
    </div>
  );
}
