"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Check,
  ChevronDown,
  ChevronUp,
  Languages,
  List,
  Loader2,
  Moon,
  Sparkles,
  Sun,
  Sunset,
  Type,
  WifiOff,
  X,
} from "lucide-react";
import { GeminiPromptAction } from "@/components/GeminiPromptAction";
import type { ChapterSummary } from "@/db/repository";
import type { GlossaryTermRow } from "@/db/schema";
import { useUiLang } from "@/lib/i18n";
import {
  hydrateOfflineImages,
  loadChapterOffline,
  saveChapterOffline,
} from "@/lib/offline-idb";
import {
  setFontSizePref,
  setLineHeightPref,
  setThemePref,
  useReaderPrefs,
  type ThemeOption,
} from "@/lib/reader-prefs";

export interface ReaderClientProps {
  book: {
    id: string;
    title: string;
    titleMy: string | null;
    author: string;
    format: "epub" | "pdf";
    register: "modern" | "literary";
    hasRawSource: boolean;
    totalChapters: number;
  };
  chapter: {
    chapterIndex: number;
    titleEn: string;
    titleMy: string | null;
    status: string;
    wordCountMy: number;
    wordCountEn: number;
    readingMinutes: number;
    recapMy: string | null;
    takeaways: string[];
    lastReadScrollPct: number;
  };
  chapters: ChapterSummary[];
  glossary: GlossaryTermRow[];
  initialHtmlMy: string | null;
  initialHtmlEn: string | null;
  chapterPrompt: string | null;
  nextChapterPrompt: string | null;
  nextUntranslatedChapter: number | null;
}

export function ReaderClient({
  book,
  chapter,
  chapters,
  glossary,
  initialHtmlMy,
  initialHtmlEn,
  chapterPrompt,
  nextChapterPrompt,
  nextUntranslatedChapter,
}: ReaderClientProps) {
  const { lang, t } = useUiLang();
  const proseRef = useRef<HTMLDivElement | null>(null);
  const { theme, fontSize, lineHeight } = useReaderPrefs();

  const [htmlMy, setHtmlMy] = useState<string | null>(initialHtmlMy);
  const [htmlEn, setHtmlEn] = useState<string | null>(initialHtmlEn);
  const [viewMode, setViewMode] = useState<"my" | "en">(
    initialHtmlMy ? "my" : "en"
  );
  const [loadingOriginal, setLoadingOriginal] = useState(false);
  const [originalError, setOriginalError] = useState<string | null>(null);

  const [chromeVisible, setChromeVisible] = useState(true);
  const [scrollPct, setScrollPct] = useState(0);
  const [recapOpen, setRecapOpen] = useState(true);
  const [tocOpen, setTocOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [aaOpen, setAaOpen] = useState(false);

  const [offlineSaved, setOfflineSaved] = useState(false);

  const [markingRead, setMarkingRead] = useState(false);
  const [markedReadResult, setMarkedReadResult] = useState<{
    copyPrompt: string | null;
  } | null>(null);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const hasRecap = Boolean(chapter.recapMy) || chapter.takeaways.length > 0;
  const activeHtml = viewMode === "my" ? htmlMy : htmlEn;

  const prevChapter = useMemo(() => {
    const idx = chapters.findIndex(
      (c) => c.chapterIndex === chapter.chapterIndex
    );
    return idx > 0 ? chapters[idx - 1] : null;
  }, [chapters, chapter.chapterIndex]);

  const nextChapter = useMemo(() => {
    const idx = chapters.findIndex(
      (c) => c.chapterIndex === chapter.chapterIndex
    );
    return idx >= 0 && idx + 1 < chapters.length ? chapters[idx + 1] : null;
  }, [chapters, chapter.chapterIndex]);

  // Persist chapter offline & hydrate offline diagram images
  useEffect(() => {
    let active = true;
    async function syncOffline() {
      if (htmlMy || htmlEn) {
        const ok = await saveChapterOffline({
          bookId: book.id,
          chapterIndex: chapter.chapterIndex,
          titleEn: chapter.titleEn,
          titleMy: chapter.titleMy,
          htmlMy,
          htmlEn,
          recapMy: chapter.recapMy,
          takeaways: chapter.takeaways,
          status: chapter.status,
        });
        if (active && ok) setOfflineSaved(true);
      } else {
        const cached = await loadChapterOffline(book.id, chapter.chapterIndex);
        if (active && cached) {
          if (cached.htmlMy) setHtmlMy(cached.htmlMy);
          if (cached.htmlEn) setHtmlEn(cached.htmlEn);
          setOfflineSaved(true);
        }
      }
    }
    void syncOffline();
    return () => {
      active = false;
    };
  }, [
    book.id,
    chapter.chapterIndex,
    chapter.titleEn,
    chapter.titleMy,
    chapter.recapMy,
    chapter.takeaways,
    chapter.status,
    htmlMy,
    htmlEn,
  ]);

  useEffect(() => {
    hydrateOfflineImages(proseRef.current, book.id);
  }, [activeHtml, book.id]);

  // Track vertical reading scroll progress
  useEffect(() => {
    function onScroll() {
      const doc = document.documentElement;
      const scrollTop = window.scrollY || doc.scrollTop;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const pct = Math.max(0, Math.min(100, Math.round((scrollTop / maxScroll) * 100)));
      setScrollPct(pct);
    }
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Close drawers, typography popover, or lightbox on Escape
  useEffect(() => {
    if (!lightboxSrc && !tocOpen && !glossaryOpen && !aaOpen) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setLightboxSrc(null);
        setTocOpen(false);
        setGlossaryOpen(false);
        setAaOpen(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightboxSrc, tocOpen, glossaryOpen, aaOpen]);

  function applyTheme(next: ThemeOption) {
    setThemePref(next);
  }

  function updateFontSize(next: number) {
    setFontSizePref(next);
  }

  function updateLineHeight(next: number) {
    setLineHeightPref(next);
  }

  async function handleSwitchView(next: "my" | "en") {
    setOriginalError(null);
    if (next === "my") {
      setViewMode("my");
      return;
    }
    setViewMode("en");
    if (htmlEn) return;

    setLoadingOriginal(true);
    try {
      const res = await fetch(
        `/api/books/${book.id}/chapters/${chapter.chapterIndex}/original`
      );
      let data: { html?: string; detail?: string } = {};
      try {
        data = (await res.json()) as { html?: string; detail?: string };
      } catch {
        data = {};
      }
      if (!res.ok || !data.html) {
        setOriginalError(
          data.detail ??
            (lang === "my"
              ? `မူရင်းစာသားကို ဖွင့်မရသေးပါ (${res.status})။`
              : `Could not load original English text (${res.status}).`)
        );
      } else {
        setHtmlEn(data.html);
      }
    } catch {
      setOriginalError(
        lang === "my"
          ? "ကွန်ရက်ချိတ်ဆက်မှု စစ်ဆေးပါ။"
          : "Network error loading original chapter."
      );
    } finally {
      setLoadingOriginal(false);
    }
  }

  function handleProseClick(e: React.MouseEvent<HTMLElement>) {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    if (target.tagName === "IMG") {
      const img = target as HTMLImageElement;
      const src = img.currentSrc || img.getAttribute("src") || img.getAttribute("data-asset-src");
      if (src) {
        setLightboxSrc(src);
      }
      return;
    }

    if (
      target.closest("a, button, pre, code, summary, details, input, textarea")
    ) {
      return;
    }

    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) {
      return;
    }

    setAaOpen(false);
    setChromeVisible((v) => !v);
  }

  async function handleMarkRead() {
    setMarkingRead(true);
    try {
      const res = await fetch(
        `/api/books/${book.id}/chapters/${chapter.chapterIndex}/read`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ scrollPct: Math.max(scrollPct, 90) }),
        }
      );
      const data = (await res.json()) as { copyPrompt?: string | null };
      if (res.ok) {
        setMarkedReadResult({
          copyPrompt: data.copyPrompt ?? nextChapterPrompt,
        });
      }
    } finally {
      setMarkingRead(false);
    }
  }

  const displayChapterTitle =
    viewMode === "my" && chapter.titleMy
      ? chapter.titleMy
      : chapter.titleEn || `Chapter ${chapter.chapterIndex}`;

  const effectiveNextPrompt = markedReadResult?.copyPrompt ?? nextChapterPrompt;

  return (
    <div className="min-h-dvh bg-[var(--paper-bg)] text-[var(--ink)]">
      {/* Top Scroll Progress Hairline */}
      <div
        aria-hidden="true"
        className="fixed inset-x-0 top-0 z-50 h-0.5 bg-transparent"
      >
        <div
          className="h-full bg-[var(--accent)] transition-all duration-150"
          style={{ width: `${scrollPct}%` }}
        />
      </div>

      {/* Collapsible Top Reading Chrome */}
      <header
        className={`fixed inset-x-0 top-0 z-40 border-b border-[var(--shelf-border)] bg-[var(--paper-bg)]/94 backdrop-blur-md transition-transform duration-200 ${
          chromeVisible ? "translate-y-0" : "-translate-y-full"
        }`}
      >
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6">
          <Link
            href={`/book/${book.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-[var(--ink)] hover:bg-[var(--paper-muted)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden xs:inline sm:inline">{t.backToBook}</span>
          </Link>

          {/* Language Switcher MY / EN */}
          <div className="inline-flex items-center rounded-xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-0.5 text-xs font-semibold">
            <button
              type="button"
              disabled={!htmlMy}
              onClick={() => handleSwitchView("my")}
              className={`rounded-lg px-2.5 py-1 transition ${
                viewMode === "my"
                  ? "bg-[var(--accent)] text-[var(--accent-contrast)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-40"
              }`}
            >
              မြန်မာ
            </button>
            <button
              type="button"
              onClick={() => handleSwitchView("en")}
              className={`rounded-lg px-2.5 py-1 transition ${
                viewMode === "en"
                  ? "bg-[var(--accent)] text-[var(--accent-contrast)]"
                  : "text-[var(--muted)] hover:text-[var(--ink)]"
              }`}
            >
              EN
            </button>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5">
            <button
              type="button"
              onClick={() => setTocOpen(true)}
              aria-label="Table of contents"
              className="rounded-xl p-2 text-[var(--muted)] hover:bg-[var(--paper-muted)] hover:text-[var(--ink)]"
            >
              <List className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setGlossaryOpen(true)}
              aria-label="Book glossary"
              className="rounded-xl p-2 text-[var(--muted)] hover:bg-[var(--paper-muted)] hover:text-[var(--ink)]"
            >
              <Languages className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setAaOpen((v) => !v)}
              aria-label="Typography and theme"
              className="inline-flex items-center gap-1 rounded-xl border border-[var(--shelf-border)] bg-[var(--card-bg)] px-2.5 py-1.5 text-xs font-bold text-[var(--ink)] hover:bg-[var(--paper-muted)]"
            >
              <Type className="h-3.5 w-3.5" />
              <span>Aa</span>
            </button>
          </div>
        </div>

        {/* Aa Typography Popover */}
        {aaOpen ? (
          <div className="mx-auto max-w-4xl px-3 sm:px-6 pb-3">
            <div className="ml-auto w-full max-w-xs rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-4 shadow-xl space-y-4">
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    { id: "paper", label: "Paper", icon: Sun, bg: "#f7f3ea", fg: "#1f1a14" },
                    { id: "sepia", label: "Sepia", icon: Sunset, bg: "#f1e6d2", fg: "#2e2216" },
                    { id: "night", label: "Night", icon: Moon, bg: "#141210", fg: "#ede6da" },
                  ] as const
                ).map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => applyTheme(item.id)}
                      style={{ backgroundColor: item.bg, color: item.fg }}
                      className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-xs font-semibold ${
                        theme === item.id
                          ? "border-[var(--accent)] ring-2 ring-[var(--accent)]/40"
                          : "border-[var(--shelf-border)]"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-[var(--muted)]">
                  {lang === "my" ? "စာလုံးအရွယ်" : "Font Size"}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => updateFontSize(fontSize - 1)}
                    className="rounded-lg border border-[var(--shelf-border)] px-2.5 py-1 text-xs font-bold"
                  >
                    A-
                  </button>
                  <span className="w-10 text-center text-xs font-semibold">
                    {fontSize}px
                  </span>
                  <button
                    type="button"
                    onClick={() => updateFontSize(fontSize + 1)}
                    className="rounded-lg border border-[var(--shelf-border)] px-2.5 py-1 text-xs font-bold"
                  >
                    A+
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3">
                <span className="text-xs font-medium text-[var(--muted)]">
                  {lang === "my" ? "စာကြောင်းအကွာအဝေး" : "Line Height"}
                </span>
                <div className="flex items-center gap-1.5">
                  {[1.8, 2.0, 2.2].map((lh) => (
                    <button
                      key={lh}
                      type="button"
                      onClick={() => updateLineHeight(lh)}
                      className={`rounded-lg border px-2 py-1 text-xs font-semibold ${
                        Math.abs(lineHeight - lh) < 0.05
                          ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                          : "border-[var(--shelf-border)]"
                      }`}
                    >
                      {lh.toFixed(1)}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </header>

      {/* Main Editorial Reading Column */}
      <main
        onClick={handleProseClick}
        className="mx-auto max-w-[68ch] px-5 pt-20 pb-32 sm:px-8 sm:pt-24"
      >
        {/* Chapter Masthead */}
        <div className="mb-8 space-y-2 border-b border-[var(--shelf-border)] pb-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--muted)]">
            <span>
              {book.titleMy || book.title} · Ch. {chapter.chapterIndex}/{book.totalChapters}
            </span>
            {offlineSaved ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[var(--paper-muted)] px-2.5 py-0.5 text-[11px] font-medium">
                <Check className="h-3 w-3 text-emerald-600" />
                {t.offlineSaved}
              </span>
            ) : null}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-[var(--ink)]">
            {displayChapterTitle}
          </h1>
          {viewMode === "my" && chapter.titleMy && chapter.titleEn ? (
            <p className="text-sm text-[var(--muted)]">{chapter.titleEn}</p>
          ) : null}
        </div>

        {/* Calm Banner if chapter isn't translated yet */}
        {!htmlMy && chapterPrompt ? (
          <div className="mb-8 rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-5 space-y-3 shadow-xs">
            <div className="flex items-start gap-2.5">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[var(--gold)]" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-[var(--ink)]">
                  {t.untranslatedBannerTitle}
                </p>
                <p className="text-xs leading-relaxed text-[var(--muted)]">
                  {t.untranslatedBannerBody}
                </p>
              </div>
            </div>
            <div className="pl-6">
              <GeminiPromptAction
                prompt={chapterPrompt}
                label={t.startTranslationPrompt}
                variant="primary"
              />
            </div>
          </div>
        ) : null}

        {/* Collapsible Chapter Recap + 3 Takeaways */}
        {hasRecap ? (
          <div className="mb-9 rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)]/90 overflow-hidden">
            <button
              type="button"
              onClick={() => setRecapOpen((o) => !o)}
              className="flex w-full items-center justify-between gap-2 px-5 py-3.5 text-left text-xs sm:text-sm font-bold text-[var(--accent-strong)] bg-[var(--accent-soft)]/50"
            >
              <span className="flex items-center gap-2">
                <BookMarked className="h-4 w-4" />
                {t.recapHeading}
              </span>
              {recapOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
            {recapOpen ? (
              <div className="p-5 space-y-3.5 text-sm leading-relaxed text-[var(--ink)]">
                {chapter.recapMy ? <p>{chapter.recapMy}</p> : null}
                {chapter.takeaways.length > 0 ? (
                  <ul className="space-y-2 border-t border-[var(--shelf-border)] pt-3 list-disc pl-5">
                    {chapter.takeaways.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Rendered Prose */}
        {viewMode === "en" && loadingOriginal ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--muted)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>
              {lang === "my"
                ? "မူရင်းစာသား ဖွင့်နေပါသည်..."
                : "Loading original chapter..."}
            </span>
          </div>
        ) : viewMode === "en" && originalError ? (
          <div className="rounded-2xl border border-amber-300/60 bg-amber-500/10 p-5 text-sm text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>{originalError}</span>
          </div>
        ) : activeHtml ? (
          <article
            ref={proseRef}
            className="reader-prose"
            style={
              {
                "--reader-font-size": `${fontSize}px`,
                "--reader-line-height": `${lineHeight}`,
              } as React.CSSProperties
            }
            dangerouslySetInnerHTML={{ __html: activeHtml }}
          />
        ) : (
          <div className="rounded-2xl border border-dashed border-[var(--shelf-border)] p-8 text-center text-sm text-[var(--muted)]">
            {lang === "my"
              ? "ဤအခန်း၏ စာသားကို မရရှိနိုင်သေးပါ။"
              : "Chapter text is unavailable because the raw source was freed before translation."}
          </div>
        )}

        {/* End-of-Chapter Finish Card */}
        <footer className="mt-14 border-t border-[var(--shelf-border)] pt-8 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              disabled={markingRead}
              onClick={handleMarkRead}
              className="inline-flex items-center justify-center gap-2 rounded-2xl bg-[var(--accent)] px-5 py-3 text-sm font-semibold text-[var(--accent-contrast)] shadow-sm transition hover:bg-[var(--accent-strong)] disabled:opacity-60"
            >
              <Check className="h-4 w-4" />
              <span>
                {markedReadResult ? t.markedReadDone : t.markReadBtn}
              </span>
            </button>

            <div className="flex items-center gap-2">
              {prevChapter ? (
                <Link
                  href={`/read/${book.id}/${prevChapter.chapterIndex}`}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)] px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-[var(--paper-muted)]"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{t.prevChapter}</span>
                </Link>
              ) : null}
              {nextChapter ? (
                <Link
                  href={`/read/${book.id}/${nextChapter.chapterIndex}`}
                  className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)] px-4 py-2.5 text-xs sm:text-sm font-semibold hover:bg-[var(--paper-muted)]"
                >
                  <span>{t.nextChapter}</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              ) : null}
            </div>
          </div>

          {effectiveNextPrompt &&
          nextUntranslatedChapter &&
          nextUntranslatedChapter !== chapter.chapterIndex ? (
            <div className="rounded-2xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[var(--muted)]">
                {lang === "my"
                  ? `နောက်အခန်း (${nextUntranslatedChapter}) ကို Gemini နဲ့ ဘာသာပြန်ဖို့ အဆင်သင့်ပါ။`
                  : `Ready to translate Chapter ${nextUntranslatedChapter} with Gemini.`}
              </p>
              <GeminiPromptAction
                prompt={effectiveNextPrompt}
                label={t.nextTranslationPrompt(nextUntranslatedChapter)}
                compact
              />
            </div>
          ) : null}
        </footer>
      </main>

      {/* Collapsible Bottom Bar */}
      <div
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-[var(--shelf-border)] bg-[var(--paper-bg)]/94 backdrop-blur-md transition-transform duration-200 ${
          chromeVisible ? "translate-y-0" : "translate-y-full"
        }`}
      >
        <div className="mx-auto flex max-w-4xl items-center justify-between px-4 py-2 text-xs text-[var(--muted)] sm:px-6">
          <span>
            Ch. {chapter.chapterIndex} / {book.totalChapters}
          </span>
          <span>{scrollPct}%</span>
        </div>
      </div>

      {/* TOC Drawer */}
      {tocOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
          onClick={() => setTocOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={t.chaptersTab}
            onClick={(e) => e.stopPropagation()}
            className="h-full w-full max-w-sm border-l border-[var(--shelf-border)] bg-[var(--card-bg)] p-5 shadow-2xl overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[var(--shelf-border)]">
              <h2 className="text-base font-bold text-[var(--ink)]">
                {t.chaptersTab}
              </h2>
              <button
                type="button"
                aria-label="Close chapters"
                onClick={() => setTocOpen(false)}
                className="rounded-xl p-1.5 text-[var(--muted)] hover:bg-[var(--paper-muted)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 space-y-1.5">
              {chapters.map((c) => {
                const isCurrent = c.chapterIndex === chapter.chapterIndex;
                return (
                  <Link
                    key={c.id}
                    href={`/read/${book.id}/${c.chapterIndex}`}
                    onClick={() => setTocOpen(false)}
                    className={`flex items-start gap-3 rounded-xl px-3 py-2.5 text-xs sm:text-sm transition ${
                      isCurrent
                        ? "bg-[var(--accent-soft)] text-[var(--accent-strong)] font-bold"
                        : "hover:bg-[var(--paper-muted)] text-[var(--ink)]"
                    }`}
                  >
                    <span className="mt-0.5 text-xs opacity-70 w-5 shrink-0">
                      {c.chapterIndex}.
                    </span>
                    <span className="flex-1 leading-snug">
                      {c.titleMy || c.titleEn || `Chapter ${c.chapterIndex}`}
                    </span>
                  </Link>
                );
              })}
            </div>
          </aside>
        </div>
      ) : null}

      {/* Glossary Drawer */}
      {glossaryOpen ? (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-[2px]"
          onClick={() => setGlossaryOpen(false)}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={t.glossaryTab}
            onClick={(e) => e.stopPropagation()}
            className="h-full w-full max-w-sm border-l border-[var(--shelf-border)] bg-[var(--card-bg)] p-5 shadow-2xl overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[var(--shelf-border)]">
              <h2 className="text-base font-bold text-[var(--ink)]">
                {t.glossaryTab}
              </h2>
              <button
                type="button"
                onClick={() => setGlossaryOpen(false)}
                className="rounded-xl p-1.5 text-[var(--muted)] hover:bg-[var(--paper-muted)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-3 space-y-3">
              {glossary.length === 0 ? (
                <p className="text-xs text-[var(--muted)] py-6 text-center">
                  {lang === "my"
                    ? "ဝေါဟာရစာရင်း မရှိသေးပါ။"
                    : "No glossary terms yet."}
                </p>
              ) : (
                glossary.map((g) => (
                  <div
                    key={g.id}
                    className="rounded-xl border border-[var(--shelf-border)] bg-[var(--paper-bg)] p-3 space-y-1"
                  >
                    <p className="text-xs font-bold text-[var(--ink)]">{g.enTerm}</p>
                    <p className="text-sm font-semibold text-[var(--accent-strong)]">
                      {g.myTerm}
                    </p>
                    {g.notes ? (
                      <p className="text-[11px] text-[var(--muted)]">{g.notes}</p>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>
      ) : null}

      {/* Diagram Lightbox Modal */}
      {lightboxSrc ? (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLightboxSrc(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxSrc(null)}
            aria-label="Close diagram preview"
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
          >
            <X className="h-5 w-5" />
          </button>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightboxSrc}
            alt="Diagram preview"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90dvh] max-w-[94vw] rounded-2xl object-contain shadow-2xl"
          />
        </div>
      ) : null}
    </div>
  );
}
