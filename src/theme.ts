export const THEME_KEY = "hunt-theme";
export type ThemeName = "light" | "dark";

export function preferredTheme(): ThemeName {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "dark" || stored === "light") return stored;
  } catch { /* storage unavailable */ }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function applyTheme(theme: ThemeName): void {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", theme === "dark" ? "#101412" : "#F7F6F2");
  try { localStorage.setItem(THEME_KEY, theme); } catch { /* storage unavailable */ }
  window.dispatchEvent(new Event("hunt-theme"));
}
