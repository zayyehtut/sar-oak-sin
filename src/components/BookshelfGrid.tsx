"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { BookOpen, BookPlus, Search, Settings2 } from "lucide-react";
import { BookCover } from "@/components/BookCover";
import { StorageDrawer } from "@/components/StorageDrawer";
import { UploadBookModal } from "@/components/UploadBookModal";
import { useUiLang } from "@/lib/i18n";
import type { BookCardSummary } from "@/lib/services/books";
import type { QuotaStatus } from "@/lib/storage/quota";

export interface BookshelfGridProps {
  initialBooks: BookCardSummary[];
  initialQuota: QuotaStatus;
  ownerEmail: string;
  isAdmin?: boolean;
  mcpUrl?: string;
}

export function BookshelfGrid({
  initialBooks,
  initialQuota,
  ownerEmail,
  isAdmin = false,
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
    <div className="min-h-dvh bg-[var(--bg-window)] text-[var(--ink)] pb-16">
      {/* Slim Flat Readest Header */}
      <header className="sticky top-0 z-30 h-14 border-b border-[var(--border)] bg-[var(--bg-window)]">
        <div className="mx-auto flex h-full max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <Link
            href="/"
            className="flex items-center gap-2.5 text-[var(--ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] rounded-md"
          >
            <BookOpen className="h-5 w-5 text-[var(--accent)]" />
            <span className="text-base font-bold leading-none">{t.brand}</span>
            <span className="hidden sm:inline text-xs text-[var(--ink-muted)]">
              · {t.brandSub}
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setUploadOpen(true)}
              className="btn-accent inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-semibold"
            >
              <BookPlus className="h-4 w-4" />
              <span>{t.uploadBtn}</span>
            </button>

            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={t.settingsTooltip}
              title={t.settingsTooltip}
              className="btn-ghost relative inline-flex h-9 w-9 items-center justify-center rounded-full text-[var(--ink-secondary)]"
            >
              <Settings2 className="h-4 w-4" />
              {quota.warnThreshold ? (
                <span
                  aria-label="Storage warning"
                  className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-[var(--status-warn-ink)]"
                />
              ) : null}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-6 sm:px-6 sm:pt-8 space-y-7">
        {/* Clean Library Heading & Filter Controls */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center justify-between gap-4">
            <h1 className="text-xl sm:text-2xl font-bold text-[var(--ink)]">
              {t.brand}
            </h1>

            <div className="inline-flex rounded-lg border border-[var(--border)] bg-[var(--bg-view)] p-0.5 text-xs font-medium">
              <button
                type="button"
                onClick={() => setTab("active")}
                className={`rounded-md px-3 py-1.5 transition-colors duration-150 ${
                  tab === "active"
                    ? "bg-[var(--bg-card)] text-[var(--ink)] shadow-2xs"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                }`}
              >
                {t.activeTab} ({activeBooks.length})
              </button>
              <button
                type="button"
                onClick={() => setTab("archived")}
                className={`rounded-md px-3 py-1.5 transition-colors duration-150 ${
                  tab === "archived"
                    ? "bg-[var(--bg-card)] text-[var(--ink)] shadow-2xs"
                    : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                }`}
              >
                {t.archivedTab} ({archivedBooks.length})
              </button>
            </div>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t.searchPlaceholder}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-card)] py-2 pl-9 pr-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>
        </div>

        {/* Calm Featured Continue Reading Strip */}
        {featuredBook && tab === "active" && !query.trim() ? (
          <section
            aria-label={t.currentlyReading}
            className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4 sm:p-5"
          >
            <div className="flex items-start gap-4 sm:gap-5">
              <Link href={featuredBook.bookUrl} className="group shrink-0">
                <BookCover
                  title={featuredBook.title}
                  titleMy={featuredBook.titleMy}
                  author={featuredBook.author}
                  format={featuredBook.format}
                  coverUrl={featuredBook.coverUrl}
                  coverPalette={featuredBook.coverPalette}
                  size="sm"
                />
              </Link>

              <div className="min-w-0 flex-1 space-y-2.5">
                <p className="text-xs font-medium text-[var(--ink-muted)]">
                  {t.currentlyReading}
                </p>

                <div>
                  <Link
                    href={featuredBook.bookUrl}
                    className="block text-base sm:text-lg font-bold leading-snug text-[var(--ink)] hover:text-[var(--accent)] transition-colors duration-150"
                  >
                    {featuredBook.displayTitle}
                  </Link>
                  {featuredBook.author ? (
                    <p className="mt-0.5 text-xs sm:text-sm text-[var(--ink-muted)] truncate">
                      {featuredBook.author}
                    </p>
                  ) : null}
                </div>

                {/* Single clean dot-separated metadata line */}
                <p className="text-xs text-[var(--ink-muted)]">
                  <span>{featuredBook.format.toUpperCase()}</span>
                  <span> · </span>
                  <span>
                    {t.chaptersReady(featuredBook.readyChapters, featuredBook.totalChapters)}
                  </span>
                  {!featuredBook.setupCompleted ? (
                    <>
                      <span> · </span>
                      <span className="font-medium text-[var(--status-warn-ink)]">
                        {t.needsSetupShort}
                      </span>
                    </>
                  ) : null}
                  {featuredBook.openNotesCount > 0 ? (
                    <>
                      <span> · </span>
                      <span className="font-medium text-[var(--accent-ink)]">
                        {lang === "my"
                          ? `မှတ်ချက် ${featuredBook.openNotesCount}`
                          : `${featuredBook.openNotesCount} notes`}
                      </span>
                    </>
                  ) : null}
                </p>

                {/* Honest hairline progress */}
                <div className="h-1 max-w-md overflow-hidden rounded-full bg-[var(--bg-view)]">
                  <div
                    className="h-full rounded-full bg-[var(--accent)] transition-all duration-300"
                    style={{ width: `${Math.max(0, featuredBook.readyPercent)}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Link
                    href={`/read/${featuredBook.bookId}/${featuredTargetChapter}`}
                    className="btn-contrast inline-flex items-center rounded-lg px-4 py-2 text-xs sm:text-sm font-semibold"
                  >
                    {featuredBook.readyChapters > 0
                      ? t.continueChapter(featuredTargetChapter)
                      : t.readOriginalFirstChapter}
                  </Link>
                  <Link
                    href={featuredBook.bookUrl}
                    className="inline-flex items-center rounded-lg border border-[var(--border)] bg-[var(--bg-window)] px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--bg-view)]"
                  >
                    {t.openInsideCover}
                  </Link>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* Apple Books / Readest Flat Cover Grid */}
        {filteredBooks.length === 0 ? (
          <section className="rounded-lg border border-dashed border-[var(--border-strong)] bg-[var(--bg-view)]/60 px-6 py-12 text-center space-y-4">
            <BookOpen className="mx-auto h-8 w-8 text-[var(--ink-muted)]" />
            <div className="space-y-1.5">
              <h2 className="text-base sm:text-lg font-semibold text-[var(--ink)]">
                {tab === "archived"
                  ? t.emptyArchivedDesc
                  : query.trim()
                    ? lang === "my"
                      ? "ရှာဖွေမှုနှင့် ကိုက်ညီသော စာအုပ်မတွေ့ပါ"
                      : "No books match your search"
                    : t.emptyShelfTitle}
              </h2>
              {tab === "active" && !query.trim() ? (
                <p className="mx-auto max-w-md text-xs sm:text-sm leading-relaxed text-[var(--ink-muted)]">
                  {t.emptyShelfDesc}
                </p>
              ) : null}
            </div>

            {tab === "active" && !query.trim() ? (
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setUploadOpen(true)}
                  className="btn-accent inline-flex items-center gap-1.5 rounded-lg px-4 py-2.5 text-sm font-semibold"
                >
                  <BookPlus className="h-4 w-4" />
                  <span>{t.uploadFirstBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--bg-view)]"
                >
                  <Settings2 className="h-4 w-4 text-[var(--ink-muted)]" />
                  <span>{t.geminiSetupTitle}</span>
                </button>
              </div>
            ) : null}
          </section>
        ) : (
          <section
            aria-label="Book library"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-x-5 gap-y-8"
          >
            {filteredBooks.map((book) => (
              <Link
                key={book.bookId}
                href={book.bookUrl}
                className="group flex flex-col focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border-strong)] rounded-md"
              >
                <BookCover
                  title={book.title}
                  titleMy={book.titleMy}
                  author={book.author}
                  format={book.format}
                  coverUrl={book.coverUrl}
                  coverPalette={book.coverPalette}
                />

                <div className="mt-2.5 space-y-1">
                  {book.readyPercent > 0 ? (
                    <div className="h-[2px] w-full overflow-hidden rounded-full bg-[var(--border)]">
                      <div
                        className="h-full bg-[var(--accent)]"
                        style={{ width: `${Math.min(100, book.readyPercent)}%` }}
                      />
                    </div>
                  ) : null}

                  <h2 className="line-clamp-2 text-xs sm:text-sm font-semibold leading-snug text-[var(--ink)] group-hover:text-[var(--accent)] transition-colors duration-150">
                    {book.displayTitle}
                  </h2>

                  {book.author ? (
                    <p className="line-clamp-1 text-xs text-[var(--ink-muted)]">
                      {book.author}
                    </p>
                  ) : null}

                  <p className="text-[11px] text-[var(--ink-muted)]">
                    {t.chaptersReady(book.readyChapters, book.totalChapters)}
                    {book.openNotesCount > 0 ? (
                      <span className="text-[var(--status-warn-ink)]">
                        {lang === "my"
                          ? ` · မှတ်ချက် ${book.openNotesCount}`
                          : ` · ${book.openNotesCount} notes`}
                      </span>
                    ) : null}
                  </p>
                </div>
              </Link>
            ))}
          </section>
        )}
      </main>

      <UploadBookModal open={uploadOpen} onClose={() => setUploadOpen(false)} />
      <StorageDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        quota={quota}
        ownerEmail={ownerEmail}
        isAdmin={isAdmin}
        mcpUrl={mcpUrl}
        onPruned={refreshShelf}
      />
    </div>
  );
}
