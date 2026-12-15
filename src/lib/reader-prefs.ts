"use client";

import { useSyncExternalStore } from "react";

export type ThemeOption = "paper" | "sepia" | "night";

export interface ReaderPrefs {
  theme: ThemeOption;
  fontSize: number;
  lineHeight: number;
}

const DEFAULT_PREFS: ReaderPrefs = {
  theme: "paper",
  fontSize: 19,
  lineHeight: 2.0,
};

let cachedSnapshot: ReaderPrefs = DEFAULT_PREFS;
const listeners = new Set<() => void>();

function readClientSnapshot(): ReaderPrefs {
  if (typeof window === "undefined") {
    return DEFAULT_PREFS;
  }

  let theme: ThemeOption = DEFAULT_PREFS.theme;
  let fontSize = DEFAULT_PREFS.fontSize;
  let lineHeight = DEFAULT_PREFS.lineHeight;

  try {
    const attrTheme = document.documentElement.getAttribute("data-theme");
    const storedTheme = window.localStorage.getItem("saroak-theme");
    const rawTheme = storedTheme ?? attrTheme;
    if (rawTheme === "paper" || rawTheme === "sepia" || rawTheme === "night") {
      theme = rawTheme;
    }

    const storedSize = Number(window.localStorage.getItem("saroak-font-size"));
    if (Number.isFinite(storedSize) && storedSize >= 15 && storedSize <= 26) {
      fontSize = storedSize;
    }

    const storedLh = Number(window.localStorage.getItem("saroak-line-height"));
    if (Number.isFinite(storedLh) && storedLh >= 1.6 && storedLh <= 2.4) {
      lineHeight = storedLh;
    }
  } catch {
    // ignore storage restrictions
  }

  if (
    cachedSnapshot.theme === theme &&
    cachedSnapshot.fontSize === fontSize &&
    cachedSnapshot.lineHeight === lineHeight
  ) {
    return cachedSnapshot;
  }

  cachedSnapshot = { theme, fontSize, lineHeight };
  return cachedSnapshot;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (ev: StorageEvent) => {
    if (
      ev.key === null ||
      ev.key === "saroak-theme" ||
      ev.key === "saroak-font-size" ||
      ev.key === "saroak-line-height"
    ) {
      listener();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function notifyAll() {
  for (const listener of listeners) {
    listener();
  }
}

export function useReaderPrefs(): ReaderPrefs {
  return useSyncExternalStore(
    subscribe,
    readClientSnapshot,
    () => DEFAULT_PREFS
  );
}

export function setThemePref(next: ThemeOption): void {
  try {
    document.documentElement.setAttribute("data-theme", next);
    window.localStorage.setItem("saroak-theme", next);
  } catch {
    // ignore
  }
  notifyAll();
}

export function setFontSizePref(next: number): void {
  const clamped = Math.max(15, Math.min(26, Math.round(next)));
  try {
    window.localStorage.setItem("saroak-font-size", String(clamped));
  } catch {
    // ignore
  }
  notifyAll();
}

export function setLineHeightPref(next: number): void {
  const clamped = Number(Math.max(1.6, Math.min(2.4, next)).toFixed(1));
  try {
    window.localStorage.setItem("saroak-line-height", String(clamped));
  } catch {
    // ignore
  }
  notifyAll();
}
