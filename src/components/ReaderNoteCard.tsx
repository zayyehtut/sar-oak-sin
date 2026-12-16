"use client";

import { CheckCircle2, RotateCcw, Trash2 } from "lucide-react";
import type { UiLang } from "@/lib/i18n";

export type ReaderNoteKind = "glossary" | "style" | "fix";
export type ReaderNoteState = "open" | "applied";

export interface ReaderNoteCardItem {
  id: string;
  chapterIndex: number;
  selectedText: string;
  contextSnippet: string;
  noteType: ReaderNoteKind;
  comment: string;
  status: ReaderNoteState;
  resolutionNote: string | null;
}

export interface ReaderNoteCardProps {
  note: ReaderNoteCardItem;
  lang: UiLang;
  showChapterNumber?: boolean;
  busy?: boolean;
  onToggleStatus: () => void;
  onDelete: () => void;
}

function getTypeStyle(kind: ReaderNoteKind, lang: UiLang) {
  if (kind === "fix") {
    return {
      label: lang === "my" ? "အခန်းပြင်ရန်" : "Fix chapter",
      bg: "var(--status-warn-bg)",
      ink: "var(--status-warn-ink)",
    };
  }
  if (kind === "style") {
    return {
      label: lang === "my" ? "Style / လေသံ" : "Style",
      bg: "var(--status-info-bg)",
      ink: "var(--status-info-ink)",
    };
  }
  return {
    label: lang === "my" ? "ဝေါဟာရ" : "Glossary",
    bg: "var(--accent-soft)",
    ink: "var(--accent-ink)",
  };
}

export function ReaderNoteCard({
  note,
  lang,
  showChapterNumber = false,
  busy = false,
  onToggleStatus,
  onDelete,
}: ReaderNoteCardProps) {
  const typeStyle = getTypeStyle(note.noteType, lang);
  const isApplied = note.status === "applied";

  return (
    <div className="px-4 py-3.5 space-y-2 transition-colors duration-150">
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {showChapterNumber ? (
            <span className="font-medium text-[var(--ink-muted)]">
              Ch. {note.chapterIndex}
            </span>
          ) : null}
          <span
            style={{ backgroundColor: typeStyle.bg, color: typeStyle.ink }}
            className="rounded px-2 py-0.5 text-[11px] font-medium"
          >
            {typeStyle.label}
          </span>
          <span
            style={{
              backgroundColor: isApplied ? "var(--status-ok-bg)" : "transparent",
              color: isApplied ? "var(--status-ok-ink)" : "var(--ink-muted)",
              borderColor: isApplied ? "transparent" : "var(--border)",
            }}
            className="rounded border px-2 py-0.5 text-[11px] font-medium"
          >
            {isApplied
              ? lang === "my"
                ? "ပြီးစီး"
                : "Applied"
              : lang === "my"
                ? "စောင့်ဆိုင်းဆဲ"
                : "Open"}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onToggleStatus}
            title={
              isApplied
                ? lang === "my"
                  ? "ပြန်ဖွင့်မည်"
                  : "Reopen"
                : lang === "my"
                  ? "ပြီးစီးကြောင်း မှတ်မည်"
                  : "Mark applied"
            }
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--bg-view)] hover:text-[var(--ink)] disabled:opacity-50"
          >
            {isApplied ? (
              <RotateCcw className="h-3.5 w-3.5" />
            ) : (
              <CheckCircle2 className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onDelete}
            title={lang === "my" ? "ဖျက်မည်" : "Delete"}
            className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-ink)] disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <p className="border-l-2 border-[var(--border-strong)] pl-2.5 text-xs text-[var(--ink-muted)] line-clamp-2">
        “{note.selectedText}”
      </p>

      <p className="text-sm leading-relaxed text-[var(--ink)]">{note.comment}</p>

      {note.resolutionNote ? (
        <p className="text-xs leading-relaxed text-[var(--accent-ink)]">
          {note.resolutionNote}
        </p>
      ) : null}
    </div>
  );
}
