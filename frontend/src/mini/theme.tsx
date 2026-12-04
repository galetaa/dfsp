import { useEffect, useState, type ReactNode } from "react";
import { MiniThemeContext, type MiniTheme } from "./theme-context";

const STORAGE_KEY = "dfsp-mini-theme";

function getSystemTheme(): "light" | "dark" {
  if (typeof window !== "undefined" && window.matchMedia) {
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  return "dark";
}

export function MiniThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<MiniTheme>(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem(STORAGE_KEY) as MiniTheme | null;
      if (stored === "light" || stored === "dark" || stored === "system") {
        return stored;
      }
    }
    return "system";
  });

  const [resolvedTheme, setResolvedTheme] = useState<"light" | "dark">(() => {
    if (theme === "system") return getSystemTheme();
    return theme;
  });

  useEffect(() => {
    const updateResolved = () => {
      const resolved = theme === "system" ? getSystemTheme() : theme;
      setResolvedTheme(resolved);
      document.documentElement.classList.remove("mini-light", "mini-dark");
      document.documentElement.classList.add(`mini-${resolved}`);
    };

    updateResolved();

    if (theme === "system") {
      const mq = window.matchMedia("(prefers-color-scheme: dark)");
      const handler = () => updateResolved();
      mq.addEventListener("change", handler);
      return () => mq.removeEventListener("change", handler);
    }
  }, [theme]);

  const setTheme = (newTheme: MiniTheme) => {
    setThemeState(newTheme);
    localStorage.setItem(STORAGE_KEY, newTheme);
  };

  return (
    <MiniThemeContext.Provider value={{ theme, resolvedTheme, setTheme }}>
      {children}
    </MiniThemeContext.Provider>
  );
}
