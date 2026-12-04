import { useContext } from "react";
import { MiniThemeContext } from "./theme-context";

export function useMiniTheme() {
  const context = useContext(MiniThemeContext);
  if (!context) throw new Error("useMiniTheme must be used within MiniThemeProvider");
  return context;
}
