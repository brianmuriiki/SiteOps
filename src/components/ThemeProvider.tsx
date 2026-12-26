"use client";

import React, { createContext, useContext, useEffect, useState } from "react";

type Theme = "dark" | "light";

interface ThemeContextValue {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  setTheme: () => {},
  toggleTheme: () => {},
});

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState<Theme>("dark");

  useEffect(() => {
    const attr = document.documentElement.getAttribute("data-theme");
    if (attr === "light" || attr === "dark") {
      setThemeState(attr);
    }

    let hasSavedTheme = false;
    try {
      const saved = localStorage.getItem("siteops-theme");
      hasSavedTheme = saved === "light" || saved === "dark";
    } catch {
      // ignore storage failure
    }
    if (hasSavedTheme) return;

    // First visit: respect the saved default theme from Settings.
    fetch("/api/settings", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { settings?: { theme_default?: string } } | null) => {
        const next = json?.settings?.theme_default;
        if (next === "light" || next === "dark") {
          setThemeState(next);
          document.documentElement.setAttribute("data-theme", next);
        }
      })
      .catch(() => {});
  }, []);

  const setTheme = (next: Theme) => {
    setThemeState(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("siteops-theme", next);
    } catch {
      // ignore storage failure
    }
  };

  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  return useContext(ThemeContext);
}
