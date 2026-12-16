"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  BookPlus,
  Download,
  MessageSquareText,
  Search,
  Settings2,
  Sparkles,
} from "lucide-react";
import { BookCover } from "@/components/BookCover";
import { GeminiPromptAction } from "@/components/GeminiPromptAction";
import { StorageDrawer } from "@/components/StorageDrawer";
import { UploadBookModal } from "@/components/UploadBookModal";
import { useUiLang } from "@/lib/i18n";
import type { BookCardSummary } from "@/lib/services/books";
import type { QuotaStatus } from "@/lib/storage/quota";

export interface BookshelfGridProps {
  initialBooks: BookCardSummary[];
  initialQuota: QuotaStatus;
  ownerEmail: string;
  mcpUrl?: string;
}

function chunkIntoShelves<T>(items: T[], size: number): T[][] {
  const rows: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    rows.push(items.slice(i, i + size));
  }
  return rows;
}

export function BookshelfGrid({
  initialBooks,
  initialQuota,
  ownerEmail,
  mcpUrl,
}: BookshelfGridProps) {
  const { lang, t } = useUiLang();
  const [booksOverride, setBooksOverride] = useState<{
    base: BookCardSummary[];
    value: BookCardSummary[];
  } | null>(null);
  const [quotaOverride, setQuotaOverride] = useState<{
    base: QuotaStatus;
    value: QuotaStatus;
  } | null>(null);
  const [tab, setTab] = useState<"active" | "archived">("active");
  const [query, setQuery] = useState("");
  const [uploadOpen, setUploadOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const books =
    booksOverride && booksOverride.base === initialBooks
      ? booksOverride.value
      : initialBooks;
  const quota =
    quotaOverride && quotaOverride.base === initialQuota
      ? quotaOverride.value
      : initialQuota;

  const activeBooks = useMemo(
    () => books.filter((b) => b.status !== "archived"),
    [books]
  );
  const archivedBooks = useMemo(
    () => books.filter((b) => b.status === "archived"),
    [books]
  );

  const featuredBook = useMemo(() => {
    const readingFirst = activeBooks.find((b) => b.status === "reading");
    return readingFirst ?? activeBooks[0] ?? null;
  }, [activeBooks]);

  const tabBooks = tab === "active" ? activeBooks : archivedBooks;

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tabBooks;
    return tabBooks.filter(
      (b) =>
        b.displayTitle.toLowerCase().includes(q) ||
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q)
    );
  }, [tabBooks, query]);

  const shelfRows = useMemo(() => chunkIntoShelves(filteredBooks, 4), [filteredBooks]);

  async function refreshShelf() {
    try {
      const res = await fetch("/api/books?status=all", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        books?: BookCardSummary[];
        quota?: QuotaStatus;
      };
      if (data.books) {
        setBooksOverride({ base: initialBooks, value: data.books });
      }
      if (data.quota) {
        setQuotaOverride({ base: initialQuota, value: data.quota });
      }
    } catch {
      // ignore transient refresh failure
    }
  }

  const featuredTargetChapter = featuredBook?.continueChapter ?? 1;

  return (
    <div className="editorial-canvas min-h-dvh pb-20">
      {/* Slim Calm Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--shelf-border)]/80 bg-[var(--paper-bg)]/88 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-3 text-[var(--ink)] focus:outline-none"
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] shadow-sm">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <span className="block text-base sm:text-lg font-bold leading-tight tracking-tight">
                {t.brand}
              </span>
              <span className="block text-[11px] font-medium text-[var(--muted)]">
                {t.brandSub}
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] px-3.5 py-2.5 sm:px-4 text-xs sm:text-sm font-semibold text-[var(--accent-contrast)] shadow-sm transition hover:bg-[var(--accent-strong)]"
            >
              <BookPlus className="h-4 w-4" />
              <span>{t.uploadBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t.settingsTooltip}
              title={t.settingsTooltip}
              className="relative inline-flex h-10 w-10 items-center justify-center rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)] text-[var(--muted)] transition hover:bg-[var(--paper-muted)] hover:text-[var(--ink)]"
            >
              <Settings2 className="h-4 w-4" />
              {quota.warnThreshold ? (
                <span
                  aria-label="Storage warning"
                  className="absolute right-2 top-2 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-[var(--card-bg)]"
                />
              ) : null}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-6 sm:px-6 sm:pt-9 space-y-8">
        {/* Featured Reading Desk (when shelf has at least 1 active book) */}
        {featuredBook && tab === "active" && !query.trim() ? (
          <section
            aria-label={t.currentlyReading}
            className="rounded-3xl border border-[var(--shelf-border)] bg-[var(--card-bg)]/95 p-5 sm:p-7 shadow-[0_14px_40px_rgba(40,25,10,0.06)]"
          >
            <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
              <Link
                href={featuredBook.bookUrl}
                className="group shrink-0 focus:outline-none"
              >
                <BookCover
                  title={featuredBook.title}
                  titleMy={featuredBook.titleMy}
                  author={featuredBook.author}
                  format={featuredBook.format}
                  coverUrl={featuredBook.coverUrl}
                  coverLetter={featuredBook.coverLetter}
                  coverPalette={featuredBook.coverPalette}
                  hasRibbon={featuredBook.readyChapters > 0}
                  progressPct={featuredBook.readyPercent}
                  size="lg"
                />
              </Link>

              <div className="flex-1 min-w-0 text-center sm:text-left space-y-3.5">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent-strong)]">
                    <Sparkles className="h-3 w-3" />
                    {t.currentlyReading}
                  </span>
                  <span className="rounded-full border border-[var(--shelf-border)] bg-[var(--paper-muted)]/60 px-2.5 py-0.5 text-[11px] font-medium text-[var(--muted)]">
                    {featuredBook.format.toUpperCase()} ·{" "}
                    {t.chaptersReady(featuredBook.readyChapters, featuredBook.totalChapters)}
                  </span>
                  {!featuredBook.setupCompleted ? (
                    <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                      {lang === "my" ? "Setup လိုသေး" : "Needs setup"}
                    </span>
                  ) : null}
                  {featuredBook.openNotesCount > 0 ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
                      <MessageSquareText className="h-3 w-3" />
                      {lang === "my"
                        ? `မှတ်ချက် ${featuredBook.openNotesCount}`
                        : `${featuredBook.openNotesCount} notes`}
                    </span>
                  ) : null}
                </div>

                <div>
                  <Link
                    href={featuredBook.bookUrl}
                    className="block text-xl sm:text-2xl font-bold leading-snug text-[var(--ink)] hover:text-[var(--accent)] transition"
                  >
                    {featuredBook.displayTitle}
                  </Link>
                  {featuredBook.author ? (
                    <p className="mt-1 text-sm text-[var(--muted)]">
                      {featuredBook.author}
                    </p>
                  ) : null}
                </div>

                {/* Progress bar */}
                <div className="max-w-md mx-auto sm:mx-0">
                  <div className="h-2 overflow-hidden rounded-full bg-[var(--paper-muted)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all duration-500"
                      style={{
                        width: `${
                          featuredBook.readyPercent > 0
                            ? featuredBook.readyPercent
                            : 4
                        }%`,
                      }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
                  <Link
                    href={`/read/${featuredBook.bookId}/${featuredTargetChapter}`}
                    className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] shadow-sm transition hover:bg-[var(--accent-strong)]"
                  >
                    <BookOpen className="h-4 w-4" />
                    <span>
                      {featuredBook.readyChapters > 0
                        ? t.continueChapter(featuredTargetChapter)
                        : t.readOriginalFirstChapter}
                    </span>
                  </Link>

                  <Link
                    href={featuredBook.bookUrl}
                    className="inline-flex items-center rounded-2xl border border-[var(--shelf-border)] bg-[var(--paper-bg)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] transition hover:bg-[var(--paper-muted)]"
                  >
                    {t.openInsideCover}
                  </Link>

                  {featuredBook.copyPrompt ? (
                    <GeminiPromptAction
                      prompt={featuredBook.copyPrompt}
                      compact
                      className="justify-center sm:justify-start"
                    />
                  ) : null}
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* Filter Tabs + Optional Search */}
        <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex self-start rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-1 shadow-xs">
            <button
              type="button"
              onClick={() => setTab("active")}
              className={`rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${
                tab === "active"
                  ? "bg-[var(--accent)] text-[var(--accent-contrast)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {t.activeTab} ({activeBooks.length})
            </button>
            <button
              type="button"
              onClick={() => setTab("archived")}
              className={`rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold transition ${
                tab === "archived"
                  ? "bg-[var(--accent)] text-[var(--accent-contrast)] shadow-xs"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              {t.archivedTab} ({archivedBooks.length})
            </button>
          </div>

          {tabBooks.length >= 4 || query ? (
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t.searchPlaceholder}
                className="w-full rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)] py-2.5 pl-10 pr-4 text-sm text-[var(--ink)] placeholder:text-[var(--muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          ) : null}
        </section>

        {/* Tactile Wooden Bookshelves or Empty State */}
        {filteredBooks.length === 0 ? (
          <section className="rounded-3xl border border-dashed border-[var(--shelf-border)] bg-[var(--card-bg)]/80 px-6 py-14 text-center space-y-4">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <BookOpen className="h-8 w-8" />
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[var(--ink)]">
              {tab === "active"
                ? query.trim()
                  ? lang === "my"
                    ? "ရှာဖွေမှုနှင့် ကိုက်ညီသော စာအုပ်မတွေ့ပါ"
                    : "No matching books found"
                  : t.emptyShelfTitle
                : t.emptyArchivedDesc}
            </h1>
            {tab === "active" && !query.trim() ? (
              <>
                <p className="mx-auto max-w-md text-sm leading-relaxed text-[var(--muted)]">
                  {t.emptyShelfDesc}
                </p>
                <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setUploadOpen(true)}
                    className="inline-flex items-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-contrast)] shadow-sm transition hover:bg-[var(--accent-strong)]"
                  >
                    <BookPlus className="h-4 w-4" />
                    <span>{t.uploadFirstBtn}</span>
                  </button>
                  <a
                    href="/api/skill/download"
                    download="sar-oak-sin-skill.zip"
                    className="inline-flex items-center gap-2 rounded-2xl border border-[var(--shelf-border)] bg-[var(--paper-bg)] px-4 py-3 text-sm font-semibold text-[var(--ink)] transition hover:bg-[var(--paper-muted)]"
                  >
                    <Download className="h-4 w-4 text-[var(--accent)]" />
                    <span>{t.downloadSkillZip}</span>
                  </a>
                </div>
              </>
            ) : null}
          </section>
        ) : (
          <div className="space-y-9">
            {shelfRows.map((row, rowIdx) => (
              <div key={`shelf-${rowIdx}`} className="space-y-3">
                <div className="px-2 sm:px-4">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-5 gap-y-8 items-start">
                    {row.map((book) => (
                      <Link
                        key={book.bookId}
                        href={book.bookUrl}
                        className="group flex flex-col focus:outline-none"
                      >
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
                        />
                        <div className="mt-3 space-y-1 px-0.5">
                          <h3 className="line-clamp-2 text-sm font-bold leading-snug text-[var(--ink)] group-hover:text-[var(--accent)] transition">
                            {book.displayTitle}
                          </h3>
                          {book.author ? (
                            <p className="line-clamp-1 text-xs text-[var(--muted)]">
                              {book.author}
                            </p>
                          ) : null}
                          <div className="flex flex-wrap items-center gap-1.5">
                            <p className="text-[11px] font-medium text-[var(--accent-strong)]">
                              {t.chaptersReady(book.readyChapters, book.totalChapters)}
                            </p>
                            {book.openNotesCount > 0 ? (
                              <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                {book.openNotesCount} {lang === "my" ? "မှတ်ချက်" : "notes"}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
                {/* Warm Teak Shelf Ledge */}
                <div className="wood-shelf-ledge" aria-hidden="true" />
              </div>
            ))}
          </div>
        )}
      </main>

      <UploadBookModal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
      />

      <StorageDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        quota={quota}
        ownerEmail={ownerEmail}
        mcpUrl={mcpUrl}
        onPruned={refreshShelf}
      />
    </div>
  );
}
