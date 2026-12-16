"use client";

import { Moon, Sun, Sunset } from "lucide-react";
import type { ThemeOption } from "@/lib/reader-prefs";

const SWATCH_OPTIONS = [
  {
    id: "paper" as const,
    label: "Paper",
    bg: "#f6f4ef",
    fg: "#1d1c1a",
    border: "#d8d2c7",
    icon: Sun,
  },
  {
    id: "sepia" as const,
    label: "Sepia",
    bg: "#f1e7d5",
    fg: "#2b2117",
    border: "#cfbda0",
    icon: Sunset,
  },
  {
    id: "night" as const,
    label: "Night",
    bg: "#141413",
    fg: "#ece8e0",
    border: "#3b3833",
    icon: Moon,
  },
] as const;

export interface ThemeSwatchesProps {
  theme: ThemeOption;
  onSelect: (next: ThemeOption) => void;
  compact?: boolean;
}

export function ThemeSwatches({
  theme,
  onSelect,
  compact = false,
}: ThemeSwatchesProps) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {SWATCH_OPTIONS.map((item) => {
        const Icon = item.icon;
        const active = theme === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(item.id)}
            style={{
              backgroundColor: item.bg,
              color: item.fg,
              borderColor: active ? "var(--accent)" : item.border,
            }}
            className={`flex flex-col items-center justify-center gap-1 rounded-lg border text-xs font-medium transition-colors duration-150 ${
              compact ? "py-2 px-2" : "py-2.5 px-2.5"
            } ${active ? "ring-2 ring-[var(--accent)]" : ""}`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}
