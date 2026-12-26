export const THEMES = [
  { id: "midnight", name: "Midnight", swatch: ["#0b0a12", "#f43f5e", "#8b5cf6"] },
  { id: "classic", name: "Classic", swatch: ["#f7f7fb", "#3b82f6", "#6366f1"] },
  { id: "love", name: "Love", swatch: ["#fff1f3", "#ff4d4d", "#ff1a8c"] },
  { id: "fight", name: "Fight", swatch: ["#120506", "#cc0000", "#ff6666"] },
  { id: "sorry", name: "Sorry", swatch: ["#eef3f9", "#4d7a9a", "#7a9ec2"] },
  { id: "sunset", name: "Sunset", swatch: ["#170c16", "#fb923c", "#db2777"] },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

const KEY = "ourchat.theme";

export function isThemeId(v: unknown): v is ThemeId {
  return THEMES.some((t) => t.id === v);
}

export function loadTheme(): ThemeId {
  try {
    const v = localStorage.getItem(KEY);
    return isThemeId(v) ? v : "midnight";
  } catch {
    return "midnight";
  }
}

export function applyTheme(id: ThemeId): void {
  document.documentElement.dataset.theme = id;
  const bg = getComputedStyle(document.documentElement).getPropertyValue("--bg").trim();
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", bg || "#0b0a12");
  try {
    localStorage.setItem(KEY, id);
  } catch {
    /* private mode: theme just won't persist */
  }
}
