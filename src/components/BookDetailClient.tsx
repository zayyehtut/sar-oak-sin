"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Archive,
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  ExternalLink,
  FileMinus,
  Plus,
  Save,
  Search,
  Trash2,
} from "lucide-react";
import { BookCover } from "@/components/BookCover";
import { GeminiPromptAction } from "@/components/GeminiPromptAction";
import { ReaderNoteCard } from "@/components/ReaderNoteCard";
import type { ChapterSummary } from "@/db/repository";
import type {
  GlossaryTermKind,
  GlossaryTermRow,
  ReaderNoteRow,
} from "@/db/schema";
import { useUiLang } from "@/lib/i18n";
import type { BookCardSummary } from "@/lib/services/books";

export interface BookDetailClientProps {
  initialBook: BookCardSummary;
  initialChapters: ChapterSummary[];
  initialGlossary: GlossaryTermRow[];
  initialReaderNotes: ReaderNoteRow[];
  connectorName: string;
}

type GlossaryViewItem = {
  en: string;
  my: string;
  kind: GlossaryTermKind;
  notes: string;
  firstChapter: number | null;
};

function mapGlossaryRows(rows: GlossaryTermRow[]): GlossaryViewItem[] {
  return rows.map((g) => ({
    en: g.enTerm,
    my: g.myTerm,
    kind: g.kind,
    notes: g.notes,
    firstChapter: g.firstChapter,
  }));
}

export function BookDetailClient({
  initialBook,
  initialChapters,
  initialGlossary,
  initialReaderNotes,
  connectorName,
}: BookDetailClientProps) {
  const router = useRouter();
  const { lang, t } = useUiLang();

  const [bookOverride, setBookOverride] = useState<{
    base: BookCardSummary;
    value: BookCardSummary;
  } | null>(null);
  const [glossaryOverride, setGlossaryOverride] = useState<{
    base: GlossaryTermRow[];
    value: GlossaryViewItem[];
  } | null>(null);
  const [notesOverride, setNotesOverride] = useState<{
    base: ReaderNoteRow[];
    value: ReaderNoteRow[];
  } | null>(null);

  const book =
    bookOverride && bookOverride.base === initialBook
      ? bookOverride.value
      : initialBook;
  const chapters = initialChapters;
  const glossary = useMemo(
    () =>
      glossaryOverride && glossaryOverride.base === initialGlossary
        ? glossaryOverride.value
        : mapGlossaryRows(initialGlossary),
    [glossaryOverride, initialGlossary]
  );
  const notes = useMemo(
    () =>
      notesOverride && notesOverride.base === initialReaderNotes
        ? notesOverride.value
        : initialReaderNotes,
    [notesOverride, initialReaderNotes]
  );

  const [tab, setTab] = useState<"chapters" | "glossary" | "notes" | "manage">(
    "chapters"
  );
  const [expandedRecaps, setExpandedRecaps] = useState<Record<number, boolean>>(
    {}
  );
  const [copiedToast, setCopiedToast] = useState(false);

  const [glossarySearch, setGlossarySearch] = useState("");
  const [newEn, setNewEn] = useState("");
  const [newMy, setNewMy] = useState("");
  const [newKind, setNewKind] = useState<GlossaryTermKind>("concept");
  const [newNotes, setNewNotes] = useState("");
  const [glossaryBusy, setGlossaryBusy] = useState(false);

  const [summaryEdited, setSummaryEdited] = useState<{
    base: string | null;
    value: string;
  } | null>(null);
  const [styleGuideEdited, setStyleGuideEdited] = useState<{
    base: string | null;
    value: string;
  } | null>(null);
  const summaryDraft =
    summaryEdited && summaryEdited.base === book.bookSummaryMy
      ? summaryEdited.value
      : (book.bookSummaryMy ?? "");
  const styleGuideDraft =
    styleGuideEdited && styleGuideEdited.base === book.styleGuideMy
      ? styleGuideEdited.value
      : (book.styleGuideMy ?? "");
  const [blueprintBusy, setBlueprintBusy] = useState(false);
  const [blueprintMsg, setBlueprintMsg] = useState<string | null>(null);
  const [noteBusyId, setNoteBusyId] = useState<string | null>(null);

  const [manageBusy, setManageBusy] = useState<string | null>(null);
  const [manageMsg, setManageMsg] = useState<string | null>(null);
  const [manageErr, setManageErr] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const primaryChapter = book.continueChapter ?? 1;
  const openNotesCount = useMemo(
    () => notes.filter((n) => n.status === "open").length,
    [notes]
  );

  const filteredGlossary = useMemo(() => {
    const q = glossarySearch.trim().toLowerCase();
    if (!q) return glossary;
    return glossary.filter(
      (g) =>
        g.en.toLowerCase().includes(q) ||
        g.my.toLowerCase().includes(q) ||
        g.kind.toLowerCase().includes(q) ||
        g.notes.toLowerCase().includes(q)
    );
  }, [glossary, glossarySearch]);

  function chapterPromptFor(chapterIndex: number): string {
    const handle = connectorName.startsWith("@")
      ? connectorName
      : `@${connectorName}`;
    return `${handle} "${book.displayTitle}" (book_id: ${book.bookId}) ရဲ့ အခန်း ${chapterIndex} ကို မြန်မာဘာသာပြန်ပေးပါ။`;
  }

  function statusStyle(status: string) {
    switch (status) {
      case "read":
        return {
          label: t.statusRead,
          bg: "var(--status-ok-bg)",
          ink: "var(--status-ok-ink)",
        };
      case "ready":
        return {
          label: t.statusReady,
          bg: "var(--accent-soft)",
          ink: "var(--accent-ink)",
        };
      case "in_progress":
        return {
          label: t.statusInProgress,
          bg: "var(--status-warn-bg)",
          ink: "var(--status-warn-ink)",
        };
      case "skipped":
        return {
          label: t.statusSkipped,
          bg: "var(--bg-view)",
          ink: "var(--ink-muted)",
        };
      default:
        return {
          label: t.statusUnread,
          bg: "transparent",
          ink: "var(--ink-muted)",
        };
    }
  }

  function triggerPromptToast() {
    setCopiedToast(true);
    window.setTimeout(() => setCopiedToast(false), 3600);
  }

  function toggleRecap(chapterIndex: number) {
    setExpandedRecaps((prev) => ({
      ...prev,
      [chapterIndex]: !prev[chapterIndex],
    }));
  }

  async function handleGlossaryUpsert(e: React.FormEvent) {
    e.preventDefault();
    if (!newEn.trim() || !newMy.trim()) return;
    setGlossaryBusy(true);
    try {
      const res = await fetch(`/api/books/${book.bookId}/glossary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "upsert",
          terms: [
            {
              en: newEn.trim(),
              my: newMy.trim(),
              kind: newKind,
              notes: newNotes.trim(),
            },
          ],
        }),
      });
      const data = (await res.json()) as { terms?: GlossaryViewItem[] };
      if (res.ok && data.terms) {
        setGlossaryOverride({ base: initialGlossary, value: data.terms });
        setNewEn("");
        setNewMy("");
        setNewNotes("");
      }
    } finally {
      setGlossaryBusy(false);
    }
  }

  async function handleGlossaryDelete(en: string) {
    setGlossaryBusy(true);
    try {
      const res = await fetch(`/api/books/${book.bookId}/glossary`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "delete",
          terms: [{ en }],
        }),
      });
      const data = (await res.json()) as { terms?: GlossaryViewItem[] };
      if (res.ok && data.terms) {
        setGlossaryOverride({ base: initialGlossary, value: data.terms });
      }
    } finally {
      setGlossaryBusy(false);
    }
  }

  async function handleSaveBlueprint(e: React.FormEvent) {
    e.preventDefault();
    setBlueprintBusy(true);
    setBlueprintMsg(null);
    try {
      const res = await fetch(`/api/books/${book.bookId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookSummaryMy: summaryDraft.trim() || null,
          styleGuideMy: styleGuideDraft.trim() || null,
        }),
      });
      const data = (await res.json()) as { book?: BookCardSummary };
      if (res.ok && data.book) {
        setBookOverride({ base: initialBook, value: data.book });
        setSummaryEdited(null);
        setStyleGuideEdited(null);
        setBlueprintMsg(
          lang === "my"
            ? "စာအုပ်အနှစ်ချုပ်နှင့် ဘာသာပြန် Style ကို သိမ်းပြီးပါပြီ။"
            : "Saved book summary & style guide."
        );
        router.refresh();
      }
    } finally {
      setBlueprintBusy(false);
    }
  }

  async function handleToggleNoteStatus(note: ReaderNoteRow) {
    const nextStatus = note.status === "open" ? "applied" : "open";
    setNoteBusyId(note.id);
    try {
      const res = await fetch(`/api/books/${book.bookId}/notes/${note.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json()) as { note?: ReaderNoteRow };
      if (res.ok && data.note) {
        setNotesOverride({
          base: initialReaderNotes,
          value: notes.map((n) => (n.id === note.id ? data.note! : n)),
        });
        router.refresh();
      }
    } finally {
      setNoteBusyId(null);
    }
  }

  async function handleDeleteNote(noteId: string) {
    setNoteBusyId(noteId);
    try {
      const res = await fetch(`/api/books/${book.bookId}/notes/${noteId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setNotesOverride({
          base: initialReaderNotes,
          value: notes.filter((n) => n.id !== noteId),
        });
        router.refresh();
      }
    } finally {
      setNoteBusyId(null);
    }
  }

  async function handleArchive() {
    setManageBusy("archive");
    setManageMsg(null);
    setManageErr(null);
    try {
      const res = await fetch(`/api/books/${book.bookId}/archive`, {
        method: "POST",
      });
      const data = (await res.json()) as { detail?: string };
      if (!res.ok) {
        setManageErr(data.detail ?? "Archive failed");
      } else {
        setBookOverride({
          base: initialBook,
          value: {
            ...book,
            status: "archived",
            hasRawSource: false,
            sourceSizeBytes: 0,
          },
        });
        setManageMsg(
          lang === "my"
            ? "စာအုပ်ကို သိမ်းဆည်းပြီးပါပြီ (မူရင်းဖိုင်ကိုပါ ရှင်းလင်းပြီး)။"
            : "Book archived and raw source file freed."
        );
        router.refresh();
      }
    } finally {
      setManageBusy(null);
    }
  }

  async function handleReleaseSource() {
    setManageBusy("release");
    setManageMsg(null);
    setManageErr(null);
    try {
      const res = await fetch(`/api/books/${book.bookId}/release-source`, {
        method: "POST",
      });
      const data = (await res.json()) as {
        releasedBytes?: number;
        detail?: string;
      };
      if (!res.ok) {
        setManageErr(data.detail ?? "Failed to release raw file");
      } else {
        const mb = ((data.releasedBytes ?? 0) / (1024 * 1024)).toFixed(2);
        setBookOverride({
          base: initialBook,
          value: { ...book, hasRawSource: false, sourceSizeBytes: 0 },
        });
        setManageMsg(
          lang === "my"
            ? `မူရင်းဖိုင် (${mb} MB) ကို ဖယ်ရှားပြီးပါပြီ။ ဘာသာပြန်ပြီးသား အခန်းများ ဆက်ရှိနေပါမည်။`
            : `Freed ${mb} MB raw source file. All translated chapters remain intact.`
        );
        router.refresh();
      }
    } finally {
      setManageBusy(null);
    }
  }

  async function handleDeleteBook() {
    setManageBusy("delete");
    setManageErr(null);
    try {
      const res = await fetch(`/api/books/${book.bookId}`, {
        method: "DELETE",
      });
      const data = (await res.json()) as { detail?: string };
      if (!res.ok) {
        setManageErr(data.detail ?? "Failed to delete book");
        setManageBusy(null);
      } else {
        router.push("/");
        router.refresh();
      }
    } catch {
      setManageErr("Network error while deleting book");
      setManageBusy(null);
    }
  }

  return (
    <div className="min-h-dvh bg-[var(--bg-window)] text-[var(--ink)] pb-20">
      {/* Slim Flat Header */}
      <header className="sticky top-0 z-30 h-14 border-b border-[var(--border)] bg-[var(--bg-window)]">
        <div className="mx-auto flex h-full max-w-4xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="btn-ghost inline-flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t.backToShelf}</span>
          </Link>

          <span className="truncate text-xs font-medium text-[var(--ink-muted)]">
            {book.format.toUpperCase()} ·{" "}
            {book.register === "modern" ? "Modern" : "Literary"}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pt-6 sm:px-6 sm:pt-8 space-y-8">
        {/* Clean Editorial Book Hero */}
        <section className="flex flex-col sm:flex-row items-center sm:items-start gap-6 sm:gap-7 pb-6 border-b border-[var(--border)]">
          <div className="shrink-0">
            <BookCover
              title={book.title}
              titleMy={book.titleMy}
              author={book.author}
              format={book.format}
              coverUrl={book.coverUrl}
              coverPalette={book.coverPalette}
              size="lg"
            />
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left space-y-3.5">
            <div className="space-y-1">
              <p className="text-xs text-[var(--ink-muted)]">
                <span>
                  {book.register === "modern" ? "ခေတ်ပေါ်စကားပြေ" : "စာပေဟန်"}
                </span>
                <span> · </span>
                <span
                  style={{
                    color: book.setupCompleted
                      ? "var(--status-ok-ink)"
                      : "var(--status-warn-ink)",
                  }}
                  className="font-medium"
                >
                  {book.setupCompleted
                    ? lang === "my"
                      ? "Setup ပြီး"
                      : "Setup Ready"
                    : t.needsSetupShort}
                </span>
                {openNotesCount > 0 ? (
                  <>
                    <span> · </span>
                    <button
                      type="button"
                      onClick={() => setTab("notes")}
                      className="font-medium text-[var(--accent-ink)] underline underline-offset-2"
                    >
                      {lang === "my"
                        ? `မှတ်ချက် ${openNotesCount} ခု`
                        : `${openNotesCount} notes`}
                    </button>
                  </>
                ) : null}
                {book.status === "archived" ? (
                  <>
                    <span> · </span>
                    <span>{t.archivedTab}</span>
                  </>
                ) : null}
              </p>

              <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-[var(--ink)]">
                {book.displayTitle}
              </h1>
              {book.titleMy && book.titleMy !== book.title ? (
                <p className="text-sm text-[var(--ink-muted)]">{book.title}</p>
              ) : null}
              {book.author ? (
                <p className="text-sm font-medium text-[var(--ink-secondary)]">
                  {book.author}
                </p>
              ) : null}
            </div>

            {book.bookSummaryMy ? (
              <p className="text-sm leading-relaxed text-[var(--ink-secondary)] whitespace-pre-line">
                {book.bookSummaryMy}
              </p>
            ) : book.description ? (
              <p className="text-sm leading-relaxed text-[var(--ink-muted)] line-clamp-3">
                {book.description}
              </p>
            ) : null}

            {/* Honest Progress Hairline */}
            <div className="max-w-md mx-auto sm:mx-0 space-y-1.5">
              <div className="flex items-center justify-between text-xs text-[var(--ink-muted)]">
                <span>
                  {t.chaptersReady(book.readyChapters, book.totalChapters)}
                </span>
                <span>{book.readyPercent}%</span>
              </div>
              <div className="h-1 overflow-hidden rounded-full bg-[var(--bg-view)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all"
                  style={{ width: `${Math.max(0, book.readyPercent)}%` }}
                />
              </div>
            </div>

            {/* Clean Action Row */}
            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
              <Link
                href={`/read/${book.bookId}/${primaryChapter}`}
                className="btn-contrast inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold"
              >
                <BookOpen className="h-4 w-4" />
                <span>
                  {book.readyChapters > 0
                    ? t.continueChapter(primaryChapter)
                    : t.readOriginalFirstChapter}
                </span>
              </Link>

              {book.copyPrompt ? (
                <GeminiPromptAction
                  prompt={book.copyPrompt}
                  label={
                    !book.setupCompleted
                      ? lang === "my"
                        ? "Setup Prompt ကူးမယ်"
                        : "Copy Setup Prompt"
                      : book.readyChapters > 0
                        ? t.copyGeminiPrompt
                        : t.startTranslationPrompt
                  }
                  className="justify-center sm:justify-start"
                />
              ) : null}
            </div>
          </div>
        </section>

        {/* Underline Navigation Tabs */}
        <nav
          aria-label="Book sections"
          className="flex items-center gap-6 overflow-x-auto border-b border-[var(--border)] text-sm"
        >
          {(
            [
              {
                id: "chapters",
                label: `${t.chaptersTab} (${chapters.length})`,
                badge: 0,
              },
              {
                id: "glossary",
                label: `${t.glossaryTab} (${glossary.length})`,
                badge: 0,
              },
              {
                id: "notes",
                label: `${t.notesTab} (${notes.length})`,
                badge: openNotesCount,
              },
              {
                id: "manage",
                label:
                  lang === "my" ? "Setup နှင့် စီမံရန်" : "Setup & Manage",
                badge: 0,
              },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`relative shrink-0 inline-flex items-center gap-1.5 border-b-2 py-2.5 font-medium transition-colors duration-150 ${
                  active
                    ? "border-[var(--accent)] text-[var(--ink)] font-semibold"
                    : "border-transparent text-[var(--ink-muted)] hover:text-[var(--ink)]"
                }`}
              >
                <span>{item.label}</span>
                {item.badge > 0 ? (
                  <span
                    style={{
                      backgroundColor: "var(--status-warn-bg)",
                      color: "var(--status-warn-ink)",
                    }}
                    className="rounded-full px-1.5 py-0.5 text-[10px] font-semibold leading-none"
                  >
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>

        {/* TAB 1: Boxed Editorial Table of Contents */}
        {tab === "chapters" ? (
          <section className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
            {chapters.map((ch) => {
              const st = statusStyle(ch.status);
              const isTranslated =
                ch.status === "ready" || ch.status === "read";
              const recapExpanded = Boolean(expandedRecaps[ch.chapterIndex]);
              const mainTitle =
                ch.titleMy?.trim() ||
                ch.titleEn ||
                `Chapter ${ch.chapterIndex}`;

              return (
                <div key={ch.id} className="px-4 py-3.5 sm:px-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <Link
                      href={`/read/${book.bookId}/${ch.chapterIndex}`}
                      className="group flex flex-1 min-w-0 items-start gap-3 focus:outline-none"
                    >
                      <span className="w-7 shrink-0 pt-0.5 text-xs font-semibold tabular-nums text-[var(--ink-muted)] group-hover:text-[var(--accent)]">
                        {ch.chapterIndex}.
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <h2 className="text-sm sm:text-base font-semibold text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors duration-150">
                            {mainTitle}
                          </h2>
                          <span
                            style={{
                              backgroundColor: st.bg,
                              color: st.ink,
                              borderColor:
                                st.bg === "transparent"
                                  ? "var(--border)"
                                  : "transparent",
                            }}
                            className="rounded border px-1.5 py-0.5 text-[10px] font-medium"
                          >
                            {st.label}
                          </span>
                        </div>
                        {ch.titleMy &&
                        ch.titleEn &&
                        ch.titleMy !== ch.titleEn ? (
                          <p className="truncate text-xs text-[var(--ink-muted)]">
                            {ch.titleEn}
                          </p>
                        ) : null}
                        <p className="flex flex-wrap items-center gap-2.5 text-[11px] text-[var(--ink-muted)]">
                          {isTranslated && ch.readingMinutes > 0 ? (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {t.minutesShort(ch.readingMinutes)}
                            </span>
                          ) : (
                            <span>{t.wordsShort(ch.wordCountEn)}</span>
                          )}
                          {ch.startPage != null && ch.endPage != null ? (
                            <span>
                              p. {ch.startPage}–{ch.endPage}
                            </span>
                          ) : null}
                        </p>
                      </div>
                    </Link>

                    <div className="flex items-center gap-2 pl-10 sm:pl-0 shrink-0">
                      {ch.recapMy ? (
                        <button
                          type="button"
                          onClick={() => toggleRecap(ch.chapterIndex)}
                          className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] px-2.5 py-1 text-xs font-medium text-[var(--ink-secondary)] hover:bg-[var(--bg-view)] transition-colors duration-150"
                        >
                          <span>{lang === "my" ? "အနှစ်ချုပ်" : "Recap"}</span>
                          {recapExpanded ? (
                            <ChevronUp className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronDown className="h-3.5 w-3.5" />
                          )}
                        </button>
                      ) : null}

                      {!isTranslated && ch.status !== "skipped" ? (
                        <GeminiPromptAction
                          prompt={chapterPromptFor(ch.chapterIndex)}
                          label={lang === "my" ? "Prompt" : "Prompt"}
                          compact
                          showOpenGemini={false}
                          onCopied={triggerPromptToast}
                        />
                      ) : null}
                    </div>
                  </div>

                  {recapExpanded && ch.recapMy ? (
                    <div className="mt-2.5 ml-10 rounded-md bg-[var(--bg-view)] p-3 text-xs sm:text-sm leading-relaxed text-[var(--ink-secondary)]">
                      {ch.recapMy}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </section>
        ) : null}

        {/* TAB 2: Glossary */}
        {tab === "glossary" ? (
          <section className="space-y-5">
            <form
              onSubmit={handleGlossaryUpsert}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4 sm:p-5 space-y-3"
            >
              <h2 className="text-sm font-semibold text-[var(--ink)]">
                {lang === "my"
                  ? "ဝေါဟာရအသစ် ထည့်သွင်း / ပြင်ဆင်ရန်"
                  : "Add or Update Glossary Term"}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  required
                  value={newEn}
                  onChange={(e) => setNewEn(e.target.value)}
                  placeholder="English term (e.g. Scarcity Loop)"
                  className="rounded-md border border-[var(--border)] bg-[var(--bg-window)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={newMy}
                  onChange={(e) => setNewMy(e.target.value)}
                  placeholder="မြန်မာဘာသာပြန်"
                  className="rounded-md border border-[var(--border)] bg-[var(--bg-window)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
                <select
                  value={newKind}
                  onChange={(e) =>
                    setNewKind(e.target.value as GlossaryTermKind)
                  }
                  aria-label="Glossary term kind"
                  className="rounded-md border border-[var(--border)] bg-[var(--bg-window)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                >
                  <option value="concept">concept (Concept)</option>
                  <option value="person">person (Person)</option>
                  <option value="place">place (Place)</option>
                  <option value="other">other (Other)</option>
                </select>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                    placeholder={
                      lang === "my" ? "မှတ်ချက် (မထည့်လည်းရ)" : "Notes (optional)"
                    }
                    className="min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--bg-window)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={glossaryBusy}
                    className="btn-contrast inline-flex items-center gap-1 rounded-md px-3.5 py-2 text-sm font-semibold disabled:opacity-50"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{lang === "my" ? "သိမ်း" : "Save"}</span>
                  </button>
                </div>
              </div>
            </form>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
              <input
                type="search"
                value={glossarySearch}
                onChange={(e) => setGlossarySearch(e.target.value)}
                placeholder={
                  lang === "my" ? "ဝေါဟာရ ရှာရန်..." : "Filter glossary terms..."
                }
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-card)] py-2 pl-9 pr-3 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {filteredGlossary.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-view)]/60 p-8 text-center text-sm text-[var(--ink-muted)]">
                {lang === "my"
                  ? "သိမ်းဆည်းထားသော ဝေါဟာရ မရှိသေးပါ။ Gemini Setup နှင့် ဘာသာပြန်သည့်အခါ အလိုအလျောက် စုစည်းပေးပါလိမ့်မည်။"
                  : "No glossary terms yet. Terms added by Gemini during setup & translation appear here automatically."}
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
                {filteredGlossary.map((g) => (
                  <div
                    key={g.en}
                    className="flex items-start justify-between gap-4 px-4 py-3.5 sm:px-5"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-[var(--ink)]">
                          {g.en}
                        </span>
                        <span className="text-[var(--ink-muted)]">→</span>
                        <span className="font-semibold text-sm text-[var(--accent-ink)]">
                          {g.my}
                        </span>
                        <span className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-muted)]">
                          {g.kind}
                        </span>
                      </div>
                      {g.notes ? (
                        <p className="text-xs text-[var(--ink-muted)]">
                          {g.notes}
                        </p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      disabled={glossaryBusy}
                      onClick={() => handleGlossaryDelete(g.en)}
                      aria-label={`Delete ${g.en}`}
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-ink)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {/* TAB 3: Reader Feedback Notes */}
        {tab === "notes" ? (
          <section className="space-y-4">
            {openNotesCount > 0 && book.copyPrompt ? (
              <div className="rounded-lg border border-[var(--border)] bg-[var(--accent-soft)] px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs sm:text-sm font-medium text-[var(--accent-ink)]">
                  {lang === "my"
                    ? `စာဖတ်သူမှတ်ချက် ${openNotesCount} ခု စောင့်ဆိုင်းနေပါတယ်။ Gemini ကို ညှိခိုင်းဖို့ Prompt ကူးယူနိုင်ပါတယ်။`
                    : `${openNotesCount} open feedback note(s) waiting for Gemini.`}
                </p>
                <GeminiPromptAction prompt={book.copyPrompt} compact />
              </div>
            ) : null}

            {notes.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-view)]/60 p-8 text-center text-sm text-[var(--ink-muted)]">
                {lang === "my"
                  ? "စာဖတ်နေရင်း Note Mode သို့မဟုတ် Highlight ဆွဲပြီး မှတ်ချက်ပေးထားတာ မရှိသေးပါ။"
                  : "No reader notes yet. Use Note Mode or select text while reading to add feedback for Gemini."}
              </div>
            ) : (
              <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
                {notes.map((n) => (
                  <ReaderNoteCard
                    key={n.id}
                    note={{
                      id: n.id,
                      chapterIndex: n.chapterIndex,
                      selectedText: n.selectedText,
                      contextSnippet: n.contextSnippet,
                      noteType: n.noteType,
                      comment: n.comment,
                      status: n.status,
                      resolutionNote: n.resolutionNote,
                    }}
                    lang={lang}
                    showChapterNumber
                    busy={noteBusyId === n.id}
                    onToggleStatus={() => handleToggleNoteStatus(n)}
                    onDelete={() => handleDeleteNote(n.id)}
                  />
                ))}
              </div>
            )}
          </section>
        ) : null}

        {/* TAB 4: Setup Blueprint & Manage Book */}
        {tab === "manage" ? (
          <section className="space-y-6">
            {/* Blueprint Form */}
            <form
              onSubmit={handleSaveBlueprint}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4 sm:p-5 space-y-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-semibold text-[var(--ink)]">
                    {lang === "my"
                      ? "စာအုပ်တစ်အုပ်လုံး ဘာသာပြန် Style နှင့် အနှစ်ချုပ်"
                      : "Book Summary & Translation Style Guide"}
                  </h2>
                  <p className="text-xs text-[var(--ink-muted)] mt-0.5">
                    {lang === "my"
                      ? "Gemini က Setup stage မှာ ရေးပေးသလို ကိုယ်တိုင်လည်း အချိန်မရွေး ပြင်ဆင်နိုင်ပါတယ်။"
                      : "Generated during whole-book setup or edited manually anytime."}
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={blueprintBusy}
                  className="btn-contrast inline-flex shrink-0 items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{lang === "my" ? "သိမ်းမည်" : "Save"}</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-[var(--ink-muted)]">
                    {lang === "my" ? "စာအုပ်အနှစ်ချုပ်" : "Book Summary (Burmese)"}
                  </label>
                  <textarea
                    rows={4}
                    value={summaryDraft}
                    onChange={(e) =>
                      setSummaryEdited({
                        base: book.bookSummaryMy,
                        value: e.target.value,
                      })
                    }
                    placeholder={
                      lang === "my"
                        ? "Setup stage တွင် Gemini ဖတ်ရှုပြီး ရေးသားပေးမည်..."
                        : "Generated by Gemini during setup or edit manually..."
                    }
                    className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-window)] p-3 text-xs sm:text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-medium text-[var(--ink-muted)]">
                    {lang === "my"
                      ? "ဘာသာပြန် လေသံ & Style စည်းမျဉ်း"
                      : "Translation Style Guide"}
                  </label>
                  <textarea
                    rows={4}
                    value={styleGuideDraft}
                    onChange={(e) =>
                      setStyleGuideEdited({
                        base: book.styleGuideMy,
                        value: e.target.value,
                      })
                    }
                    placeholder={
                      lang === "my"
                        ? "ဥပမာ - လေသံနွေးနွေးနဲ့ စကားပြေပီပြင်အောင် ဘာသာပြန်ရန်..."
                        : "Voice, tone, and recurring phrasing preferences..."
                    }
                    className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-window)] p-3 text-xs sm:text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>

              {blueprintMsg ? (
                <p className="text-xs font-medium text-[var(--status-ok-ink)]">
                  {blueprintMsg}
                </p>
              ) : null}
            </form>

            {/* Boxed Book Management Actions */}
            <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
              {manageMsg ? (
                <div className="flex items-start gap-2 bg-[var(--accent-soft)] px-4 py-3 text-xs sm:text-sm text-[var(--accent-ink)]">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{manageMsg}</span>
                </div>
              ) : null}
              {manageErr ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 bg-[var(--status-danger-bg)] px-4 py-3 text-xs sm:text-sm text-[var(--status-danger-ink)]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{manageErr}</span>
                </div>
              ) : null}

              {/* Archive row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4 sm:px-5">
                <div className="space-y-0.5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                    <Archive className="h-4 w-4 text-[var(--ink-muted)]" />
                    <span>{t.archiveBookBtn}</span>
                  </h3>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {book.canArchive
                      ? lang === "my"
                        ? "အခန်းအားလုံး ပြီးစီးပြီဖြစ်၍ သိမ်းဆည်းထားသော စာရင်းထဲသို့ ပြောင်းနိုင်ပါသည်။"
                        : "All chapters complete. Move to Archived and free raw source space."
                      : lang === "my"
                        ? "အခန်းအားလုံး Ready / Read / Skipped ဖြစ်မှ Archive ပြုလုပ်နိုင်ပါမည်။"
                        : "Finish or skip every chapter before archiving."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={
                    !book.canArchive ||
                    book.status === "archived" ||
                    manageBusy !== null
                  }
                  onClick={handleArchive}
                  className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--bg-window)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--bg-view)] disabled:opacity-45"
                >
                  {book.status === "archived"
                    ? t.archivedTab
                    : manageBusy === "archive"
                      ? "..."
                      : t.archiveBookBtn}
                </button>
              </div>

              {/* Release raw file row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4 sm:px-5">
                <div className="space-y-0.5">
                  <h3 className="flex items-center gap-2 text-sm font-semibold text-[var(--ink)]">
                    <FileMinus className="h-4 w-4 text-[var(--ink-muted)]" />
                    <span>{t.releaseSourceBtn}</span>
                  </h3>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {book.hasRawSource
                      ? lang === "my"
                        ? `မူရင်းဖိုင် ${(book.sourceSizeBytes / (1024 * 1024)).toFixed(2)} MB ကို ဖယ်ရှားပြီး နေရာလွတ်စေပါ (ဘာသာပြန်ပြီးသားများ မပျက်စီးပါ)။`
                        : `Free ${(book.sourceSizeBytes / (1024 * 1024)).toFixed(2)} MB by removing raw EPUB/PDF while keeping translations.`
                      : lang === "my"
                        ? "မူရင်း EPUB/PDF ဖိုင်ကို ရှင်းလင်းပြီးသားဖြစ်ပါသည်။"
                        : "Raw source file has already been freed."}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={!book.hasRawSource || manageBusy !== null}
                  onClick={handleReleaseSource}
                  className="shrink-0 rounded-md border border-[var(--border)] bg-[var(--bg-window)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--bg-view)] disabled:opacity-45"
                >
                  {manageBusy === "release" ? "..." : t.releaseSourceBtn}
                </button>
              </div>

              {/* Delete book row */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-4 sm:px-5">
                <div className="space-y-0.5">
                  <h3 className="text-sm font-semibold text-[var(--status-danger-ink)]">
                    {t.deleteBookBtn}
                  </h3>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {lang === "my"
                      ? "စာအုပ်၊ အခန်းများ၊ ဝေါဟာရစာရင်းနှင့် ပုံများအားလုံးကို အပြီးတိုင် ဖျက်ပါမည်။"
                      : "Permanently deletes this book, chapters, glossary terms, and media assets."}
                  </p>
                </div>
                {confirmDelete ? (
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={manageBusy !== null}
                      onClick={() => setConfirmDelete(false)}
                      className="btn-ghost rounded-md px-3 py-2 text-xs font-medium text-[var(--ink-muted)]"
                    >
                      {t.cancelBtn}
                    </button>
                    <button
                      type="button"
                      disabled={manageBusy !== null}
                      onClick={handleDeleteBook}
                      style={{
                        backgroundColor: "var(--status-danger-ink)",
                        color: "#ffffff",
                      }}
                      className="rounded-md px-3.5 py-2 text-xs font-semibold hover:opacity-90 disabled:opacity-60"
                    >
                      {manageBusy === "delete" ? "..." : t.deleteConfirmBtn}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex shrink-0 items-center gap-1.5 rounded-md border border-[var(--status-danger-border)] px-3.5 py-2 text-xs font-semibold text-[var(--status-danger-ink)] hover:bg-[var(--status-danger-bg)] transition-colors duration-150"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>{t.deleteBookBtn}</span>
                  </button>
                )}
              </div>
            </div>
          </section>
        ) : null}
      </main>

      {/* Single Clean Toast after copying a Chapter Prompt */}
      {copiedToast ? (
        <div className="fixed inset-x-0 bottom-5 z-50 flex justify-center px-4 pointer-events-none">
          <div className="pointer-events-auto inline-flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--contrast-bg)] px-4 py-2.5 text-xs font-medium text-[var(--contrast-fg)] shadow-lg">
            <span>{t.copiedPrompt}</span>
            <a
              href="https://gemini.google.com/app"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline underline-offset-2 font-semibold"
            >
              <span>{t.openGemini}</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      ) : null}
    </div>
  );
}
