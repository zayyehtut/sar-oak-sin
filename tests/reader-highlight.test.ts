import { describe, expect, it } from "vitest";
import {
  computeNextTapRange,
  extractContextWindow,
  extractTokenRangeText,
  findNearestTokenAtOffset,
  nudgeTokenRange,
  segmentBlockTokens,
} from "@/lib/reader-highlight";

describe("segmentBlockTokens", () => {
  it("segments English prose into contiguous word tokens excluding punctuation", () => {
    const text = "Hello, distributed systems (v4.0)!";
    const tokens = segmentBlockTokens(text, "en");

    expect(tokens.map((t) => t.text)).toEqual([
      "Hello",
      "distributed",
      "systems",
      "v4.0",
    ]);
    expect(tokens.map((t) => t.index)).toEqual([0, 1, 2, 3]);
    expect(tokens.every((t) => t.isWordLike)).toBe(true);
    for (const tok of tokens) {
      expect(text.slice(tok.start, tok.end)).toBe(tok.text);
    }
  });

  it("segments Burmese text without spaces into Burmese word tokens", () => {
    const text = "ဒီစာအုပ်ထဲမှာ “ဘာသာပြန်” စကားလုံးတချို့ ပါတယ်။";
    const tokens = segmentBlockTokens(text, "my");

    expect(tokens.length).toBeGreaterThan(3);
    expect(tokens.every((t) => t.isWordLike)).toBe(true);
    expect(tokens.some((t) => t.text.includes("စာအုပ်"))).toBe(true);
    expect(tokens.every((t) => !t.text.includes("။") && !t.text.includes("“"))).toBe(
      true
    );
    expect(tokens.map((t) => t.index)).toEqual(tokens.map((_, i) => i));
  });

  it("segments mixed Burmese and English text cleanly", () => {
    const text = "Machine Learning နည်းပညာဟာ အသုံးဝင်တယ်။";
    const tokens = segmentBlockTokens(text, "my");

    expect(tokens[0]?.text).toBe("Machine");
    expect(tokens[1]?.text).toBe("Learning");
    expect(tokens.some((t) => t.text === "နည်း" || t.text === "နည်းပညာ")).toBe(
      true
    );
  });

  it("handles punctuation-only blocks via non-whitespace fallback and empty strings cleanly", () => {
    expect(segmentBlockTokens("", "my")).toEqual([]);
    expect(segmentBlockTokens("   ", "en")).toEqual([]);

    const symbols = segmentBlockTokens("--- ***", "en");
    expect(symbols.map((t) => t.text)).toEqual(["---", "***"]);
    expect(symbols.map((t) => t.index)).toEqual([0, 1]);
  });
});

describe("findNearestTokenAtOffset", () => {
  const sample = "Alpha, beta   gamma!";
  const tokens = segmentBlockTokens(sample, "en");
  // Alpha [0,5), beta [7,11), gamma [14,19)

  it("returns -1 when token list is empty", () => {
    expect(findNearestTokenAtOffset([], 3)).toBe(-1);
  });

  it("finds exact token when offset falls inside it", () => {
    expect(findNearestTokenAtOffset(tokens, 0)).toBe(0);
    expect(findNearestTokenAtOffset(tokens, 2)).toBe(0);
    expect(findNearestTokenAtOffset(tokens, 8)).toBe(1);
    expect(findNearestTokenAtOffset(tokens, 15)).toBe(2);
  });

  it("snaps to earlier token at token.end and on equal midpoint gaps", () => {
    // At offset 5 (comma immediately after Alpha): distance to Alpha is 0
    expect(findNearestTokenAtOffset(tokens, 5)).toBe(0);
    // At offset 6 (space right between ", " and "beta"): dist(Alpha)=1, dist(beta)=1 -> earlier token (0)
    expect(findNearestTokenAtOffset(tokens, 6)).toBe(0);
    // Closer to beta [7,11) than gamma [14,19): offset 12 -> dist(beta)=1, dist(gamma)=2 -> beta (1)
    expect(findNearestTokenAtOffset(tokens, 12)).toBe(1);
    // At trailing punctuation / string end -> last token
    expect(findNearestTokenAtOffset(tokens, sample.length)).toBe(2);
  });

  it("picks start of second token for adjacent non-spaced Burmese tokens", () => {
    const my = "ဒီစာအုပ်";
    const myTokens = segmentBlockTokens(my, "my");
    if (myTokens.length >= 2) {
      const second = myTokens[1]!;
      expect(findNearestTokenAtOffset(myTokens, second.start)).toBe(1);
    }
  });
});

describe("computeNextTapRange", () => {
  it("starts a single-word highlight on first tap or when switching blocks", () => {
    expect(computeNextTapRange(null, 4, true)).toEqual({
      startIdx: 4,
      endIdx: 4,
    });
    expect(
      computeNextTapRange({ startIdx: 1, endIdx: 5 }, 3, false)
    ).toEqual({
      startIdx: 3,
      endIdx: 3,
    });
  });

  it("clears when re-tapping the same single word", () => {
    expect(computeNextTapRange({ startIdx: 4, endIdx: 4 }, 4, true)).toBeNull();
  });

  it("expands forward or backward on second tap in same block", () => {
    expect(computeNextTapRange({ startIdx: 3, endIdx: 3 }, 7, true)).toEqual({
      startIdx: 3,
      endIdx: 7,
    });
    expect(computeNextTapRange({ startIdx: 7, endIdx: 7 }, 2, true)).toEqual({
      startIdx: 2,
      endIdx: 7,
    });
  });

  it("extends left/right edges outside a phrase, and resets when tapping inside", () => {
    const multi = { startIdx: 3, endIdx: 6 };
    expect(computeNextTapRange(multi, 1, true)).toEqual({
      startIdx: 1,
      endIdx: 6,
    });
    expect(computeNextTapRange(multi, 9, true)).toEqual({
      startIdx: 3,
      endIdx: 9,
    });
    expect(computeNextTapRange(multi, 5, true)).toEqual({
      startIdx: 5,
      endIdx: 5,
    });
    expect(computeNextTapRange(multi, 3, true)).toEqual({
      startIdx: 3,
      endIdx: 3,
    });
    expect(computeNextTapRange(multi, 6, true)).toEqual({
      startIdx: 6,
      endIdx: 6,
    });
  });
});

describe("nudgeTokenRange", () => {
  it("expands start left and end right while clamping to valid bounds", () => {
    expect(nudgeTokenRange(10, { startIdx: 3, endIdx: 5 }, "start", -1)).toEqual({
      startIdx: 2,
      endIdx: 5,
    });
    expect(nudgeTokenRange(10, { startIdx: 0, endIdx: 5 }, "start", -1)).toEqual({
      startIdx: 0,
      endIdx: 5,
    });
    expect(nudgeTokenRange(10, { startIdx: 3, endIdx: 5 }, "end", 1)).toEqual({
      startIdx: 3,
      endIdx: 6,
    });
    expect(nudgeTokenRange(10, { startIdx: 3, endIdx: 9 }, "end", 1)).toEqual({
      startIdx: 3,
      endIdx: 9,
    });
  });

  it("prevents start from passing end and end from preceding start", () => {
    expect(nudgeTokenRange(10, { startIdx: 4, endIdx: 4 }, "start", 1)).toEqual({
      startIdx: 4,
      endIdx: 4,
    });
    expect(nudgeTokenRange(10, { startIdx: 4, endIdx: 4 }, "end", -1)).toEqual({
      startIdx: 4,
      endIdx: 4,
    });
  });
});

describe("extractTokenRangeText & extractContextWindow", () => {
  it("preserves intermediate punctuation and whitespace inside extracted span", () => {
    const text = 'Wait, "exact phrase" here — and more words.';
    const tokens = segmentBlockTokens(text, "en");
    const exactIdx = tokens.findIndex((t) => t.text === "exact");
    const phraseIdx = tokens.findIndex((t) => t.text === "phrase");
    expect(exactIdx).toBeGreaterThan(-1);
    expect(phraseIdx).toBeGreaterThan(exactIdx);

    const extracted = extractTokenRangeText(text, tokens, {
      startIdx: exactIdx,
      endIdx: phraseIdx,
    });
    expect(extracted.selectedText).toBe("exact phrase");

    const wide = extractTokenRangeText(text, tokens, {
      startIdx: 0,
      endIdx: phraseIdx,
    });
    expect(wide.selectedText).toBe('Wait, "exact phrase');
  });

  it("enforces maxChars cap on long slices", () => {
    const long = "word ".repeat(200).trim();
    const tokens = segmentBlockTokens(long, "en");
    const extracted = extractTokenRangeText(
      long,
      tokens,
      { startIdx: 0, endIdx: tokens.length - 1 },
      60
    );
    expect(extracted.selectedText.length).toBeLessThanOrEqual(60);
  });

  it("centers context window around start, middle, and end highlights cleanly", () => {
    const prefix = "Beginning section ".repeat(18);
    const target = "TARGET_PHRASE";
    const suffix = " trailing conclusion".repeat(18);
    const full = `${prefix}${target}${suffix}`;

    const midStart = prefix.length;
    const midEnd = midStart + target.length;
    const midWindow = extractContextWindow(full, midStart, midEnd, 140);
    expect(midWindow.length).toBeLessThanOrEqual(140);
    expect(midWindow).toContain(target);
    expect(midWindow.startsWith("…")).toBe(true);
    expect(midWindow.endsWith("…")).toBe(true);

    const startWindow = extractContextWindow(full, 0, 9, 140);
    expect(startWindow.length).toBeLessThanOrEqual(140);
    expect(startWindow.startsWith("Beginning")).toBe(true);
    expect(startWindow.endsWith("…")).toBe(true);

    const endTargetStart = full.length - 10;
    const endWindow = extractContextWindow(
      full,
      endTargetStart,
      full.length,
      140
    );
    expect(endWindow.length).toBeLessThanOrEqual(140);
    expect(endWindow.startsWith("…")).toBe(true);
    expect(endWindow.endsWith("conclusion")).toBe(true);
  });
});
