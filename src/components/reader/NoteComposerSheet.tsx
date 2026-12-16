"use client";

import { useState } from "react";
import { Loader2, X } from "lucide-react";
import type { ReaderNoteKind } from "@/components/ReaderNoteCard";
import type { UiDictionary, UiLang } from "@/lib/i18n";

export interface NoteComposerSheetProps {
  open: boolean;
  initialSelectedText: string;
  contextSnippet: string;
  lang: UiLang;
  t: UiDictionary;
  saving: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (payload: {
    selectedText: string;
    contextSnippet: string;
    noteType: ReaderNoteKind;
    comment: string;
  }) => Promise<void> | void;
}

export function NoteComposerSheet({
  open,
  initialSelectedText,
  contextSnippet,
  lang,
  t,
  saving,
  error,
  onClose,
  onSave,
}: NoteComposerSheetProps) {
  const [quoteText, setQuoteText] = useState(initialSelectedText);
  const [noteType, setNoteType] = useState<ReaderNoteKind>("glossary");
  const [comment, setComment] = useState("");

  if (!open) return null;

  const trimmedQuote = quoteText.trim();
  const trimmedComment = comment.trim();
  const canSave = !saving && trimmedQuote.length > 0 && trimmedComment.length > 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSave) return;
    await onSave({
      selectedText: trimmedQuote.slice(0, 600),
      contextSnippet: (contextSnippet || trimmedQuote).slice(0, 800),
      noteType,
      comment: trimmedComment.slice(0, 2000),
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lang === "my" ? "စာဖတ်သူ မှတ်ချက်ထည့်ရန်" : "Add reader note"}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-t-2xl sm:rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 shadow-xl space-y-4 max-h-[90dvh] overflow-y-auto"
      >
        {/* Mobile handle */}
        <div className="flex justify-center -mt-2 pb-1 sm:hidden">
          <span
            aria-hidden="true"
            className="h-1 w-9 rounded-full bg-[var(--border-strong)]"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--ink)]">
            {lang === "my" ? "Gemini အတွက် မှတ်ချက်ထည့်ရန်" : "Note for Gemini"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close note composer"
            className="btn-ghost flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor="note-quote-input"
              className="text-xs font-medium text-[var(--ink-muted)]"
            >
              {lang === "my"
                ? "ရွေးချယ်ထားသော စာသား (လိုသလောက် တည်းဖြတ်နိုင်သည်)"
                : "Target phrase (trim to exact word or sentence)"}
            </label>
            <span className="text-[11px] text-[var(--ink-muted)]">
              {quoteText.length}/600
            </span>
          </div>
          <textarea
            id="note-quote-input"
            required
            maxLength={600}
            rows={2}
            value={quoteText}
            onChange={(e) => setQuoteText(e.target.value)}
            className="w-full rounded-lg border border-[var(--border)] border-l-[3px] border-l-[var(--accent)] bg-[var(--bg-window)] px-3 py-2 text-xs sm:text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        <div className="space-y-1.5">
          <p className="text-xs font-medium text-[var(--ink-muted)]">
            {lang === "my" ? "မှတ်ချက်အမျိုးအစား" : "Feedback type"}
          </p>
          <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-window)]">
            {(
              [
                {
                  id: "glossary",
                  title: lang === "my" ? "ဝေါဟာရ ညှိရန်" : "Glossary Term",
                  desc:
                    lang === "my"
                      ? "Glossary နှင့် နောင်အခန်းများတွင် သုံးမည်"
                      : "Updates glossary for upcoming chapters",
                },
                {
                  id: "style",
                  title: lang === "my" ? "လေသံ / Style" : "Style / Tone",
                  desc:
                    lang === "my"
                      ? "စာအုပ်တစ်အုပ်လုံး ဘာသာပြန်ဟန်ကို ညှိမည်"
                      : "Steers voice & phrasing going forward",
                },
                {
                  id: "fix",
                  title: lang === "my" ? "ဒီအခန်း ပြန်ပြင်ရန်" : "Fix This Chapter",
                  desc:
                    lang === "my"
                      ? "ဤအခန်း၏ စာပိုဒ်ကို ပြန်ဖွင့်ပြင်ဆင်ခိုင်းမည်"
                      : "Reopens & rewrites this specific passage",
                },
              ] as const
            ).map((chip) => {
              const selected = noteType === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => setNoteType(chip.id)}
                  className={`flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left transition-colors duration-150 ${
                    selected
                      ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                      : "hover:bg-[var(--bg-view)] text-[var(--ink)]"
                  }`}
                >
                  <div>
                    <span className="block text-xs font-semibold">{chip.title}</span>
                    <span className="block text-[11px] opacity-80">{chip.desc}</span>
                  </div>
                  <span
                    className={`h-4 w-4 shrink-0 rounded-full border flex items-center justify-center ${
                      selected
                        ? "border-[var(--accent)] bg-[var(--accent)]"
                        : "border-[var(--border-strong)]"
                    }`}
                  >
                    {selected ? (
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-contrast)]" />
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="note-comment-input"
            className="text-xs font-medium text-[var(--ink-muted)]"
          >
            {lang === "my" ? "ပြင်ဆင်လိုသည့်အချက်" : "Your instruction"}
          </label>
          <textarea
            id="note-comment-input"
            required
            rows={3}
            maxLength={2000}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={
              noteType === "glossary"
                ? lang === "my"
                  ? "ဥပမာ - ဒီစကားလုံးကို '...' လို့ ဘာသာပြန်ပေးပါ"
                  : "e.g., Translate this term consistently as '...'"
                : noteType === "style"
                  ? lang === "my"
                    ? "ဥပမာ - စကားပြေပိုချောပြီး တိုတိုတုတ်တုတ် ရေးပေးပါ"
                    : "e.g., Use warmer, simpler Burmese phrasing"
                  : lang === "my"
                    ? "ဥပမာ - ဒီစာပိုဒ်ရဲ့ အဓိပ္ပာယ်ကို ပြန်ပြင်ပေးပါ"
                    : "e.g., Clarify this passage and rewrite this paragraph"
            }
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-window)] p-3 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
          />
        </div>

        {error ? (
          <p className="text-xs text-[var(--status-danger-ink)]">{error}</p>
        ) : null}

        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost rounded-lg px-4 py-2 text-xs sm:text-sm font-medium text-[var(--ink-muted)]"
          >
            {t.cancelBtn}
          </button>
          <button
            type="submit"
            disabled={!canSave}
            className="btn-contrast inline-flex items-center gap-2 rounded-lg px-5 py-2 text-xs sm:text-sm font-semibold disabled:opacity-45"
          >
            {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            <span>{lang === "my" ? "မှတ်ချက်သိမ်းမည်" : "Save Note"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
