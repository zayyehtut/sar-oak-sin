"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Check,
  ChevronDown,
  ChevronUp,
  Highlighter,
  Languages,
  List,
  Loader2,
  MessageSquarePlus,
  MessageSquareText,
  Type,
  WifiOff,
  X,
} from "lucide-react";
import { GeminiPromptAction } from "@/components/GeminiPromptAction";
import {
  ReaderNoteCard,
  type ReaderNoteKind,
  type ReaderNoteState,
} from "@/components/ReaderNoteCard";
import { ThemeSwatches } from "@/components/ThemeSwatches";
import { HighlightActionBar } from "@/components/reader/HighlightActionBar";
import { MemoizedProse } from "@/components/reader/MemoizedProse";
import { NoteComposerSheet } from "@/components/reader/NoteComposerSheet";
import {
  ReaderLightbox,
  type LightboxState,
} from "@/components/reader/ReaderLightbox";
import { ReaderSheet } from "@/components/reader/ReaderSheet";
import type { ChapterSummary } from "@/db/repository";
import type { GlossaryTermRow } from "@/db/schema";
import { useUiLang } from "@/lib/i18n";
import {
  hydrateOfflineImages,
  loadChapterOffline,
  resolveOfflineImageUrl,
  saveChapterOffline,
} from "@/lib/offline-idb";
import {
  applyCustomHighlight,
  clearCustomHighlight,
  collectBlockTextNodes,
  computeFallbackOverlayRects,
  computeNextTapRange,
  createRangeFromOffsets,
  extractContextWindow,
  extractTokenRangeText,
  findHighlightableBlock,
  nudgeTokenRange,
  resolveTapTokenIndex,
  segmentBlockTokens,
  type BlockTextMap,
  type HighlightOverlayRect,
  type WordToken,
} from "@/lib/reader-highlight";
import {
  setFontSizePref,
  setLineHeightPref,
  setThemePref,
  useReaderPrefs,
} from "@/lib/reader-prefs";

export type ReaderNoteType = ReaderNoteKind;
export type ReaderNoteStatus = ReaderNoteState;

interface ActiveTapHighlight {
  blockEl: HTMLElement;
  map: BlockTextMap;
  tokens: WordToken[];
  startIdx: number;
  endIdx: number;
  selectedText: string;
  contextSnippet: string;
}

export interface ReaderNoteClientItem {
  id: string;
  chapterIndex: number;
  selectedText: string;
  contextSnippet: string;
  noteType: ReaderNoteKind;
  comment: string;
  status: ReaderNoteState;
  resolutionNote: string | null;
  createdAt: string;
  resolvedAt: string | null;
}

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
  initialNotes: ReaderNoteClientItem[];
  bookOpenNotesCount: number;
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
  initialNotes,
  bookOpenNotesCount,
  initialHtmlMy,
  initialHtmlEn,
  chapterPrompt,
  nextChapterPrompt,
  nextUntranslatedChapter,
}: ReaderClientProps) {
  const { lang, t } = useUiLang();
  const proseRef = useRef<HTMLElement | null>(null);
  const proseWrapRef = useRef<HTMLDivElement | null>(null);
  const lightboxRef = useRef<LightboxState | null>(null);
  const wasSelectingRef = useRef(false);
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
  const [recapOpen, setRecapOpen] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [glossaryOpen, setGlossaryOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [aaOpen, setAaOpen] = useState(false);

  const [offlineSaved, setOfflineSaved] = useState(false);
  const [markingRead, setMarkingRead] = useState(false);
  const [markedReadResult, setMarkedReadResult] = useState<{
    copyPrompt: string | null;
  } | null>(null);
  const [lightbox, setLightbox] = useState<LightboxState | null>(null);

  // Two-Tap Highlight mode (zero OS selection popup overlap on mobile) + Desktop Selection Bar
  const [annotateMode, setAnnotateMode] = useState(false);
  const [tapHighlight, setTapHighlight] = useState<ActiveTapHighlight | null>(null);
  const [tapHistory, setTapHistory] = useState<ActiveTapHighlight[]>([]);
  const [fallbackRects, setFallbackRects] = useState<HighlightOverlayRect[]>([]);
  const [notes, setNotes] = useState<ReaderNoteClientItem[]>(initialNotes);
  const [selectionDraft, setSelectionDraft] = useState<{
    selectedText: string;
    contextSnippet: string;
  } | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerSession, setComposerSession] = useState(0);
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [noteCreatedPrompt, setNoteCreatedPrompt] = useState<string | null>(null);
  const [noteMutatingId, setNoteMutatingId] = useState<string | null>(null);

  const hasRecap = Boolean(chapter.recapMy) || chapter.takeaways.length > 0;
  const activeHtml = viewMode === "my" ? htmlMy : htmlEn;

  const chapterOpenNotesCount = useMemo(
    () => notes.filter((n) => n.status === "open").length,
    [notes]
  );

  const totalBookOpenNotesCount = useMemo(() => {
    const initialChapterOpen = initialNotes.filter(
      (n) => n.status === "open"
    ).length;
    return Math.max(
      0,
      bookOpenNotesCount - initialChapterOpen + chapterOpenNotesCount
    );
  }, [bookOpenNotesCount, initialNotes, chapterOpenNotesCount]);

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

  // Persist / hydrate chapter offline via IndexedDB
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

  // Hydrate offline images cleanly
  useEffect(() => {
    const dispose = hydrateOfflineImages(proseRef.current, book.id);
    return () => {
      dispose();
    };
  }, [activeHtml, book.id]);

  // Ensure Lightbox blob URL is cleaned up on unmount
  useEffect(() => {
    lightboxRef.current = lightbox;
  }, [lightbox]);

  useEffect(() => {
    return () => {
      lightboxRef.current?.revoke?.();
    };
  }, []);

  // Scroll reading progress
  useEffect(() => {
    let rafId: number | null = null;

    function measure() {
      rafId = null;
      const doc = document.documentElement;
      const scrollTop = window.scrollY || doc.scrollTop;
      const maxScroll = Math.max(1, doc.scrollHeight - window.innerHeight);
      const pct = Math.max(
        0,
        Math.min(100, Math.round((scrollTop / maxScroll) * 100))
      );
      setScrollPct(pct);
    }

    function onScroll() {
      if (rafId === null) {
        rafId = window.requestAnimationFrame(measure);
      }
    }

    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, []);

  // Listen to prose text selection for the Top-Docked Bar (desktop + manual drag selection)
  useEffect(() => {
    if (typeof document === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | null = null;

    function inspectSelection() {
      if (composerOpen || annotateMode) return;
      const sel = window.getSelection();
      const root = proseRef.current;
      if (!sel || sel.isCollapsed || sel.rangeCount === 0 || !root) {
        setSelectionDraft(null);
        return;
      }

      const range = sel.getRangeAt(0);
      const common = range.commonAncestorContainer;
      const node =
        common.nodeType === Node.TEXT_NODE ? common.parentNode : common;
      if (!node || !root.contains(node)) {
        setSelectionDraft(null);
        return;
      }

      const text = sel.toString().replace(/\s+/g, " ").trim();
      if (text.length < 2 || text.length > 600) {
        setSelectionDraft(null);
        return;
      }

      const enclosing =
        node instanceof Element
          ? node.closest("p, li, blockquote, h1, h2, h3, h4")
          : null;
      const rawContext = (enclosing?.textContent ?? text)
        .replace(/\s+/g, " ")
        .trim();

      setSelectionDraft({
        selectedText: text,
        contextSnippet: rawContext.slice(0, 320),
      });
    }

    function scheduleCheck() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(inspectSelection, 120);
    }

    document.addEventListener("selectionchange", scheduleCheck);
    const root = proseRef.current;
    root?.addEventListener("mouseup", scheduleCheck);
    root?.addEventListener("touchend", scheduleCheck);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("selectionchange", scheduleCheck);
      root?.removeEventListener("mouseup", scheduleCheck);
      root?.removeEventListener("touchend", scheduleCheck);
    };
  }, [activeHtml, composerOpen, annotateMode]);

  const clearTapHighlightState = useCallback(() => {
    clearCustomHighlight();
    setTapHighlight(null);
    setTapHistory([]);
    setFallbackRects([]);
  }, []);

  // Paint Two-Tap word highlight via CSS Custom Highlight API (with DOMRect fallback)
  useEffect(() => {
    clearCustomHighlight();
    let cancelled = false;
    let rafId: number | null = null;

    if (
      !annotateMode ||
      !tapHighlight ||
      !tapHighlight.blockEl.isConnected
    ) {
      rafId = window.requestAnimationFrame(() => {
        if (!cancelled) {
          setFallbackRects((prev) => (prev.length === 0 ? prev : []));
        }
      });
      return () => {
        cancelled = true;
        if (rafId !== null) window.cancelAnimationFrame(rafId);
      };
    }

    const computeRangeForHighlight = () => {
      const { map, tokens, startIdx, endIdx, blockEl } = tapHighlight;
      if (!blockEl.isConnected || tokens.length === 0) return null;
      const lo = Math.max(
        0,
        Math.min(tokens.length - 1, Math.min(startIdx, endIdx))
      );
      const hi = Math.max(
        0,
        Math.min(tokens.length - 1, Math.max(startIdx, endIdx))
      );
      const startTok = tokens[lo];
      const endTok = tokens[hi];
      if (!startTok || !endTok) return null;
      return createRangeFromOffsets(map, startTok.start, endTok.end);
    };

    const paint = () => {
      if (cancelled) return;
      const range = computeRangeForHighlight();
      if (!range) {
        clearCustomHighlight();
        setFallbackRects((prev) => (prev.length === 0 ? prev : []));
        return;
      }
      if (applyCustomHighlight(range)) {
        setFallbackRects((prev) => (prev.length === 0 ? prev : []));
        return;
      }
      if (proseWrapRef.current) {
        setFallbackRects(
          computeFallbackOverlayRects(range, proseWrapRef.current)
        );
      }
    };

    const initialRange = computeRangeForHighlight();
    const paintedSync = initialRange ? applyCustomHighlight(initialRange) : false;

    if (paintedSync) {
      rafId = window.requestAnimationFrame(() => {
        if (!cancelled) {
          setFallbackRects((prev) => (prev.length === 0 ? prev : []));
        }
      });
    } else {
      rafId = window.requestAnimationFrame(paint);
    }

    const onResize = () => {
      if (!cancelled) paint();
    };
    window.addEventListener("resize", onResize);

    return () => {
      cancelled = true;
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", onResize);
      clearCustomHighlight();
    };
  }, [annotateMode, tapHighlight, fontSize, lineHeight, activeHtml]);

  function closeLightbox() {
    setLightbox((prev) => {
      prev?.revoke?.();
      return null;
    });
  }

  // Close overlays on Escape, then clear active highlight / exit highlight mode
  useEffect(() => {
    if (
      !lightbox &&
      !tocOpen &&
      !glossaryOpen &&
      !notesOpen &&
      !aaOpen &&
      !composerOpen &&
      !tapHighlight &&
      !annotateMode
    ) {
      return;
    }
    function onKey(e: KeyboardEvent) {
      if (e.key !== "Escape") return;
      if (
        lightbox ||
        tocOpen ||
        glossaryOpen ||
        notesOpen ||
        aaOpen ||
        composerOpen
      ) {
        closeLightbox();
        setTocOpen(false);
        setGlossaryOpen(false);
        setNotesOpen(false);
        setAaOpen(false);
        if (composerOpen) {
          setComposerOpen(false);
          if (annotateMode) setSelectionDraft(null);
        }
        return;
      }
      if (tapHighlight) {
        clearTapHighlightState();
        return;
      }
      if (annotateMode) {
        setAnnotateMode(false);
        clearTapHighlightState();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [
    lightbox,
    tocOpen,
    glossaryOpen,
    notesOpen,
    aaOpen,
    composerOpen,
    tapHighlight,
    annotateMode,
    clearTapHighlightState,
  ]);

  async function handleSwitchView(next: "my" | "en") {
    setOriginalError(null);
    clearTapHighlightState();
    setSelectionDraft(null);
    window.getSelection()?.removeAllRanges();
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

  async function openImageInLightbox(img: HTMLImageElement) {
    const assetPath =
      img.getAttribute("data-asset-src") || img.getAttribute("src") || "";
    if (!assetPath) return;
    const alt = img.getAttribute("alt") || "Diagram preview";
    const resolved = await resolveOfflineImageUrl(book.id, assetPath);

    setLightbox((prev) => {
      prev?.revoke?.();
      return {
        src: resolved.src,
        assetPath,
        alt,
        revoke: resolved.revoke,
        error: false,
        retryCount: 0,
      };
    });
  }

  function retryLightboxImage() {
    setLightbox((prev) => {
      if (!prev) return null;
      prev.revoke?.();
      const nextRetry = prev.retryCount + 1;
      const sep = prev.assetPath.includes("?") ? "&" : "?";
      return {
        ...prev,
        src: `${prev.assetPath}${sep}v=${Date.now()}`,
        revoke: undefined,
        error: false,
        retryCount: nextRetry,
      };
    });
  }

  function handleProsePointerDown() {
    if (annotateMode) {
      wasSelectingRef.current = false;
      return;
    }
    const sel = window.getSelection();
    wasSelectingRef.current = Boolean(sel && sel.toString().trim().length > 0);
  }

  function openComposerWithDraft(draft: {
    selectedText: string;
    contextSnippet: string;
  }) {
    setNoteError(null);
    setSelectionDraft(draft);
    setComposerSession((n) => n + 1);
    setComposerOpen(true);
  }

  function buildTapHighlightState(
    blockEl: HTMLElement,
    map: BlockTextMap,
    tokens: WordToken[],
    startIdx: number,
    endIdx: number
  ): ActiveTapHighlight | null {
    const { selectedText, startOffset, endOffset } = extractTokenRangeText(
      map.fullText,
      tokens,
      { startIdx, endIdx },
      600
    );
    if (!selectedText) return null;
    const contextSnippet = extractContextWindow(
      map.fullText,
      startOffset,
      endOffset,
      320
    );
    return {
      blockEl,
      map,
      tokens,
      startIdx: Math.min(startIdx, endIdx),
      endIdx: Math.max(startIdx, endIdx),
      selectedText,
      contextSnippet,
    };
  }

  function handleNudgeHighlight(edge: "start" | "end") {
    if (!tapHighlight) return;
    const delta: -1 | 1 = edge === "start" ? -1 : 1;
    const nextRange = nudgeTokenRange(
      tapHighlight.tokens.length,
      { startIdx: tapHighlight.startIdx, endIdx: tapHighlight.endIdx },
      edge,
      delta
    );
    if (
      nextRange.startIdx === tapHighlight.startIdx &&
      nextRange.endIdx === tapHighlight.endIdx
    ) {
      return;
    }
    const nextState = buildTapHighlightState(
      tapHighlight.blockEl,
      tapHighlight.map,
      tapHighlight.tokens,
      nextRange.startIdx,
      nextRange.endIdx
    );
    if (!nextState) return;
    setTapHistory((prev) => [...prev.slice(-19), tapHighlight]);
    setTapHighlight(nextState);
  }

  function handleUndoHighlight() {
    if (tapHistory.length === 0) return;
    const previous = tapHistory[tapHistory.length - 1];
    if (!previous) return;
    setTapHistory((prev) => prev.slice(0, -1));
    setTapHighlight(previous.blockEl.isConnected ? previous : null);
  }

  function handleProseClick(e: React.MouseEvent<HTMLElement>) {
    const target = e.target as HTMLElement | null;
    if (!target) return;

    if (target.tagName === "IMG") {
      void openImageInLightbox(target as HTMLImageElement);
      return;
    }

    if (annotateMode) {
      if (target.closest("button, pre, summary, details, input, textarea")) {
        return;
      }
      if (target.closest("a")) {
        e.preventDefault();
      }
      if (!proseRef.current) return;

      const block = findHighlightableBlock(target, proseRef.current);
      if (!block) return;

      const sameBlock = Boolean(tapHighlight && tapHighlight.blockEl === block);
      const map =
        sameBlock && tapHighlight
          ? tapHighlight.map
          : collectBlockTextNodes(block);
      const tokens =
        sameBlock && tapHighlight
          ? tapHighlight.tokens
          : segmentBlockTokens(map.fullText, viewMode);
      if (tokens.length === 0) return;

      const tappedIdx = resolveTapTokenIndex(
        block,
        map,
        tokens,
        e.clientX,
        e.clientY
      );
      if (tappedIdx < 0) return;

      const currentRange = tapHighlight
        ? { startIdx: tapHighlight.startIdx, endIdx: tapHighlight.endIdx }
        : null;
      const nextRange = computeNextTapRange(currentRange, tappedIdx, sameBlock);

      if (!nextRange) {
        clearTapHighlightState();
        return;
      }

      const nextState = buildTapHighlightState(
        block,
        map,
        tokens,
        nextRange.startIdx,
        nextRange.endIdx
      );
      if (!nextState) {
        clearTapHighlightState();
        return;
      }

      if (tapHighlight) {
        setTapHistory((prev) => [...prev.slice(-19), tapHighlight]);
      }
      setTapHighlight(nextState);
      return;
    }

    if (
      target.closest("a, button, pre, code, summary, details, input, textarea")
    ) {
      return;
    }

    const selection = window.getSelection();
    if (
      wasSelectingRef.current ||
      (selection && selection.toString().trim().length > 0)
    ) {
      wasSelectingRef.current = false;
      return;
    }

    setChromeVisible((v) => !v);
  }

  async function handleSaveNote(payload: {
    selectedText: string;
    contextSnippet: string;
    noteType: ReaderNoteKind;
    comment: string;
  }) {
    setNoteSaving(true);
    setNoteError(null);
    try {
      const res = await fetch(`/api/books/${book.id}/notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapterIndex: chapter.chapterIndex,
          selectedText: payload.selectedText,
          contextSnippet: payload.contextSnippet,
          noteType: payload.noteType,
          comment: payload.comment,
        }),
      });
      const data = (await res.json()) as {
        note?: ReaderNoteClientItem;
        copyPrompt?: string;
        detail?: string;
      };
      if (!res.ok || !data.note) {
        setNoteError(
          data.detail ??
            (lang === "my"
              ? "မှတ်ချက်သိမ်းဆည်းမှု မအောင်မြင်ပါ။"
              : "Failed to save note.")
        );
        return;
      }
      setNotes((prev) => [data.note!, ...prev]);
      setNoteCreatedPrompt(data.copyPrompt ?? null);
      setComposerOpen(false);
      setAnnotateMode(false);
      clearTapHighlightState();
      setSelectionDraft(null);
      window.getSelection()?.removeAllRanges();
      setNotesOpen(true);
    } catch {
      setNoteError(
        lang === "my"
          ? "ကွန်ရက်ချိတ်ဆက်မှု စစ်ဆေးပါ။"
          : "Network error saving note."
      );
    } finally {
      setNoteSaving(false);
    }
  }

  async function handleToggleNoteStatus(note: ReaderNoteClientItem) {
    const nextStatus: ReaderNoteState =
      note.status === "open" ? "applied" : "open";
    setNoteMutatingId(note.id);
    try {
      const res = await fetch(`/api/books/${book.id}/notes/${note.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json()) as { note?: ReaderNoteClientItem };
      if (res.ok && data.note) {
        setNotes((prev) =>
          prev.map((n) => (n.id === note.id ? data.note! : n))
        );
      }
    } finally {
      setNoteMutatingId(null);
    }
  }

  async function handleDeleteNote(noteId: string) {
    setNoteMutatingId(noteId);
    try {
      const res = await fetch(`/api/books/${book.id}/notes/${noteId}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setNotes((prev) => prev.filter((n) => n.id !== noteId));
      }
    } finally {
      setNoteMutatingId(null);
    }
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
    <div className="min-h-dvh bg-[var(--bg-window)] text-[var(--ink)]">
      {/* Top Scroll Progress Hairline */}
      <div
        aria-hidden="true"
        className="fixed inset-x-0 top-0 z-50 h-[2px] bg-transparent"
      >
        <div
          className="h-full bg-[var(--accent)] transition-all duration-150"
          style={{ width: `${scrollPct}%` }}
        />
      </div>

      {/* Collapsible Top Reading Chrome */}
      <header
        className={`fixed inset-x-0 top-0 z-40 border-b border-[var(--border)] bg-[var(--bg-window)] transition-transform duration-200 ${
          chromeVisible || annotateMode ? "translate-y-0" : "-translate-y-full"
        }`}
      >
        <div className="mx-auto flex h-13 max-w-3xl items-center justify-between gap-2 px-3 sm:px-6">
          <Link
            href={`/book/${book.id}`}
            className="btn-ghost inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs sm:text-sm font-medium text-[var(--ink)]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span className="hidden sm:inline">{t.backToBook}</span>
          </Link>

          {/* Language Switcher MY / EN */}
          <div className="inline-flex items-center rounded-md border border-[var(--border)] bg-[var(--bg-view)] p-0.5 text-xs font-medium">
            <button
              type="button"
              disabled={!htmlMy}
              onClick={() => handleSwitchView("my")}
              className={`rounded px-2.5 py-1 transition-colors duration-150 ${
                viewMode === "my"
                  ? "bg-[var(--bg-card)] text-[var(--ink)] font-semibold"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)] disabled:opacity-40"
              }`}
            >
              မြန်မာ
            </button>
            <button
              type="button"
              onClick={() => handleSwitchView("en")}
              className={`rounded px-2.5 py-1 transition-colors duration-150 ${
                viewMode === "en"
                  ? "bg-[var(--bg-card)] text-[var(--ink)] font-semibold"
                  : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
              }`}
            >
              EN
            </button>
          </div>

          <div className="flex items-center gap-1">
            {/* Mobile-Friendly Two-Tap Word Highlight Toggle */}
            <button
              type="button"
              aria-pressed={annotateMode}
              aria-label={t.noteModeLabel}
              title={t.noteModeLabel}
              onClick={() => {
                const next = !annotateMode;
                setAnnotateMode(next);
                clearTapHighlightState();
                setSelectionDraft(null);
                window.getSelection()?.removeAllRanges();
              }}
              className={`inline-flex h-8 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors duration-150 ${
                annotateMode
                  ? "bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                  : "text-[var(--ink-muted)] hover:bg-[var(--bg-view)] hover:text-[var(--ink)]"
              }`}
            >
              <Highlighter className="h-4 w-4" />
              <span className="hidden md:inline">{t.noteModeLabel}</span>
            </button>

            <button
              type="button"
              onClick={() => setTocOpen(true)}
              aria-label="Table of contents"
              className="btn-ghost flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)]"
            >
              <List className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setGlossaryOpen(true)}
              aria-label="Book glossary"
              className="btn-ghost flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)]"
            >
              <Languages className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setNotesOpen(true)}
              aria-label="Reader feedback notes"
              className="btn-ghost relative flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)]"
            >
              <MessageSquareText className="h-4 w-4" />
              {totalBookOpenNotesCount > 0 ? (
                <span className="absolute right-0.5 top-0.5 inline-flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[9px] font-bold text-[var(--accent-contrast)]">
                  {totalBookOpenNotesCount}
                </span>
              ) : null}
            </button>

            <button
              type="button"
              onClick={() => setAaOpen(true)}
              aria-label="Typography and theme"
              className="inline-flex h-8 items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--bg-card)] px-2.5 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--bg-view)] transition-colors duration-150"
            >
              <Type className="h-3.5 w-3.5" />
              <span>Aa</span>
            </button>
          </div>
        </div>

        {/* Slim Two-Tap Highlight Mode Banner */}
        {annotateMode ? (
          <div className="border-t border-[var(--border)] bg-[var(--accent-soft)] px-4 py-2 text-xs text-[var(--accent-ink)]">
            <div className="mx-auto flex max-w-3xl items-center justify-between gap-3">
              <span className="font-medium">
                {tapHighlight ? t.noteModeExtendHint : t.noteModeHint}
              </span>
              <button
                type="button"
                onClick={() => {
                  setAnnotateMode(false);
                  clearTapHighlightState();
                }}
                className="shrink-0 rounded-md bg-[var(--bg-card)] px-2.5 py-1 text-xs font-semibold text-[var(--ink)] border border-[var(--border)]"
              >
                {t.noteModeDone}
              </button>
            </div>
          </div>
        ) : null}
      </header>

      {/* Top-Docked Contextual Selection Bar (desktop / manual drag selection) */}
      {!annotateMode && selectionDraft && !composerOpen ? (
        <div
          role="region"
          aria-label="Text selection actions"
          className="fixed inset-x-0 top-0 z-50 border-b border-[var(--border)] bg-[var(--bg-card)] pt-[env(safe-area-inset-top)] shadow-sm"
        >
          <div className="mx-auto flex h-13 max-w-3xl items-center justify-between gap-3 px-3 sm:px-6">
            <p className="min-w-0 flex-1 truncate text-xs sm:text-sm text-[var(--ink-secondary)]">
              “{selectionDraft.selectedText}”
            </p>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setComposerSession((n) => n + 1);
                  setNoteError(null);
                  setComposerOpen(true);
                }}
                className="btn-contrast inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold"
              >
                <MessageSquarePlus className="h-3.5 w-3.5" />
                <span>{t.addNoteAction}</span>
              </button>
              <button
                type="button"
                aria-label="Clear selection"
                onPointerDown={(e) => e.preventDefault()}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  setSelectionDraft(null);
                  window.getSelection()?.removeAllRanges();
                }}
                className="btn-ghost flex h-8 w-8 items-center justify-center rounded-full text-[var(--ink-muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Main Editorial Reading Column */}
      <main
        onPointerDown={handleProsePointerDown}
        onClick={handleProseClick}
        onContextMenu={(e) => {
          if (annotateMode) e.preventDefault();
        }}
        className={`mx-auto max-w-[66ch] px-5 sm:px-8 ${
          annotateMode ? "pt-28 sm:pt-32" : "pt-20 sm:pt-24"
        } ${annotateMode && tapHighlight ? "pb-36" : "pb-28"}`}
      >
        {/* Clean Editorial Chapter Masthead */}
        <div className="mb-7 space-y-2 border-b border-[var(--border)] pb-5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-muted)]">
            <span>
              {book.titleMy || book.title} · Ch. {chapter.chapterIndex}/
              {book.totalChapters}
            </span>
            {chapterOpenNotesCount > 0 ? (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setNotesOpen(true);
                }}
                className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-ink)] hover:underline"
              >
                <MessageSquareText className="h-3.5 w-3.5" />
                <span>
                  {lang === "my"
                    ? `မှတ်ချက် ${chapterOpenNotesCount}`
                    : `${chapterOpenNotesCount} notes`}
                </span>
              </button>
            ) : null}
          </div>

          <h1 className="text-2xl sm:text-3xl font-bold leading-snug text-[var(--ink)]">
            {displayChapterTitle}
          </h1>

          {viewMode === "my" && chapter.titleMy && chapter.titleEn ? (
            <p className="text-sm text-[var(--ink-muted)]">{chapter.titleEn}</p>
          ) : null}
        </div>

        {/* Calm Banner when chapter isn't translated yet */}
        {!htmlMy && chapterPrompt ? (
          <div className="mb-7 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4 sm:p-5 space-y-3">
            <div className="space-y-1">
              <p className="text-sm font-semibold text-[var(--ink)]">
                {t.untranslatedBannerTitle}
              </p>
              <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                {t.untranslatedBannerBody}
              </p>
            </div>
            <GeminiPromptAction
              prompt={chapterPrompt}
              label={t.startTranslationPrompt}
              variant="primary"
            />
          </div>
        ) : null}

        {/* Collapsed-by-Default Chapter Recap Disclosure Bar */}
        {hasRecap ? (
          <div className="mb-7 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setRecapOpen((o) => !o);
              }}
              className="flex w-full items-center justify-between gap-2 px-4 py-2.5 text-left text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--bg-view)] transition-colors duration-150"
            >
              <span className="flex items-center gap-2">
                <BookMarked className="h-3.5 w-3.5 text-[var(--accent)]" />
                <span>{t.recapHeading}</span>
              </span>
              {recapOpen ? (
                <ChevronUp className="h-4 w-4 text-[var(--ink-muted)]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[var(--ink-muted)]" />
              )}
            </button>
            {recapOpen ? (
              <div className="border-t border-[var(--border)] px-4 py-3.5 space-y-3 text-sm leading-relaxed text-[var(--ink)]">
                {chapter.recapMy ? <p>{chapter.recapMy}</p> : null}
                {chapter.takeaways.length > 0 ? (
                  <ul className="space-y-1.5 border-t border-[var(--border)] pt-3 list-disc pl-5 text-[var(--ink-secondary)]">
                    {chapter.takeaways.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}

        {/* Rendered Prose (Memoized so scroll ticks do not wipe selection or offline blob images) */}
        {viewMode === "en" && loadingOriginal ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-[var(--ink-muted)]">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>
              {lang === "my"
                ? "မူရင်းစာသား ဖွင့်နေပါသည်..."
                : "Loading original chapter..."}
            </span>
          </div>
        ) : viewMode === "en" && originalError ? (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--status-warn-bg)] p-4 text-sm text-[var(--status-warn-ink)] flex items-center gap-2">
            <WifiOff className="h-4 w-4 shrink-0" />
            <span>{originalError}</span>
          </div>
        ) : activeHtml ? (
          <div ref={proseWrapRef} className="relative">
            {fallbackRects.length > 0 ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 overflow-hidden"
              >
                {fallbackRects.map((rect, idx) => (
                  <span
                    key={idx}
                    className="absolute rounded-[2px] bg-[var(--highlight-bg)]"
                    style={{
                      top: `${rect.top}px`,
                      left: `${rect.left}px`,
                      width: `${rect.width}px`,
                      height: `${rect.height}px`,
                    }}
                  />
                ))}
              </div>
            ) : null}
            <MemoizedProse
              proseRef={proseRef}
              html={activeHtml}
              fontSize={fontSize}
              lineHeight={lineHeight}
              annotateMode={annotateMode}
            />
          </div>
        ) : (
          <div className="rounded-lg border border-dashed border-[var(--border-strong)] p-8 text-center text-sm text-[var(--ink-muted)]">
            {lang === "my"
              ? "ဤအခန်း၏ စာသားကို မရရှိနိုင်သေးပါ။"
              : "Chapter text is unavailable because the raw source was freed before translation."}
          </div>
        )}

        {/* End-of-Chapter Footer */}
        <footer className="mt-14 border-t border-[var(--border)] pt-7 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <button
              type="button"
              disabled={markingRead}
              onClick={handleMarkRead}
              className="btn-contrast inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-60"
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
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-view)] transition-colors duration-150"
                >
                  <ArrowLeft className="h-4 w-4" />
                  <span>{t.prevChapter}</span>
                </Link>
              ) : null}
              {nextChapter ? (
                <Link
                  href={`/read/${book.id}/${nextChapter.chapterIndex}`}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3.5 py-2 text-xs sm:text-sm font-medium text-[var(--ink)] hover:bg-[var(--bg-view)] transition-colors duration-150"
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
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="text-xs text-[var(--ink-secondary)]">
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

      {/* Collapsible Bottom Reading Bar OR Two-Tap Highlight Action Bar */}
      {annotateMode && tapHighlight && !composerOpen ? (
        <HighlightActionBar
          selectedText={tapHighlight.selectedText}
          lang={lang}
          addNoteLabel={t.addNoteAction}
          canExpandStart={tapHighlight.startIdx > 0}
          canExpandEnd={tapHighlight.endIdx < tapHighlight.tokens.length - 1}
          canUndo={tapHistory.length > 0}
          onExpandStart={() => handleNudgeHighlight("start")}
          onExpandEnd={() => handleNudgeHighlight("end")}
          onUndo={handleUndoHighlight}
          onClear={clearTapHighlightState}
          onAddNote={() =>
            openComposerWithDraft({
              selectedText: tapHighlight.selectedText,
              contextSnippet: tapHighlight.contextSnippet,
            })
          }
        />
      ) : (
        <div
          className={`fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--bg-window)] transition-transform duration-200 pb-[env(safe-area-inset-bottom)] ${
            chromeVisible ? "translate-y-0" : "translate-y-full"
          }`}
        >
          <div className="mx-auto flex h-10 max-w-3xl items-center justify-between px-4 text-xs text-[var(--ink-muted)] sm:px-6">
            <span>
              Ch. {chapter.chapterIndex} / {book.totalChapters}
            </span>
            {offlineSaved ? (
              <span className="inline-flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
                <Check className="h-3 w-3 text-[var(--status-ok-ink)]" />
                <span>{t.offlineSaved}</span>
              </span>
            ) : (
              <span className="hidden sm:inline text-[11px]">
                {lang === "my"
                  ? "စာမျက်နှာကို နှိပ်ပြီး ဘားဖျောက်နိုင်ပါတယ်"
                  : "Tap page to toggle controls"}
              </span>
            )}
            <span className="tabular-nums">{scrollPct}%</span>
          </div>
        </div>
      )}

      {/* Note Composer Sheet */}
      {composerOpen && selectionDraft ? (
        <NoteComposerSheet
          key={composerSession}
          open={composerOpen}
          initialSelectedText={selectionDraft.selectedText}
          contextSnippet={selectionDraft.contextSnippet}
          lang={lang}
          t={t}
          saving={noteSaving}
          error={noteError}
          onClose={() => {
            setComposerOpen(false);
            if (annotateMode) {
              setSelectionDraft(null);
            }
          }}
          onSave={handleSaveNote}
        />
      ) : null}

      {/* Typography & Paper Theme Sheet */}
      <ReaderSheet
        open={aaOpen}
        onClose={() => setAaOpen(false)}
        title={lang === "my" ? "စာသားနှင့် အရောင်" : "Typography & Theme"}
      >
        <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
          <div className="space-y-2.5 px-4 py-3.5">
            <p className="text-xs font-semibold text-[var(--ink-muted)]">
              {t.themeLabel}
            </p>
            <ThemeSwatches theme={theme} onSelect={setThemePref} compact />
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <span className="text-sm font-medium text-[var(--ink)]">
              {lang === "my" ? "စာလုံးအရွယ်" : "Font Size"}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFontSizePref(fontSize - 1)}
                className="rounded-md border border-[var(--border)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--bg-view)]"
              >
                A-
              </button>
              <span className="w-11 text-center text-xs font-semibold tabular-nums">
                {fontSize}px
              </span>
              <button
                type="button"
                onClick={() => setFontSizePref(fontSize + 1)}
                className="rounded-md border border-[var(--border)] px-3 py-1 text-xs font-semibold text-[var(--ink)] hover:bg-[var(--bg-view)]"
              >
                A+
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 px-4 py-3.5">
            <span className="text-sm font-medium text-[var(--ink)]">
              {lang === "my" ? "စာကြောင်းအကွာ" : "Line Height"}
            </span>
            <div className="flex items-center gap-1.5">
              {[1.8, 2.0, 2.2].map((lh) => {
                const active = Math.abs(lineHeight - lh) < 0.05;
                return (
                  <button
                    key={lh}
                    type="button"
                    onClick={() => setLineHeightPref(lh)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors duration-150 ${
                      active
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-ink)]"
                        : "border-[var(--border)] text-[var(--ink)] hover:bg-[var(--bg-view)]"
                    }`}
                  >
                    {lh.toFixed(1)}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </ReaderSheet>

      {/* TOC Sheet */}
      <ReaderSheet
        open={tocOpen}
        onClose={() => setTocOpen(false)}
        title={t.chaptersTab}
      >
        <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
          {chapters.map((c) => {
            const isCurrent = c.chapterIndex === chapter.chapterIndex;
            return (
              <Link
                key={c.id}
                href={`/read/${book.id}/${c.chapterIndex}`}
                onClick={() => setTocOpen(false)}
                className={`flex items-start gap-3 px-3.5 py-3 text-xs sm:text-sm transition-colors duration-150 ${
                  isCurrent
                    ? "bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold"
                    : "hover:bg-[var(--bg-view)] text-[var(--ink)]"
                }`}
              >
                <span className="w-6 shrink-0 pt-0.5 text-xs tabular-nums opacity-70">
                  {c.chapterIndex}.
                </span>
                <span className="flex-1 leading-snug">
                  {c.titleMy || c.titleEn || `Chapter ${c.chapterIndex}`}
                </span>
              </Link>
            );
          })}
        </div>
      </ReaderSheet>

      {/* Glossary Sheet */}
      <ReaderSheet
        open={glossaryOpen}
        onClose={() => setGlossaryOpen(false)}
        title={t.glossaryTab}
      >
        {glossary.length === 0 ? (
          <p className="py-8 text-center text-xs text-[var(--ink-muted)]">
            {lang === "my"
              ? "ဝေါဟာရစာရင်း မရှိသေးပါ။"
              : "No glossary terms yet."}
          </p>
        ) : (
          <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
            {glossary.map((g) => (
              <div key={g.id} className="space-y-1 px-4 py-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[var(--ink)]">
                    {g.enTerm}
                  </p>
                  <span className="rounded border border-[var(--border)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--ink-muted)]">
                    {g.kind}
                  </span>
                </div>
                <p className="text-sm font-semibold text-[var(--accent-ink)]">
                  {g.myTerm}
                </p>
                {g.notes ? (
                  <p className="text-[11px] text-[var(--ink-muted)]">
                    {g.notes}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}
      </ReaderSheet>

      {/* Notes Sheet */}
      <ReaderSheet
        open={notesOpen}
        onClose={() => setNotesOpen(false)}
        title={lang === "my" ? "စာဖတ်သူ မှတ်ချက်များ" : "Reader Notes"}
        subtitle={
          lang === "my"
            ? `အခန်း ${chapter.chapterIndex} (${notes.length}) · တစ်အုပ်လုံး မပြီးသေး: ${totalBookOpenNotesCount}`
            : `${notes.length} in Ch. ${chapter.chapterIndex} · ${totalBookOpenNotesCount} open in book`
        }
      >
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => {
              setNotesOpen(false);
              clearTapHighlightState();
              setSelectionDraft(null);
              window.getSelection()?.removeAllRanges();
              setAnnotateMode(true);
            }}
            className="btn-contrast flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold"
          >
            <Highlighter className="h-4 w-4" />
            <span>
              {lang === "my"
                ? "စကားလုံး Highlight တားပြီး မှတ်ချက်ထည့်မယ်"
                : "Highlight Words to Add Note"}
            </span>
          </button>

          {noteCreatedPrompt ? (
            <div className="rounded-lg border border-[var(--border)] bg-[var(--accent-soft)] p-3.5 space-y-2">
              <p className="text-xs font-medium text-[var(--accent-ink)]">
                {lang === "my"
                  ? "မှတ်ချက် သိမ်းပြီးပါပြီ — Gemini ကို ချက်ချင်း ပြင်ခိုင်းဖို့ Prompt ကူးယူနိုင်ပါတယ်။"
                  : "Saved — copy this prompt to update Gemini right away"}
              </p>
              <GeminiPromptAction prompt={noteCreatedPrompt} compact />
            </div>
          ) : null}

          {notes.length === 0 ? (
            <p className="py-6 text-center text-xs leading-relaxed text-[var(--ink-muted)]">
              {lang === "my"
                ? "ဒီအခန်းအတွက် မှတ်ချက် မရှိသေးပါ။ အပေါ်က ခလုတ်ကို နှိပ်ပြီး ပြင်ချင်တဲ့ စကားလုံးကို တို့ထိ Highlight တားနိုင်ပါတယ်။"
                : "No notes in this chapter yet. Tap the button above, then tap any word or phrase to highlight and leave feedback."}
            </p>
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
                  busy={noteMutatingId === n.id}
                  onToggleStatus={() => handleToggleNoteStatus(n)}
                  onDelete={() => handleDeleteNote(n.id)}
                />
              ))}
            </div>
          )}
        </div>
      </ReaderSheet>

      {/* Diagram Lightbox Modal */}
      <ReaderLightbox
        lightbox={lightbox}
        lang={lang}
        onClose={closeLightbox}
        onRetry={retryLightboxImage}
        onError={() =>
          setLightbox((prev) => (prev ? { ...prev, error: true } : null))
        }
      />
    </div>
  );
}
