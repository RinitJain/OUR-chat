import { createContext, useCallback, useContext, useLayoutEffect, useState, type ReactNode } from "react";
import { applyTheme, loadTheme, type ThemeId } from "./themes";

interface ThemeValue {
  theme: ThemeId;
  setTheme: (id: ThemeId) => void;
}

const ThemeContext = createContext<ThemeValue | null>(null);

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(loadTheme);

  useLayoutEffect(() => applyTheme(theme), [theme]);

  const setTheme = useCallback((id: ThemeId) => setThemeState(id), []);
  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  const v = useContext(ThemeContext);
  if (!v) throw new Error("useTheme must be used inside ThemeProvider");
  return v;
}
