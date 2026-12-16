import { createHash } from "node:crypto";
import sharp from "sharp";
import { extractCandidateTerms } from "@/lib/burmese/cleaner";
import { UploadError } from "@/lib/errors";
import {
  chooseCoverPalette,
  cleanMetadataText,
  isLikelySkippableTitle,
  type BookDigestChapter,
  type BookDigestResult,
  type ExtractedChapterAsset,
  type ExtractedChapterContent,
  type ParsedBookInspect,
  type ParsedChapterMeta,
} from "@/lib/epub/parser";
import {
  extractImages,
  extractOutline,
  extractText,
  getDocumentProxy,
  getMeta,
  inspectPages,
  type OutlineItem,
} from "unpdf";

const DEFAULT_PAGES_PER_SECTION = 12;

function flattenOutline(
  items: OutlineItem[],
  numPages: number
): Array<{ page: number; title: string }> {
  const result: Array<{ page: number; title: string }> = [];
  for (const item of items) {
    const title = item.title.replace(/\s+/g, " ").trim();
    const page = item.targetPageNumber;
    if (title && page && page >= 1 && page <= numPages) {
      result.push({ page, title });
    }
    if (item.items?.length) {
      // Include level-2 bookmarks only if level-1 list is very sparse
      if (items.length < 3) {
        result.push(...flattenOutline(item.items, numPages));
      }
    }
  }
  return result;
}

function normalizeOutlineToChapters(
  entries: Array<{ page: number; title: string }>,
  numPages: number,
  wordsPerPage: number[]
): ParsedChapterMeta[] {
  if (entries.length === 0) return [];
  const sorted = [...entries].sort((a, b) => a.page - b.page);

  // Dedupe entries sharing the exact same starting page
  const byPage: Array<{ page: number; title: string }> = [];
  for (const item of sorted) {
    const prev = byPage[byPage.length - 1];
    if (prev && prev.page === item.page) {
      if (!prev.title.includes(item.title)) {
        prev.title = `${prev.title} — ${item.title}`;
      }
    } else {
      byPage.push({ page: item.page, title: item.title });
    }
  }

  return byPage.map((entry, idx) => {
    const next = byPage[idx + 1];
    const startPage = entry.page;
    const endPage = Math.max(startPage, next ? next.page - 1 : numPages);
    let wc = 0;
    for (let p = startPage; p <= endPage; p += 1) {
      wc += wordsPerPage[p - 1] ?? 0;
    }
    return {
      index: idx + 1,
      title: entry.title,
      wordCount: wc,
      imageCount: 0,
      locator: `pages:${startPage}-${endPage}`,
      startPage,
      endPage,
    };
  });
}

function fallbackSections(
  numPages: number,
  wordsPerPage: number[],
  skipFirstCoverPage: boolean
): ParsedChapterMeta[] {
  const startAt = skipFirstCoverPage && numPages > 1 ? 2 : 1;
  const chapters: ParsedChapterMeta[] = [];
  let idx = 0;
  for (let p = startAt; p <= numPages; p += DEFAULT_PAGES_PER_SECTION) {
    const endP = Math.min(numPages, p + DEFAULT_PAGES_PER_SECTION - 1);
    idx += 1;
    let wc = 0;
    for (let pageNo = p; pageNo <= endP; pageNo += 1) {
      wc += wordsPerPage[pageNo - 1] ?? 0;
    }
    chapters.push({
      index: idx,
      title: `Section ${idx} (Pages ${p}–${endP})`,
      wordCount: wc,
      imageCount: 0,
      locator: `pages:${p}-${endP}`,
      startPage: p,
      endPage: endP,
    });
  }
  return chapters;
}

export async function inspectPdf(
  buffer: Buffer | Uint8Array,
  fallbackTitle = "Untitled PDF"
): Promise<ParsedBookInspect> {
  const pdf = await getDocumentProxy(Uint8Array.from(buffer));
  try {
    const [meta, outline, inspection, extracted] = await Promise.all([
      getMeta(pdf),
      extractOutline(pdf).catch(() => [] as OutlineItem[]),
      inspectPages(pdf),
      extractText(pdf, { mergePages: false }),
    ]);

    const numPages = inspection.totalPages;
    const pageTexts = Array.isArray(extracted.text) ? extracted.text : [String(extracted.text)];
    const wordsPerPage = pageTexts.map(
      (txt) => txt.trim().split(/\s+/).filter(Boolean).length
    );
    const totalWords = wordsPerPage.reduce((sum, w) => sum + w, 0);

    const totalInvisible = inspection.pages.reduce(
      (sum, p) => sum + p.invisibleTextLength,
      0
    );
    const totalChars = inspection.pages.reduce((sum, p) => sum + p.textLength, 0);

    if (
      numPages === 0 ||
      (totalWords < 40 && numPages >= 2) ||
      (totalChars > 0 && totalInvisible / totalChars > 0.9 && totalWords < 100)
    ) {
      throw new UploadError(
        "ဒီ PDF ဟာ စာသားမပါတဲ့ Scan ဖိုင် ဖြစ်နေပါတယ် — Digital text PDF သို့မဟုတ် EPUB တင်ပေးပါ။"
      );
    }

    const title =
      cleanMetadataText(meta.info?.Title) ||
      cleanMetadataText(fallbackTitle.replace(/\.pdf$/i, "")) ||
      "Untitled PDF";
    const author = cleanMetadataText(meta.info?.Author) || "";
    const description = cleanMetadataText(meta.info?.Subject) || "";

    // Try extracting cover image from page 1 if it looks like a cover graphic
    let coverImage: ParsedBookInspect["coverImage"] = null;
    const page1Inspect = inspection.pages[0];
    if (page1Inspect && page1Inspect.imageCount >= 1) {
      try {
        const imgs = await extractImages(pdf, 1, { format: "png" });
        const heroImg = imgs
          .filter((im) => im.width >= 250 && im.height >= 300)
          .sort((a, b) => b.width * b.height - a.width * a.height)[0];
        if (heroImg) {
          const webp = await sharp(Buffer.from(heroImg.data))
            .resize(600, 900, { fit: "inside", withoutEnlargement: true })
            .webp({ quality: 82 })
            .toBuffer();
          coverImage = {
            buffer: webp,
            contentType: "image/webp",
            filename: "cover.webp",
          };
        }
      } catch {
        // non-fatal cover extraction miss
      }
    }

    const flatOutline = flattenOutline(outline, numPages);
    const skipFirstCover = Boolean(
      page1Inspect && (wordsPerPage[0] ?? 0) < 25 && page1Inspect.imageCount >= 1
    );

    const chapters =
      flatOutline.length >= 2
        ? normalizeOutlineToChapters(flatOutline, numPages, wordsPerPage)
        : fallbackSections(numPages, wordsPerPage, skipFirstCover);

    return {
      title,
      author,
      description,
      format: "pdf",
      totalChapters: chapters.length,
      totalWords,
      coverImage,
      coverPalette: chooseCoverPalette(title),
      chapters,
    };
  } finally {
    await closePdfProxy(pdf);
  }
}

export async function extractPdfDigest(
  buffer: Buffer | Uint8Array,
  fallbackTitle = "Untitled PDF"
): Promise<BookDigestResult> {
  const pdf = await getDocumentProxy(Uint8Array.from(buffer));
  try {
    const [meta, outline, inspection, extracted] = await Promise.all([
      getMeta(pdf),
      extractOutline(pdf).catch(() => [] as OutlineItem[]),
      inspectPages(pdf),
      extractText(pdf, { mergePages: false }),
    ]);

    const numPages = inspection.totalPages;
    const pageTexts = Array.isArray(extracted.text) ? extracted.text : [String(extracted.text)];
    const wordsPerPage = pageTexts.map(
      (txt) => txt.trim().split(/\s+/).filter(Boolean).length
    );
    const totalWords = wordsPerPage.reduce((sum, w) => sum + w, 0);

    const title =
      cleanMetadataText(meta.info?.Title) ||
      cleanMetadataText(fallbackTitle.replace(/\.pdf$/i, "")) ||
      "Untitled PDF";
    const author = cleanMetadataText(meta.info?.Author) || "";
    const description = cleanMetadataText(meta.info?.Subject) || "";

    const page1Inspect = inspection.pages[0];
    const flatOutline = flattenOutline(outline, numPages);
    const skipFirstCover = Boolean(
      page1Inspect && (wordsPerPage[0] ?? 0) < 25 && page1Inspect.imageCount >= 1
    );
    const chapterMetas =
      flatOutline.length >= 2
        ? normalizeOutlineToChapters(flatOutline, numPages, wordsPerPage)
        : fallbackSections(numPages, wordsPerPage, skipFirstCover);

    const excerptBudget = Math.max(
      240,
      Math.min(2000, Math.floor(46000 / Math.max(1, chapterMetas.length)))
    );

    const chapters: BookDigestChapter[] = [];
    const sampleCorpusParts: string[] = [];

    for (const ch of chapterMetas) {
      const start = Math.max(1, ch.startPage ?? 1);
      const end = Math.max(start, Math.min(numPages, ch.endPage ?? start));
      const sliceTexts = pageTexts
        .slice(start - 1, end)
        .map((s) => s.replace(/\s+/g, " ").trim())
        .filter(Boolean);
      const joined = sliceTexts.join("\n\n");
      const skipReason = isLikelySkippableTitle(ch.title, ch.wordCount);
      if (joined) {
        sampleCorpusParts.push(joined.slice(0, 6000));
      }
      let imgCount = 0;
      for (let p = start; p <= end; p += 1) {
        imgCount += inspection.pages[p - 1]?.imageCount ?? 0;
      }

      chapters.push({
        chapterIndex: ch.index,
        title: ch.title,
        wordCount: ch.wordCount,
        imageCount: imgCount,
        suggestedSkip: Boolean(skipReason),
        ...(skipReason ? { skipReason } : {}),
        headings: [ch.title],
        excerpt: joined.slice(0, excerptBudget),
      });
    }

    const candidateTerms = extractCandidateTerms(
      sampleCorpusParts.join("\n\n"),
      [],
      35
    );

    return {
      title,
      author,
      description,
      format: "pdf",
      totalChapters: chapters.length,
      totalWords,
      chapters,
      candidateTerms,
    };
  } finally {
    await closePdfProxy(pdf);
  }
}

async function closePdfProxy(pdf: unknown): Promise<void> {
  const maybe = pdf as {
    destroy?: () => Promise<void> | void;
    cleanup?: () => Promise<void> | void;
  };
  if (typeof maybe.destroy === "function") {
    await maybe.destroy();
  } else if (typeof maybe.cleanup === "function") {
    await maybe.cleanup();
  }
}

function pdfPageTextToBlocks(pageText: string): string[] {
  const normalized = pageText.replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const rawParagraphs = normalized.split(/\n\s*\n+/);
  const blocks: string[] = [];
  for (const raw of rawParagraphs) {
    const lines = raw
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) continue;

    let merged = "";
    for (const ln of lines) {
      if (!merged) {
        merged = ln;
      } else if (merged.endsWith("-") && /^[a-z]/.test(ln)) {
        merged = merged.slice(0, -1) + ln;
      } else {
        merged = `${merged} ${ln}`;
      }
    }
    const clean = merged.replace(/\s+/g, " ").trim();
    if (clean) blocks.push(clean);
  }
  return blocks;
}

export async function extractPdfChapter(input: {
  buffer: Buffer | Uint8Array;
  startPage: number;
  endPage: number;
  titleHint?: string;
  chapterIndex?: number;
  extractImages?: boolean;
}): Promise<ExtractedChapterContent> {
  const pdf = await getDocumentProxy(Uint8Array.from(input.buffer));
  try {
    const totalPages = pdf.numPages;
    const start = Math.max(1, Math.min(totalPages, input.startPage));
    const end = Math.max(start, Math.min(totalPages, input.endPage));
    const chIdx = input.chapterIndex ?? 1;
    const shouldExtractImages = input.extractImages ?? true;

    const blocks: string[] = [];
    if (input.titleHint) {
      blocks.push(`# ${input.titleHint}`);
    }

    interface CandidatePdfImg {
      pageNo: number;
      hash: string;
      width: number;
      height: number;
      rawPng: Buffer;
      placeholderIdx: number;
    }

    const candidates: CandidatePdfImg[] = [];
    const hashCounts = new Map<string, number>();

    for (let pageNo = start; pageNo <= end; pageNo += 1) {
      const page = await pdf.getPage(pageNo);
      const textContent = await page.getTextContent();
      let pageStr = "";
      let lastY: number | null = null;
      for (const item of textContent.items) {
        if (!("str" in item)) continue;
        const str = item.str;
        const y = Array.isArray(item.transform) ? Number(item.transform[5]) : null;
        if (lastY !== null && y !== null && Math.abs(y - lastY) > 14) {
          pageStr += "\n\n";
        } else if (item.hasEOL) {
          pageStr += "\n";
        } else if (pageStr && !pageStr.endsWith(" ") && !pageStr.endsWith("\n")) {
          pageStr += " ";
        }
        pageStr += str;
        if (y !== null) lastY = y;
      }
      blocks.push(...pdfPageTextToBlocks(pageStr));

      if (shouldExtractImages) {
        try {
          const imgs = await extractImages(pdf, pageNo, { format: "png" });
          for (const im of imgs) {
            if (im.width < 150 || im.height < 120) continue;
            const rawPng = Buffer.from(im.data);
            const hash = createHash("sha256").update(rawPng).digest("hex");
            hashCounts.set(hash, (hashCounts.get(hash) ?? 0) + 1);
            const placeholderIdx = blocks.length;
            blocks.push(`__PDF_IMG_${candidates.length}__`);
            candidates.push({
              pageNo,
              hash,
              width: im.width,
              height: im.height,
              rawPng,
              placeholderIdx,
            });
          }
        } catch {
          // non-fatal page image miss
        }
      }
    }

    const assets: ExtractedChapterAsset[] = [];
    let imageCounter = 0;

    for (let i = 0; i < candidates.length; i += 1) {
      const cand = candidates[i]!;
      const token = `__PDF_IMG_${i}__`;
      const idxInBlocks = blocks.indexOf(token);
      if (idxInBlocks < 0) continue;

      const count = hashCounts.get(cand.hash) ?? 1;
      const isRepeatedSmall =
        count >= 3 && (cand.width * cand.height <= 260_000 || cand.height < 260);
      if (isRepeatedSmall) {
        blocks.splice(idxInBlocks, 1);
        continue;
      }

      try {
        const webp = await sharp(cand.rawPng)
          .resize(1400, undefined, { fit: "inside", withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
        imageCounter += 1;
        const fname = `ch_${String(chIdx).padStart(2, "0")}_img_${String(imageCounter).padStart(2, "0")}.webp`;
        const rel = `assets/${fname}`;
        assets.push({
          filename: fname,
          relPath: rel,
          buffer: webp,
          contentType: "image/webp",
          sizeBytes: webp.byteLength,
        });
        blocks[idxInBlocks] = `![Figure](${rel})\n<!-- IMAGE: ${rel} (${cand.width}x${cand.height}) -->`;
      } catch {
        blocks.splice(idxInBlocks, 1);
      }
    }

    return {
      headingTitle: input.titleHint ?? `Pages ${start}–${end}`,
      blocks: blocks.filter((b) => b.trim().length > 0),
      assets,
    };
  } finally {
    await closePdfProxy(pdf);
  }
}
