export interface WordToken {
  index: number;
  start: number;
  end: number;
  text: string;
  isWordLike: boolean;
}

export interface TapRange {
  startIdx: number;
  endIdx: number;
}

export interface BlockTextNodeEntry {
  node: Text;
  start: number;
  end: number;
}

export interface BlockTextMap {
  fullText: string;
  nodes: BlockTextNodeEntry[];
}

export interface HighlightOverlayRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export const HIGHLIGHT_REGISTRY_KEY = "sar-oak-highlight";

const BLOCK_SELECTOR = "p, li, blockquote, h1, h2, h3, h4, td, th";

const NESTED_BLOCK_TAGS = new Set([
  "P",
  "LI",
  "UL",
  "OL",
  "BLOCKQUOTE",
  "PRE",
  "TABLE",
  "THEAD",
  "TBODY",
  "TR",
  "TH",
  "TD",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "DIV",
  "FIGURE",
  "SECTION",
  "ARTICLE",
]);

interface SegmentLike {
  segment: string;
  index: number;
  isWordLike?: boolean;
}

interface SegmenterConstructorLike {
  new (
    locale?: string,
    options?: { granularity?: "grapheme" | "word" | "sentence" }
  ): {
    segment: (input: string) => Iterable<SegmentLike>;
  };
}

interface CaretPositionLike {
  offsetNode: Node;
  offset: number;
}

interface DocumentWithCaretApis {
  caretPositionFromPoint?: (x: number, y: number) => CaretPositionLike | null;
  caretRangeFromPoint?: (x: number, y: number) => Range | null;
}

interface HighlightRegistryLike {
  set: (key: string, value: unknown) => void;
  delete: (key: string) => void;
}

interface HighlightConstructorLike {
  new (...ranges: AbstractRange[]): unknown;
}

/**
 * Segments a paragraph or block into selectable word tokens using Intl.Segmenter
 * (native Burmese + English ICU word boundaries) with Unicode regex fallback.
 */
export function segmentBlockTokens(
  text: string,
  locale: "my" | "en"
): WordToken[] {
  if (!text) return [];

  const rawSegments: Array<{
    start: number;
    end: number;
    text: string;
    isWordLike: boolean;
  }> = [];

  const SegmenterCtor = (
    Intl as unknown as { Segmenter?: SegmenterConstructorLike }
  ).Segmenter;

  if (typeof Intl !== "undefined" && typeof SegmenterCtor === "function") {
    const segmenter = new SegmenterCtor(locale, { granularity: "word" });
    for (const seg of segmenter.segment(text)) {
      rawSegments.push({
        start: seg.index,
        end: seg.index + seg.segment.length,
        text: seg.segment,
        isWordLike: Boolean(seg.isWordLike),
      });
    }
  } else {
    const wordRegex = /[\p{L}\p{N}\p{M}]+/gu;
    for (const match of text.matchAll(wordRegex)) {
      if (typeof match.index !== "number") continue;
      rawSegments.push({
        start: match.index,
        end: match.index + match[0].length,
        text: match[0],
        isWordLike: true,
      });
    }
  }

  const wordLikeOnly = rawSegments.filter((s) => s.isWordLike);
  if (wordLikeOnly.length > 0) {
    return wordLikeOnly.map((s, idx) => ({
      index: idx,
      start: s.start,
      end: s.end,
      text: s.text,
      isWordLike: true,
    }));
  }

  // Fallback for blocks containing only symbols/punctuation
  const nonSpaceTokens: WordToken[] = [];
  for (const match of text.matchAll(/\S+/gu)) {
    if (typeof match.index !== "number") continue;
    nonSpaceTokens.push({
      index: nonSpaceTokens.length,
      start: match.index,
      end: match.index + match[0].length,
      text: match[0],
      isWordLike: false,
    });
  }
  return nonSpaceTokens;
}

/**
 * Maps a character offset inside a block string to the matching or nearest token index.
 */
export function findNearestTokenAtOffset(
  tokens: WordToken[],
  offset: number
): number {
  if (tokens.length === 0) return -1;

  for (const tok of tokens) {
    if (offset >= tok.start && offset < tok.end) {
      return tok.index;
    }
  }

  let bestIdx = -1;
  let bestDist = Number.POSITIVE_INFINITY;

  for (const tok of tokens) {
    const dist =
      offset < tok.start
        ? tok.start - offset
        : offset > tok.end
          ? offset - tok.end
          : 0;
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = tok.index;
    }
  }

  return bestIdx;
}

/**
 * State machine for Two-Tap Highlighting:
 * - First tap (or tap in another block) -> highlights that single word
 * - Second tap on another word -> expands highlight from start to end
 * - Re-tapping same single word -> clears highlight
 * - Tapping outside an existing phrase -> extends start/end edge
 * - Tapping inside a multi-word phrase -> resets to that tapped word
 */
export function computeNextTapRange(
  current: TapRange | null,
  tappedIdx: number,
  sameBlock: boolean
): TapRange | null {
  if (tappedIdx < 0) return current;
  if (!current || !sameBlock) {
    return { startIdx: tappedIdx, endIdx: tappedIdx };
  }

  const curStart = Math.min(current.startIdx, current.endIdx);
  const curEnd = Math.max(current.startIdx, current.endIdx);

  if (curStart === curEnd) {
    if (tappedIdx === curStart) return null;
    return {
      startIdx: Math.min(curStart, tappedIdx),
      endIdx: Math.max(curStart, tappedIdx),
    };
  }

  if (tappedIdx < curStart) {
    return { startIdx: tappedIdx, endIdx: curEnd };
  }
  if (tappedIdx > curEnd) {
    return { startIdx: curStart, endIdx: tappedIdx };
  }
  return { startIdx: tappedIdx, endIdx: tappedIdx };
}

/**
 * Expands or contracts the start or end word boundary by 1 token, safely clamped.
 */
export function nudgeTokenRange(
  tokenCount: number,
  current: TapRange,
  edge: "start" | "end",
  delta: -1 | 1
): TapRange {
  if (tokenCount <= 0) {
    return { startIdx: 0, endIdx: 0 };
  }

  const maxIdx = tokenCount - 1;
  const start = Math.max(0, Math.min(maxIdx, Math.min(current.startIdx, current.endIdx)));
  const end = Math.max(start, Math.min(maxIdx, Math.max(current.startIdx, current.endIdx)));

  if (edge === "start") {
    const nextStart = Math.max(0, Math.min(end, start + delta));
    return { startIdx: nextStart, endIdx: end };
  }

  const nextEnd = Math.min(maxIdx, Math.max(start, end + delta));
  return { startIdx: start, endIdx: nextEnd };
}

/**
 * Slices the exact highlighted text (including any spaces/punctuation inside the span).
 */
export function extractTokenRangeText(
  blockText: string,
  tokens: WordToken[],
  range: TapRange,
  maxChars = 600
): { selectedText: string; startOffset: number; endOffset: number } {
  if (tokens.length === 0) {
    return { selectedText: "", startOffset: 0, endOffset: 0 };
  }

  const lo = Math.max(
    0,
    Math.min(tokens.length - 1, Math.min(range.startIdx, range.endIdx))
  );
  const hi = Math.max(
    0,
    Math.min(tokens.length - 1, Math.max(range.startIdx, range.endIdx))
  );

  const startToken = tokens[lo];
  const endToken = tokens[hi];
  if (!startToken || !endToken) {
    return { selectedText: "", startOffset: 0, endOffset: 0 };
  }

  const startOffset = startToken.start;
  const endOffset = endToken.end;
  const selectedText = blockText
    .slice(startOffset, endOffset)
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxChars);

  return { selectedText, startOffset, endOffset };
}

/**
 * Builds a centered context snippet around [startOffset, endOffset] so Gemini
 * sees the highlighted word inside its surrounding sentence, even near paragraph ends.
 */
export function extractContextWindow(
  blockText: string,
  startOffset: number,
  endOffset: number,
  maxLen = 320
): string {
  const collapsedFull = blockText.replace(/\s+/g, " ").trim();
  if (!collapsedFull) return "";
  if (collapsedFull.length <= maxLen) return collapsedFull;

  const len = blockText.length;
  const safeStart = Math.max(0, Math.min(len, startOffset));
  const safeEnd = Math.max(safeStart, Math.min(len, endOffset));
  const spanLen = safeEnd - safeStart;
  const center = Math.floor((safeStart + safeEnd) / 2);

  let winStart = Math.max(0, center - Math.floor(maxLen / 2));
  let winEnd = Math.min(len, winStart + maxLen);
  if (winEnd === len) {
    winStart = Math.max(0, len - maxLen);
  }

  if (spanLen <= maxLen) {
    if (winStart > safeStart) {
      winStart = safeStart;
      winEnd = Math.min(len, winStart + maxLen);
    }
    if (winEnd < safeEnd) {
      winEnd = safeEnd;
      winStart = Math.max(0, winEnd - maxLen);
    }
  }

  const slice = blockText.slice(winStart, winEnd).replace(/\s+/g, " ").trim();
  if (!slice) return "";

  const prefix = winStart > 0 ? "…" : "";
  const suffix = winEnd < len ? "…" : "";
  const budget = Math.max(1, maxLen - prefix.length - suffix.length);
  return `${prefix}${slice.slice(0, budget).trim()}${suffix}`;
}

export function findHighlightableBlock(
  target: HTMLElement,
  proseRoot: HTMLElement
): HTMLElement | null {
  if (target.closest("pre")) return null;
  const block = target.closest(BLOCK_SELECTOR);
  if (!(block instanceof HTMLElement)) return null;
  if (!proseRoot.contains(block)) return null;
  return block;
}

export function collectBlockTextNodes(block: HTMLElement): BlockTextMap {
  const nodes: BlockTextNodeEntry[] = [];
  let fullText = "";

  function walk(parent: Node) {
    for (const child of Array.from(parent.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        const textNode = child as Text;
        const start = fullText.length;
        fullText += textNode.data;
        const end = fullText.length;
        if (end > start) {
          nodes.push({ node: textNode, start, end });
        }
      } else if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as Element;
        if (NESTED_BLOCK_TAGS.has(el.tagName)) {
          continue;
        }
        if (el.tagName === "BR") {
          if (fullText.length > 0 && !fullText.endsWith("\n")) {
            fullText += "\n";
          }
          continue;
        }
        walk(el);
      }
    }
  }

  walk(block);
  return { fullText, nodes };
}

export function createRangeFromOffsets(
  map: BlockTextMap,
  startOffset: number,
  endOffset: number
): Range | null {
  if (typeof document === "undefined" || map.nodes.length === 0) return null;
  if (endOffset <= startOffset) return null;

  let startEntry: BlockTextNodeEntry | null = null;
  let localStart = 0;
  let endEntry: BlockTextNodeEntry | null = null;
  let localEnd = 0;

  for (const entry of map.nodes) {
    if (!startEntry && startOffset < entry.end) {
      startEntry = entry;
      localStart = Math.max(0, startOffset - entry.start);
    }
    if (endOffset <= entry.end) {
      endEntry = entry;
      localEnd = Math.max(0, endOffset - entry.start);
      break;
    }
    if (endOffset > entry.start) {
      endEntry = entry;
      localEnd = entry.end - entry.start;
    }
  }

  if (!startEntry || !endEntry) return null;

  try {
    const range = document.createRange();
    range.setStart(
      startEntry.node,
      Math.min(localStart, startEntry.node.data.length)
    );
    range.setEnd(endEntry.node, Math.min(localEnd, endEntry.node.data.length));
    return range;
  } catch {
    return null;
  }
}

export function resolveTapTokenIndex(
  _block: HTMLElement,
  map: BlockTextMap,
  tokens: WordToken[],
  clientX: number,
  clientY: number
): number {
  if (typeof document === "undefined" || tokens.length === 0) return -1;

  const doc = document as unknown as DocumentWithCaretApis;

  if (typeof doc.caretPositionFromPoint === "function") {
    const pos = doc.caretPositionFromPoint(clientX, clientY);
    if (pos && pos.offsetNode && pos.offsetNode.nodeType === Node.TEXT_NODE) {
      const entry = map.nodes.find((n) => n.node === pos.offsetNode);
      if (entry) {
        const clamped = Math.max(0, Math.min(pos.offset, entry.end - entry.start));
        return findNearestTokenAtOffset(tokens, entry.start + clamped);
      }
    }
  }

  if (typeof doc.caretRangeFromPoint === "function") {
    const range = doc.caretRangeFromPoint(clientX, clientY);
    if (
      range &&
      range.startContainer &&
      range.startContainer.nodeType === Node.TEXT_NODE
    ) {
      const entry = map.nodes.find((n) => n.node === range.startContainer);
      if (entry) {
        const clamped = Math.max(
          0,
          Math.min(range.startOffset, entry.end - entry.start)
        );
        return findNearestTokenAtOffset(tokens, entry.start + clamped);
      }
    }
  }

  // Fallback: measure DOMRect distance for each token (handles line gaps & older engines)
  let bestIdx = -1;
  let bestDistSq = Number.POSITIVE_INFINITY;

  for (const tok of tokens) {
    const range = createRangeFromOffsets(map, tok.start, tok.end);
    if (!range) continue;

    const rects = range.getClientRects();
    for (const rect of Array.from(rects)) {
      if (rect.width <= 0 && rect.height <= 0) continue;
      const dx =
        clientX < rect.left
          ? rect.left - clientX
          : clientX > rect.right
            ? clientX - rect.right
            : 0;
      const dy =
        clientY < rect.top
          ? rect.top - clientY
          : clientY > rect.bottom
            ? clientY - rect.bottom
            : 0;
      const distSq = dx * dx + dy * dy;
      if (distSq === 0) {
        return tok.index;
      }
      if (distSq < bestDistSq) {
        bestDistSq = distSq;
        bestIdx = tok.index;
      }
    }
  }

  return bestIdx;
}

export function applyCustomHighlight(range: Range): boolean {
  if (typeof CSS === "undefined" || !("highlights" in CSS)) return false;

  const cssWithHighlights = CSS as unknown as {
    highlights?: HighlightRegistryLike;
  };
  const HighlightCtor = (
    globalThis as unknown as { Highlight?: HighlightConstructorLike }
  ).Highlight;

  if (!cssWithHighlights.highlights || typeof HighlightCtor !== "function") {
    return false;
  }

  try {
    const highlight = new HighlightCtor(range);
    cssWithHighlights.highlights.set(HIGHLIGHT_REGISTRY_KEY, highlight);
    return true;
  } catch {
    return false;
  }
}

export function clearCustomHighlight(): void {
  if (typeof CSS === "undefined" || !("highlights" in CSS)) return;

  const cssWithHighlights = CSS as unknown as {
    highlights?: HighlightRegistryLike;
  };
  try {
    cssWithHighlights.highlights?.delete(HIGHLIGHT_REGISTRY_KEY);
  } catch {
    // ignore
  }
}

export function computeFallbackOverlayRects(
  range: Range,
  container: HTMLElement
): HighlightOverlayRect[] {
  const containerRect = container.getBoundingClientRect();
  const result: HighlightOverlayRect[] = [];

  for (const rect of Array.from(range.getClientRects())) {
    if (rect.width <= 0 || rect.height <= 0) continue;
    result.push({
      top: rect.top - containerRect.top,
      left: rect.left - containerRect.left,
      width: rect.width,
      height: rect.height,
    });
  }

  return result;
}
