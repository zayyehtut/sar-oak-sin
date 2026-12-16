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
  Download,
  FileMinus,
  Layers,
  MessageSquareText,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { BookCover } from "@/components/BookCover";
import { GeminiPromptAction } from "@/components/GeminiPromptAction";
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
  const [expandedRecaps, setExpandedRecaps] = useState<Record<number, boolean>>({});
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

  function statusBadge(status: string) {
    switch (status) {
      case "read":
        return {
          label: t.statusRead,
          cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
        };
      case "ready":
        return {
          label: t.statusReady,
          cls: "bg-[var(--accent-soft)] text-[var(--accent-strong)]",
        };
      case "in_progress":
        return {
          label: t.statusInProgress,
          cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
        };
      case "skipped":
        return {
          label: t.statusSkipped,
          cls: "bg-[var(--paper-muted)] text-[var(--muted)]",
        };
      default:
        return {
          label: t.statusUnread,
          cls: "border border-[var(--shelf-border)] text-[var(--muted)]",
        };
    }
  }

  function toggleRecap(chapterIndex: number) {
    setExpandedRecaps((prev) => ({ ...prev, [chapterIndex]: !prev[chapterIndex] }));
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
      const res = await fetch(`/api/books/${book.bookId}/archive`, { method: "POST" });
      const data = (await res.json()) as { detail?: string };
      if (!res.ok) {
        setManageErr(data.detail ?? "Archive failed");
      } else {
        setBookOverride({
          base: initialBook,
          value: { ...book, status: "archived", hasRawSource: false, sourceSizeBytes: 0 },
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
      const data = (await res.json()) as { releasedBytes?: number; detail?: string };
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
      const res = await fetch(`/api/books/${book.bookId}`, { method: "DELETE" });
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
    <div className="editorial-canvas min-h-dvh pb-20">
      {/* Slim Breadcrumb Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--shelf-border)]/80 bg-[var(--paper-bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl px-2.5 py-1.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--paper-muted)] transition"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>{t.backToShelf}</span>
          </Link>

          <span className="truncate text-xs font-medium text-[var(--muted)]">
            {book.format.toUpperCase()} · {book.register === "modern" ? "Modern" : "Literary"}
          </span>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 sm:pt-8 space-y-8">
        {/* Book Inside-Cover Hero */}
        <section className="rounded-3xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-6 sm:p-8 shadow-[0_14px_40px_rgba(40,25,10,0.06)]">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-7">
            <BookCover
              title={book.title}
              titleMy={book.titleMy}
              author={book.author}
              format={book.format}
              coverUrl={book.coverUrl}
              coverLetter={book.coverLetter}
              coverPalette={book.coverPalette}
              hasRibbon={book.readyChapters > 0}
              progressPct={book.readyPercent}
              size="lg"
            />

            <div className="flex-1 min-w-0 text-center sm:text-left space-y-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-strong)]">
                    {book.format.toUpperCase()}
                  </span>
                  <span className="rounded-full border border-[var(--shelf-border)] bg-[var(--paper-muted)]/60 px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                    {book.register === "modern" ? "ခေတ်ပေါ်စကားပြေ" : "စာပေဟန်"}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      book.setupCompleted
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                    }`}
                  >
                    {book.setupCompleted
                      ? lang === "my"
                        ? "Setup ပြီး"
                        : "Setup Ready"
                      : lang === "my"
                        ? "Setup လိုသေး"
                        : "Needs Setup"}
                  </span>
                  {openNotesCount > 0 ? (
                    <button
                      type="button"
                      onClick={() => setTab("notes")}
                      className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-500/25"
                    >
                      <MessageSquareText className="h-3 w-3" />
                      <span>
                        {lang === "my"
                          ? `မှတ်ချက် ${openNotesCount} ခု`
                          : `${openNotesCount} open notes`}
                      </span>
                    </button>
                  ) : null}
                  {book.status === "archived" ? (
                    <span className="rounded-full bg-[var(--paper-muted)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                      {t.archivedTab}
                    </span>
                  ) : null}
                </div>

                <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-[var(--ink)]">
                  {book.displayTitle}
                </h1>
                {book.titleMy && book.titleMy !== book.title ? (
                  <p className="text-sm text-[var(--muted)]">{book.title}</p>
                ) : null}
                {book.author ? (
                  <p className="text-sm font-medium text-[var(--muted)]">
                    {book.author}
                  </p>
                ) : null}
              </div>

              {book.bookSummaryMy ? (
                <div className="rounded-2xl border border-[var(--shelf-border)] bg-[var(--paper-bg)]/80 p-3.5 text-left text-xs sm:text-sm leading-relaxed text-[var(--ink)] space-y-1">
                  <p className="text-[11px] font-bold text-[var(--accent-strong)] flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>
                      {lang === "my"
                        ? "စာအုပ်တစ်အုပ်လုံး အနှစ်ချုပ် (Setup Blueprint)"
                        : "Book Translation Blueprint"}
                    </span>
                  </p>
                  <p className="whitespace-pre-line">{book.bookSummaryMy}</p>
                </div>
              ) : book.description ? (
                <p className="text-sm leading-relaxed text-[var(--muted)] line-clamp-3">
                  {book.description}
                </p>
              ) : null}

              {/* Progress Meter */}
              <div className="space-y-1.5 max-w-md mx-auto sm:mx-0">
                <div className="flex items-center justify-between text-xs font-medium text-[var(--muted)]">
                  <span>{t.chaptersReady(book.readyChapters, book.totalChapters)}</span>
                  <span>{book.readyPercent}%</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-[var(--paper-muted)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all"
                    style={{
                      width: `${book.readyPercent > 0 ? book.readyPercent : 4}%`,
                    }}
                  />
                </div>
              </div>

              {/* Primary Reader CTA + 1-Tap Gemini Prompt */}
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-3 pt-1">
                <Link
                  href={`/read/${book.bookId}/${primaryChapter}`}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-contrast)] shadow-sm transition hover:bg-[var(--accent-strong)]"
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
                          ? "Setup စတင်ရန် Prompt"
                          : "Copy Setup Prompt"
                        : book.readyChapters > 0
                          ? t.copyGeminiPrompt
                          : t.startTranslationPrompt
                    }
                    className="justify-center sm:justify-start"
                  />
                ) : null}

                <a
                  href="/api/skill/download"
                  download="sar-oak-sin-skill.zip"
                  title={t.downloadSkillZip}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--shelf-border)] bg-[var(--paper-muted)]/60 px-3 py-2.5 text-xs font-medium text-[var(--muted)] transition hover:bg-[var(--paper-muted)] hover:text-[var(--ink)]"
                >
                  <Download className="h-3.5 w-3.5 text-[var(--accent)]" />
                  <span>Skill (.zip)</span>
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* Sub-navigation Tabs */}
        <nav className="inline-flex flex-wrap rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-1">
          <button
            type="button"
            onClick={() => setTab("chapters")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${
              tab === "chapters"
                ? "bg-[var(--accent)] text-[var(--accent-contrast)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--ink)]"
            }`}
          >
            <Layers className="h-4 w-4" />
            <span>
              {t.chaptersTab} ({chapters.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab("glossary")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${
              tab === "glossary"
                ? "bg-[var(--accent)] text-[var(--accent-contrast)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--ink)]"
            }`}
          >
            <span>
              {t.glossaryTab} ({glossary.length})
            </span>
          </button>
          <button
            type="button"
            onClick={() => setTab("notes")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${
              tab === "notes"
                ? "bg-[var(--accent)] text-[var(--accent-contrast)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--ink)]"
            }`}
          >
            <MessageSquareText className="h-3.5 w-3.5" />
            <span>
              {lang === "my" ? "မှတ်ချက်များ" : "Notes"} ({notes.length})
            </span>
            {openNotesCount > 0 ? (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  tab === "notes"
                    ? "bg-white/20 text-white"
                    : "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                }`}
              >
                {openNotesCount}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            onClick={() => setTab("manage")}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${
              tab === "manage"
                ? "bg-[var(--accent)] text-[var(--accent-contrast)] shadow-xs"
                : "text-[var(--muted)] hover:text-[var(--ink)]"
            }`}
          >
            <span>{t.manageTab}</span>
          </button>
        </nav>

        {/* TAB 1: Every Chapter Always Clickable */}
        {tab === "chapters" ? (
          <section className="space-y-3">
            {chapters.map((ch) => {
              const badge = statusBadge(ch.status);
              const isTranslated = ch.status === "ready" || ch.status === "read";
              const recapExpanded = Boolean(expandedRecaps[ch.chapterIndex]);
              const mainTitle = ch.titleMy?.trim() || ch.titleEn || `Chapter ${ch.chapterIndex}`;

              return (
                <div
                  key={ch.id}
                  className="rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-4 sm:p-5 transition hover:border-[var(--accent)]/50 hover:shadow-sm"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <Link
                      href={`/read/${book.bookId}/${ch.chapterIndex}`}
                      className="flex-1 min-w-0 group focus:outline-none"
                    >
                      <div className="flex items-start gap-3.5">
                        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--paper-muted)] text-xs font-bold text-[var(--ink)] group-hover:bg-[var(--accent)] group-hover:text-[var(--accent-contrast)] transition">
                          {ch.chapterIndex}
                        </span>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm sm:text-base font-bold text-[var(--ink)] group-hover:text-[var(--accent)] transition">
                              {mainTitle}
                            </h3>
                            <span
                              className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                          </div>
                          {ch.titleMy && ch.titleEn && ch.titleMy !== ch.titleEn ? (
                            <p className="text-xs text-[var(--muted)] truncate">
                              {ch.titleEn}
                            </p>
                          ) : null}
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[var(--muted)] pt-0.5">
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
                          </div>
                        </div>
                      </div>
                    </Link>

                    <div className="flex flex-wrap items-center gap-2 pl-11 sm:pl-0 shrink-0">
                      {ch.recapMy ? (
                        <button
                          type="button"
                          onClick={() => toggleRecap(ch.chapterIndex)}
                          className="inline-flex items-center gap-1 rounded-xl border border-[var(--shelf-border)] bg-[var(--paper-bg)] px-2.5 py-1.5 text-xs font-medium text-[var(--muted)] hover:text-[var(--ink)]"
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
                          label={lang === "my" ? "ဘာသာပြန် Prompt" : "Prompt"}
                          compact
                        />
                      ) : null}
                    </div>
                  </div>

                  {recapExpanded && ch.recapMy ? (
                    <div className="mt-3 ml-11 rounded-xl bg-[var(--paper-muted)]/60 p-3.5 text-xs sm:text-sm leading-relaxed text-[var(--ink)]">
                      {ch.recapMy}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </section>
        ) : null}

        {/* TAB 2: Glossary & Book Style Blueprint */}
        {tab === "glossary" ? (
          <section className="space-y-5">
            <form
              onSubmit={handleSaveBlueprint}
              className="rounded-3xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-5 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-[var(--ink)] flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-[var(--accent)]" />
                  <span>
                    {lang === "my"
                      ? "စာအုပ်တစ်အုပ်လုံး ဘာသာပြန် Style & အနှစ်ချုပ်"
                      : "Book Summary & Translation Style Guide"}
                  </span>
                </h2>
                <button
                  type="submit"
                  disabled={blueprintBusy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--accent)] px-3.5 py-1.5 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-strong)] disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  <span>{lang === "my" ? "သိမ်းမည်" : "Save"}</span>
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[var(--muted)]">
                    {lang === "my" ? "စာအုပ်အနှစ်ချုပ်" : "Book Summary (Burmese)"}
                  </label>
                  <textarea
                    rows={3}
                    value={summaryDraft}
                    onChange={(e) =>
                      setSummaryEdited({
                        base: book.bookSummaryMy,
                        value: e.target.value,
                      })
                    }
                    placeholder={
                      lang === "my"
                        ? "Setup stage တွင် Gemini ဖတ်ရှုပြီး ရေးသားပေးမည် (သို့) ကိုယ်တိုင်ပြင်နိုင်သည်"
                        : "Generated by Gemini during whole-book setup or edit manually..."
                    }
                    className="w-full rounded-xl border border-[var(--shelf-border)] bg-[var(--paper-bg)] p-3 text-xs sm:text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-[var(--muted)]">
                    {lang === "my"
                      ? "ဘာသာပြန် လေသံ & Style စည်းမျဉ်း"
                      : "Translation Style Guide"}
                  </label>
                  <textarea
                    rows={3}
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
                        : "Voice, tone, recurring phrasing preferences for upcoming chapters..."
                    }
                    className="w-full rounded-xl border border-[var(--shelf-border)] bg-[var(--paper-bg)] p-3 text-xs sm:text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                </div>
              </div>
              {blueprintMsg ? (
                <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
                  {blueprintMsg}
                </p>
              ) : null}
            </form>

            <form
              onSubmit={handleGlossaryUpsert}
              className="rounded-3xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-5 space-y-3"
            >
              <h2 className="text-sm font-bold text-[var(--ink)]">
                {lang === "my"
                  ? "ဝေါဟာရအသစ် ထည့်သွင်း / ပြင်ဆင်ရန်"
                  : "Add or Update Locked Glossary Term"}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5">
                <input
                  type="text"
                  required
                  value={newEn}
                  onChange={(e) => setNewEn(e.target.value)}
                  placeholder="English term (e.g. Scarcity Loop)"
                  className="rounded-xl border border-[var(--shelf-border)] bg-[var(--paper-bg)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={newMy}
                  onChange={(e) => setNewMy(e.target.value)}
                  placeholder="မြန်မာဘာသာပြန်"
                  className="rounded-xl border border-[var(--shelf-border)] bg-[var(--paper-bg)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                />
                <select
                  value={newKind}
                  onChange={(e) => setNewKind(e.target.value as GlossaryTermKind)}
                  aria-label="Glossary term kind"
                  className="rounded-xl border border-[var(--shelf-border)] bg-[var(--paper-bg)] px-3 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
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
                    placeholder={lang === "my" ? "မှတ်ချက် (မထည့်လည်းရ)" : "Notes (optional)"}
                    className="min-w-0 flex-1 rounded-xl border border-[var(--shelf-border)] bg-[var(--paper-bg)] px-3.5 py-2 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={glossaryBusy}
                    className="inline-flex items-center gap-1 rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-strong)] disabled:opacity-60"
                  >
                    <Plus className="h-4 w-4" />
                    <span>{lang === "my" ? "သိမ်း" : "Save"}</span>
                  </button>
                </div>
              </div>
            </form>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
              <input
                type="search"
                value={glossarySearch}
                onChange={(e) => setGlossarySearch(e.target.value)}
                placeholder={
                  lang === "my"
                    ? "ဝေါဟာရ ရှာရန်..."
                    : "Filter glossary terms..."
                }
                className="w-full rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)] py-2.5 pl-10 pr-4 text-sm text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            {filteredGlossary.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--shelf-border)] bg-[var(--card-bg)]/60 p-8 text-center text-sm text-[var(--muted)]">
                {lang === "my"
                  ? "သိမ်းဆည်းထားသော ဝေါဟာရ မရှိသေးပါ။ Gemini Setup နှင့် ဘာသာပြန်သည့်အခါ အလိုအလျောက် စုစည်းပေးပါလိမ့်မည်။"
                  : "No glossary terms yet. Terms added by Gemini during setup & translation appear here automatically."}
              </div>
            ) : (
              <div className="divide-y divide-[var(--shelf-border)] rounded-3xl border border-[var(--shelf-border)] bg-[var(--card-bg)] overflow-hidden">
                {filteredGlossary.map((g) => (
                  <div
                    key={g.en}
                    className="flex items-start justify-between gap-4 p-4 sm:px-6"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-sm text-[var(--ink)]">
                          {g.en}
                        </span>
                        <span className="text-[var(--muted)]">→</span>
                        <span className="font-semibold text-sm text-[var(--accent-strong)]">
                          {g.my}
                        </span>
                        <span className="rounded-full bg-[var(--paper-muted)] px-2 py-0.5 text-[10px] font-semibold text-[var(--muted)]">
                          {g.kind}
                        </span>
                      </div>
                      {g.notes ? (
                        <p className="text-xs text-[var(--muted)]">{g.notes}</p>
                      ) : null}
                    </div>
                    <button
                      type="button"
                      disabled={glossaryBusy}
                      onClick={() => handleGlossaryDelete(g.en)}
                      aria-label={`Delete ${g.en}`}
                      className="rounded-xl p-2 text-[var(--muted)] hover:bg-red-500/10 hover:text-red-600 transition"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {/* TAB 3: Reader Highlight Comments */}
        {tab === "notes" ? (
          <section className="space-y-4">
            {openNotesCount > 0 && book.copyPrompt ? (
              <div className="rounded-3xl border border-[var(--accent)]/30 bg-[var(--accent-soft)]/40 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs sm:text-sm font-medium text-[var(--ink)]">
                  {lang === "my"
                    ? `စာဖတ်သူမှတ်ချက် ${openNotesCount} ခု စောင့်ဆိုင်းနေပါတယ်။ Gemini ကို ညှိခိုင်းဖို့ Prompt ကူးယူနိုင်ပါတယ်။`
                    : `${openNotesCount} open feedback note(s) waiting for Gemini.`}
                </p>
                <GeminiPromptAction prompt={book.copyPrompt} compact />
              </div>
            ) : null}

            {notes.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--shelf-border)] bg-[var(--card-bg)]/60 p-8 text-center text-sm text-[var(--muted)]">
                {lang === "my"
                  ? "စာဖတ်နေရင်း စာကြောင်းကို highlight ဆွဲပြီး မှတ်ချက်ပေးထားတာ မရှိသေးပါ။"
                  : "No reader highlight comments yet. Highlight text while reading to add feedback for Gemini."}
              </div>
            ) : (
              <div className="space-y-3">
                {notes.map((n) => (
                  <div
                    key={n.id}
                    className="rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-4 sm:p-5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          href={`/read/${book.bookId}/${n.chapterIndex}`}
                          className="rounded-full bg-[var(--paper-muted)] px-2.5 py-0.5 text-xs font-bold text-[var(--ink)] hover:text-[var(--accent)]"
                        >
                          Ch. {n.chapterIndex}
                        </Link>
                        <span className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-strong)]">
                          {n.noteType}
                        </span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                            n.status === "applied"
                              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                              : "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                          }`}
                        >
                          {n.status === "applied"
                            ? lang === "my"
                              ? "ပြင်ပြီး"
                              : "Applied"
                            : lang === "my"
                              ? "စောင့်ဆိုင်း"
                              : "Open"}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={noteBusyId === n.id}
                          onClick={() => handleToggleNoteStatus(n)}
                          className="rounded-xl border border-[var(--shelf-border)] px-2.5 py-1 text-xs font-medium text-[var(--ink)] hover:bg-[var(--paper-muted)] disabled:opacity-50"
                        >
                          {n.status === "open"
                            ? lang === "my"
                              ? "ပြီးကြောင်းမှတ်"
                              : "Mark Applied"
                            : lang === "my"
                              ? "ပြန်ဖွင့်"
                              : "Reopen"}
                        </button>
                        <button
                          type="button"
                          disabled={noteBusyId === n.id}
                          onClick={() => handleDeleteNote(n.id)}
                          aria-label="Delete note"
                          className="rounded-xl p-1.5 text-[var(--muted)] hover:bg-red-500/10 hover:text-red-600 disabled:opacity-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                    <p className="text-xs italic text-[var(--muted)] border-l-2 border-[var(--shelf-border)] pl-3">
                      “{n.selectedText}”
                    </p>
                    <p className="text-sm font-medium text-[var(--ink)]">{n.comment}</p>
                    {n.resolutionNote ? (
                      <p className="text-xs text-emerald-700 dark:text-emerald-300">
                        ✓ {n.resolutionNote}
                      </p>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : null}

        {/* TAB 4: Manage Book */}
        {tab === "manage" ? (
          <section className="space-y-4 rounded-3xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-6">
            {manageMsg ? (
              <div className="flex items-start gap-2 rounded-2xl bg-[var(--accent-soft)] p-3.5 text-sm text-[var(--accent-strong)]">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{manageMsg}</span>
              </div>
            ) : null}
            {manageErr ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-2xl bg-red-500/10 p-3.5 text-sm text-red-700 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{manageErr}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[var(--shelf-border)] bg-[var(--paper-bg)] p-4 space-y-3">
                <h3 className="text-sm font-bold text-[var(--ink)] flex items-center gap-2">
                  <Archive className="h-4 w-4 text-[var(--accent)]" />
                  {t.archiveBookBtn}
                </h3>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  {book.canArchive
                    ? lang === "my"
                      ? "အခန်းအားလုံး ပြီးစီးပြီဖြစ်၍ သိမ်းဆည်းထားသော စာရင်းထဲသို့ ပြောင်းနိုင်ပါသည်။"
                      : "All chapters are complete. Move this book to Archived and free raw source space."
                    : lang === "my"
                      ? "အခန်းအားလုံး Ready / Read / Skipped ဖြစ်မှ Archive ပြုလုပ်နိုင်ပါမည်။"
                      : "Finish or skip every chapter before archiving."}
                </p>
                <button
                  type="button"
                  disabled={!book.canArchive || book.status === "archived" || manageBusy !== null}
                  onClick={handleArchive}
                  className="rounded-xl bg-[var(--accent)] px-4 py-2 text-xs font-semibold text-[var(--accent-contrast)] hover:bg-[var(--accent-strong)] disabled:opacity-50"
                >
                  {book.status === "archived"
                    ? t.archivedTab
                    : manageBusy === "archive"
                      ? "..."
                      : t.archiveBookBtn}
                </button>
              </div>

              <div className="rounded-2xl border border-[var(--shelf-border)] bg-[var(--paper-bg)] p-4 space-y-3">
                <h3 className="text-sm font-bold text-[var(--ink)] flex items-center gap-2">
                  <FileMinus className="h-4 w-4 text-[var(--gold)]" />
                  {t.releaseSourceBtn}
                </h3>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  {book.hasRawSource
                    ? lang === "my"
                      ? `မူရင်းဖိုင် ${(book.sourceSizeBytes / (1024 * 1024)).toFixed(2)} MB ကို ဖယ်ရှားပြီး storage နေရာလွတ်စေပါ။ ဘာသာပြန်ပြီးသား အခန်းများ မပျက်စီးပါ။`
                      : `Free ${(book.sourceSizeBytes / (1024 * 1024)).toFixed(2)} MB by deleting the raw EPUB/PDF source while keeping translated chapters.`
                    : lang === "my"
                      ? "မူရင်း EPUB/PDF ဖိုင်ကို ရှင်းလင်းပြီးသားဖြစ်ပါသည်။"
                      : "Raw source file has already been freed."}
                </p>
                <button
                  type="button"
                  disabled={!book.hasRawSource || manageBusy !== null}
                  onClick={handleReleaseSource}
                  className="rounded-xl border border-[var(--shelf-border)] bg-[var(--card-bg)] px-4 py-2 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--paper-muted)] disabled:opacity-50"
                >
                  {manageBusy === "release" ? "..." : t.releaseSourceBtn}
                </button>
              </div>
            </div>

            {/* Danger Zone: Confirm-guarded Delete Book */}
            <div className="rounded-2xl border border-red-300/60 bg-red-500/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-red-700 dark:text-red-300">
                  {t.deleteBookBtn}
                </h3>
                <p className="text-xs text-[var(--muted)] mt-0.5">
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
                    className="rounded-xl px-3 py-2 text-xs font-medium text-[var(--muted)] hover:bg-[var(--paper-muted)]"
                  >
                    {t.cancelBtn}
                  </button>
                  <button
                    type="button"
                    disabled={manageBusy !== null}
                    onClick={handleDeleteBook}
                    className="rounded-xl bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-60"
                  >
                    {manageBusy === "delete" ? "..." : t.deleteConfirmBtn}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-500/10 dark:text-red-300 shrink-0"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t.deleteBookBtn}</span>
                </button>
              )}
            </div>
          </section>
        ) : null}
      </main>
    </div>
  );
}
