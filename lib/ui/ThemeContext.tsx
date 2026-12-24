"use client";

import { createContext, useContext, useState, useLayoutEffect } from "react";
import { readSetting, saveSetting } from "./browserSetting";

export type Theme = "light" | "dark" | "auto" | "1602";

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "auto",
  setTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("auto");
  const [systemDark, setSystemDark] = useState(false);

  // All three are layout effects: with ordinary ones, a dark page would turn white for a moment

  // Detect system preference on mount and listen for changes
  useLayoutEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    setSystemDark(mq.matches);
    function handleChange(e: MediaQueryListEvent) {
      setSystemDark(e.matches);
    }
    mq.addEventListener("change", handleChange);
    return () => mq.removeEventListener("change", handleChange);
  }, []);

  // Read the saved theme on mount
  useLayoutEffect(() => {
    const stored = readSetting("sss_theme") as Theme | null;
    if (stored && ["light", "dark", "auto", "1602"].includes(stored)) {
      setThemeState(stored);
    }
  }, []);

  function setTheme(t: Theme) {
    setThemeState(t);
    saveSetting("sss_theme", t);
  }

  // app/layout.tsx goes by the same rule before anything is painted
  useLayoutEffect(() => {
    const { classList } = document.documentElement;
    classList.toggle("dark", theme === "dark" || (theme === "auto" && systemDark));
    classList.toggle("renaissance", theme === "1602");
  }, [theme, systemDark]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
