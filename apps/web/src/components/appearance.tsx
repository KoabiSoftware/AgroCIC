"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Moon, Sun } from "lucide-react";

type Appearance = "light" | "dark";
const storageKey = "agrocic.appearance";
const systemQuery = "(prefers-color-scheme: dark)";
const AppearanceContext = createContext<{ mode: Appearance; toggle: () => void }>({ mode: "light", toggle: () => {} });

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<Appearance>("light");

  useEffect(() => {
    const media = window.matchMedia(systemQuery);
    const update = () => {
      let preference: string | null = null;
      try { preference = localStorage.getItem(storageKey); } catch {}
      const value = preference === "light" || preference === "dark" ? preference : media.matches ? "dark" : "light";
      document.documentElement.dataset.appearance = value;
      setMode(value);
    };
    update();
    media.addEventListener("change", update);
    window.addEventListener("storage", update);
    return () => {
      media.removeEventListener("change", update);
      window.removeEventListener("storage", update);
    };
  }, []);

  function toggle() {
    const next = mode === "dark" ? "light" : "dark";
    document.documentElement.dataset.appearance = next;
    try { localStorage.setItem(storageKey, next); } catch {}
    setMode(next);
  }

  return <AppearanceContext.Provider value={{ mode, toggle }}>{children}</AppearanceContext.Provider>;
}

export function AppearanceButton() {
  const { mode, toggle } = useContext(AppearanceContext);
  const label = mode === "dark" ? "Activar modo claro" : "Activar modo oscuro";
  return <button type="button" className="icon-button appearance-toggle" aria-label={label} title={label} onClick={toggle}>
    <Sun className="appearance-sun" size={19} aria-hidden="true" />
    <Moon className="appearance-moon" size={19} aria-hidden="true" />
  </button>;
}
