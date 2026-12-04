import { createContext } from "react";

export type MiniTheme = "light" | "dark" | "system";

type MiniThemeContextValue = {
  theme: MiniTheme;
  resolvedTheme: "light" | "dark";
  setTheme: (theme: MiniTheme) => void;
};

export const MiniThemeContext = createContext<MiniThemeContextValue | null>(null);
