"use client";

import { ChevronLeft, ChevronRight, MessageSquarePlus, RotateCcw, X } from "lucide-react";
import type { UiLang } from "@/lib/i18n";

export interface HighlightActionBarProps {
  selectedText: string;
  lang: UiLang;
  addNoteLabel: string;
  canExpandStart: boolean;
  canExpandEnd: boolean;
  canUndo: boolean;
  onExpandStart: () => void;
  onExpandEnd: () => void;
  onUndo: () => void;
  onClear: () => void;
  onAddNote: () => void;
}

export function HighlightActionBar({
  selectedText,
  lang,
  addNoteLabel,
  canExpandStart,
  canExpandEnd,
  canUndo,
  onExpandStart,
  onExpandEnd,
  onUndo,
  onClear,
  onAddNote,
}: HighlightActionBarProps) {
  return (
    <div
      role="region"
      aria-label={lang === "my" ? "Highlight လုပ်ထားသော စာသား" : "Highlighted text actions"}
      className="fixed inset-x-0 bottom-0 z-50 border-t border-[var(--border)] bg-[var(--bg-card)] pb-[env(safe-area-inset-bottom)] shadow-lg"
    >
      <div className="mx-auto max-w-3xl space-y-2 px-3 py-2.5 sm:px-6">
        <div className="flex items-start gap-2.5">
          <span
            aria-hidden="true"
            className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--highlight-swatch)]"
          />
          <p className="min-w-0 flex-1 line-clamp-2 text-xs sm:text-sm font-medium leading-snug text-[var(--ink)]">
            “{selectedText}”
          </p>
          <button
            type="button"
            onClick={onClear}
            aria-label={lang === "my" ? "Highlight ဖျက်ရန်" : "Clear highlight"}
            className="btn-ghost -mr-1 -mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={!canExpandStart}
              onClick={onExpandStart}
              aria-label={lang === "my" ? "အစကို ရှေ့တစ်လုံးတိုးရန်" : "Expand start one word left"}
              className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--bg-window)] px-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--bg-view)] disabled:opacity-40 transition-colors duration-150"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>{lang === "my" ? "ရှေ့" : "Start"}</span>
            </button>

            <button
              type="button"
              disabled={!canExpandEnd}
              onClick={onExpandEnd}
              aria-label={lang === "my" ? "အဆုံးကို နောက်တစ်လုံးတိုးရန်" : "Expand end one word right"}
              className="inline-flex h-8 items-center gap-0.5 rounded-lg border border-[var(--border)] bg-[var(--bg-window)] px-2 text-xs font-medium text-[var(--ink)] hover:bg-[var(--bg-view)] disabled:opacity-40 transition-colors duration-150"
            >
              <span>{lang === "my" ? "နောက်" : "End"}</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>

            <button
              type="button"
              disabled={!canUndo}
              onClick={onUndo}
              aria-label={lang === "my" ? "နောက်ဆုံးတစ်ဆင့် ပြန်ဆုတ်ရန်" : "Undo highlight adjustment"}
              title={lang === "my" ? "နောက်ပြန်ဆုတ်" : "Undo"}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--bg-window)] text-[var(--ink-muted)] hover:bg-[var(--bg-view)] hover:text-[var(--ink)] disabled:opacity-35 transition-colors duration-150"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onAddNote}
            className="btn-contrast inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-semibold"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            <span>{addNoteLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
