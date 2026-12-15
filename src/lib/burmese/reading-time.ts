const MYANMAR_CLUSTER_RE =
  /^(?:[\u1000-\u102A](?:\u1039[\u1000-\u1021]|[\u102B-\u103E])*|.)/u;

export function countMyanmarAndLatin(markdownText: string): {
  myanmarChars: number;
  latinWords: number;
  readingMinutes: number;
} {
  const myanmarChars = markdownText.match(/[\u1000-\u104F]/g)?.length ?? 0;
  const latinWords = markdownText.match(/\b[A-Za-z0-9]+\b/g)?.length ?? 0;
  const readingMinutes = Math.max(
    2,
    Math.round(myanmarChars / 900 + latinWords / 180)
  );
  return { myanmarChars, latinWords, readingMinutes };
}

export function firstGraphemeCluster(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "စ";

  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    try {
      const segmenter = new Intl.Segmenter("my", { granularity: "grapheme" });
      for (const part of segmenter.segment(trimmed)) {
        if (part.segment) {
          return part.segment;
        }
      }
    } catch {
      // fall through to regex
    }
  }

  const m = MYANMAR_CLUSTER_RE.exec(trimmed);
  return m?.[0] ?? trimmed.slice(0, 1);
}
