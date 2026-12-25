"use client";

import { Moon, Sun } from "lucide-react";

export const THEME_STORAGE_KEY = "videomeet-theme-v2";

export function applyTheme(dark, persist = true) {
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.style.colorScheme = dark ? "dark" : "light";
  if (!persist) return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, dark ? "dark" : "light");
  } catch {
    // Storage may be unavailable (private mode); the toggle still applies
    // for the current page via the .dark class.
  }
}

export default function ThemeToggle({ size = "md", className = "", persist = true }) {
  const sizeClasses =
    size === "sm"
      ? "h-8 w-8 rounded-xl"
      : "h-10 w-10 rounded-lg";

  function handleToggle() {
    applyTheme(!document.documentElement.classList.contains("dark"), persist);
  }

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label="Toggle light and night mode"
      title="Toggle light and night mode"
      className={`flex shrink-0 items-center justify-center bg-transparent text-ink-2 transition-colors duration-150 hover:bg-raised/70 hover:text-ink ${sizeClasses} ${className}`}
    >
      <Moon className="h-[18px] w-[18px] dark:hidden" strokeWidth={1.75} />
      <Sun className="hidden h-[18px] w-[18px] dark:block" strokeWidth={1.75} />
    </button>
  );
}
