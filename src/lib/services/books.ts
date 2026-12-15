import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import type { AppDb } from "@/db";
import {
  chapterSummariesByBook,
  countChunksForChapter,
  createBookWithChapters,
  createPendingUpload,
  deleteGlossaryTerm,
  deletePendingUpload,
  getAsset,
  getBookById,
  getChapter,
  getChunk,
  insertChunksIdempotent,
  listAssetsForBook,
  listBooksForOwner,
  listChapterSummaries,
  listChunksForChapter,
  listExpiredPendingUploads,
  listGlossaryTerms,
  requireBookForOwner,
  requireChapter,
  upsertAssetIdempotent,
  upsertGlossaryTerm,
  type ChapterSummary,
} from "@/db/repository";
import {
  books,
  chapters,
  chunks,
  type BookFormat,
  type BookRegister,
  type BookRow,
  type ChapterRow,
  type ChunkRow,
  type GlossaryTermRow,
} from "@/db/schema";
import { cleanBurmeseMarkdown, filterGlossaryForText } from "@/lib/burmese/cleaner";
import { evaluateChunkFluency, type FluencyGateEvaluation } from "@/lib/burmese/fluency";
import { countMyanmarAndLatin, firstGraphemeCluster } from "@/lib/burmese/reading-time";
import { FREE_TIER_LIMITS, getConfig, type AppConfig, type FreeTierLimits } from "@/lib/config";
import { chunkBlocks, DEFAULT_CHUNK_WORD_TARGET, rewriteAssetLinks } from "@/lib/epub/chunker";
import {
  extractEpubChapter,
  inspectEpub,
  type ParsedBookInspect,
} from "@/lib/epub/parser";
import {
  BlobError,
  ConflictError,
  InvalidStateError,
  NotFoundError,
  UploadError,
  ValidationError,
} from "@/lib/errors";
import { extractPdfChapter, inspectPdf } from "@/lib/pdf/parser";
import { getBlobStore, type BlobStore, type PresignedUpload } from "@/lib/storage/blobs";
import {
  assertUploadAllowed,
  computeQuotaStatus,
  type QuotaStatus,
} from "@/lib/storage/quota";

export interface BookCardSummary {
  bookId: string;
  title: string;
  titleMy: string | null;
  displayTitle: string;
  author: string;
  description: string;
  format: BookFormat;
  coverUrl: string | null;
  coverLetter: string;
  coverPalette: string;
  register: BookRegister;
  status: string;
  hasRawSource: boolean;
  sourceSizeBytes: number;
  totalChapters: number;
  totalWords: number;
  readyChapters: number;
  readChapters: number;
  inProgressChapters: number;
  skippedChapters: number;
  readyPercent: number;
  currentChapter: number;
  lastReadChapter: number;
  nextUntranslatedChapter: number | null;
  continueUrl: string | null;
  bookUrl: string;
  canArchive: boolean;
  copyPrompt: string | null;
  updatedAt: string;
}

function makeShortId(): string {
  return randomUUID().replace(/-/g, "").slice(0, 16);
}

function inferFormatFromFilename(filename: string): BookFormat {
  const lower = filename.trim().toLowerCase();
  if (lower.endsWith(".epub")) return "epub";
  if (lower.endsWith(".pdf")) return "pdf";
  throw new ValidationError("EPUB (.epub) သို့မဟုတ် Digital PDF (.pdf) ဖိုင်ပဲ တင်လို့ရပါမယ်။");
}

function defaultContentTypeForFormat(format: BookFormat): string {
  return format === "pdf" ? "application/pdf" : "application/epub+zip";
}

function computeNextUntranslated(
  chapterList: ChapterSummary[],
  currentChapter: number
): number | null {
  const ordered = [...chapterList].sort((a, b) => a.chapterIndex - b.chapterIndex);
  const unfinished = ordered.filter(
    (c) => c.status === "unread" || c.status === "in_progress"
  );
  if (unfinished.length === 0) return null;
  const ahead = unfinished.find((c) => c.chapterIndex >= currentChapter);
  return ahead ? ahead.chapterIndex : unfinished[0]!.chapterIndex;
}

function buildGeminiCopyPrompt(
  connectorName: string,
  book: BookRow,
  nextChapter: number | null
): string | null {
  if (book.status === "archived") return null;
  const handle = connectorName.startsWith("@") ? connectorName : `@${connectorName}`;
  const title = book.titleMy || book.title;
  if (book.status === "inbox") {
    return `${handle} "${title}" (book_id: ${book.id}) ကို စတင်ပြင်ဆင်ပြီး အခန်း ၁ ကို မြန်မာဘာသာပြန်ပေးပါ။`;
  }
  if (nextChapter !== null) {
    return `${handle} "${title}" (book_id: ${book.id}) ရဲ့ အခန်း ${nextChapter} ကို မြန်မာဘာသာပြန်ပေးပါ။`;
  }
  return null;
}

export function toBookCardSummary(
  book: BookRow,
  summaries: ChapterSummary[],
  connectorName: string
): BookCardSummary {
  const readySet = new Set(["ready", "read"]);
  const readyChapters = summaries.filter((c) => readySet.has(c.status)).length;
  const readChapters = summaries.filter((c) => c.status === "read").length;
  const inProgressChapters = summaries.filter((c) => c.status === "in_progress").length;
  const skippedChapters = summaries.filter((c) => c.status === "skipped").length;
  const doneCount = summaries.filter((c) =>
    ["ready", "read", "skipped"].includes(c.status)
  ).length;

  const denom = Math.max(1, book.totalChapters);
  const readyPercent = Math.min(100, Math.round((doneCount / denom) * 100));
  const nextUntranslatedChapter = computeNextUntranslated(summaries, book.currentChapter);

  const firstReadable = summaries.find((c) => readySet.has(c.status)) ?? summaries[0] ?? null;
  const targetChapter =
    summaries.find(
      (c) =>
        readySet.has(c.status) &&
        c.chapterIndex > book.lastReadChapter
    )?.chapterIndex ??
    firstReadable?.chapterIndex ??
    null;

  const continueUrl =
    targetChapter !== null ? `/read/${book.id}/${targetChapter}` : null;
  const canArchive =
    book.status !== "archived" &&
    book.totalChapters > 0 &&
    summaries.length >= book.totalChapters &&
    doneCount >= book.totalChapters;

  const displayTitle = book.titleMy?.trim() || book.title;

  return {
    bookId: book.id,
    title: book.title,
    titleMy: book.titleMy,
    displayTitle,
    author: book.author,
    description: book.description,
    format: book.format,
    coverUrl: book.coverBlobKey ? `/api/assets/${book.id}/cover.webp` : null,
    coverLetter: firstGraphemeCluster(displayTitle),
    coverPalette: book.coverPalette,
    register: book.register,
    status: book.status,
    hasRawSource: Boolean(book.sourceBlobKey),
    sourceSizeBytes: book.sourceSizeBytes,
    totalChapters: book.totalChapters,
    totalWords: book.totalWords,
    readyChapters,
    readChapters,
    inProgressChapters,
    skippedChapters,
    readyPercent,
    currentChapter: book.currentChapter,
    lastReadChapter: book.lastReadChapter,
    nextUntranslatedChapter,
    continueUrl,
    bookUrl: `/book/${book.id}`,
    canArchive,
    copyPrompt: buildGeminiCopyPrompt(connectorName, book, nextUntranslatedChapter),
    updatedAt: book.updatedAt.toISOString(),
  };
}

export class BookService {
  private readonly db: AppDb;
  private readonly blobs: BlobStore;
  private readonly cfg: AppConfig;
  private readonly limits: FreeTierLimits;

  constructor(options: {
    db: AppDb;
    blobs?: BlobStore;
    cfg?: AppConfig;
    limits?: FreeTierLimits;
  }) {
    this.db = options.db;
    this.cfg = options.cfg ?? getConfig();
    this.blobs = options.blobs ?? getBlobStore(this.cfg);
    this.limits = options.limits ?? FREE_TIER_LIMITS;
  }

  async shelfStatus(
    ownerEmail: string,
    statusFilter = "all"
  ): Promise<{
    books: BookCardSummary[];
    quota: QuotaStatus;
  }> {
    const [bookRows, quota] = await Promise.all([
      listBooksForOwner(this.db, ownerEmail, statusFilter),
      computeQuotaStatus(this.db, ownerEmail, this.limits),
    ]);

    const byBook = await chapterSummariesByBook(
      this.db,
      bookRows.map((b) => b.id)
    );

    return {
      books: bookRows.map((b) =>
        toBookCardSummary(b, byBook.get(b.id) ?? [], this.cfg.mcpConnectorName)
      ),
      quota,
    };
  }

  async getBookDetail(
    ownerEmail: string,
    bookId: string
  ): Promise<{
    book: BookCardSummary;
    chapters: ChapterSummary[];
    glossary: GlossaryTermRow[];
    quota: QuotaStatus;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    const [summaries, glossary, quota] = await Promise.all([
      listChapterSummaries(this.db, book.id),
      listGlossaryTerms(this.db, book.id),
      computeQuotaStatus(this.db, ownerEmail, this.limits),
    ]);

    return {
      book: toBookCardSummary(book, summaries, this.cfg.mcpConnectorName),
      chapters: summaries,
      glossary,
      quota,
    };
  }

  async presignUpload(
    ownerEmail: string,
    input: {
      filename: string;
      sizeBytes: number;
      contentType?: string;
    }
  ): Promise<{
    bookId: string;
    blobKey: string;
    format: BookFormat;
    upload: PresignedUpload;
    completeUrl: string;
  }> {
    const format = inferFormatFromFilename(input.filename);
    const sizeBytes = Number(input.sizeBytes);
    await assertUploadAllowed(this.db, ownerEmail, sizeBytes, this.limits);

    const bookId = makeShortId();
    const blobKey = `source/${bookId}/source.${format}`;
    const contentType =
      input.contentType?.trim() || defaultContentTypeForFormat(format);

    const upload = await this.blobs.presignUpload(
      this.cfg.uploadsBucket,
      blobKey,
      contentType,
      sizeBytes
    );

    await createPendingUpload(this.db, {
      id: bookId,
      ownerEmail,
      blobKey,
      format,
      expectedBytes: sizeBytes,
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    });

    return {
      bookId,
      blobKey,
      format,
      upload,
      completeUrl: "/api/uploads/complete",
    };
  }

  async completeUpload(
    ownerEmail: string,
    input: {
      bookId: string;
      blobKey: string;
      filename?: string;
      register?: BookRegister;
    }
  ): Promise<{
    book: BookCardSummary;
    bookUrl: string;
    alreadyCompleted: boolean;
  }> {
    const email = ownerEmail.trim().toLowerCase();
    const bookId = input.bookId.trim();
    const blobKey = input.blobKey.trim();

    if (!bookId || !blobKey) {
      throw new ValidationError("bookId and blobKey are required.");
    }
    if (!blobKey.startsWith(`source/${bookId}/`)) {
      throw new UploadError("Invalid blobKey for this bookId.");
    }

    // IDEMPOTENCY CHECK BEFORE downloading or entering cleanup-on-failure!
    const existing = await getBookById(this.db, bookId);
    if (existing) {
      if (existing.ownerEmail === email && existing.sourceBlobKey === blobKey) {
        const summaries = await listChapterSummaries(this.db, existing.id);
        return {
          book: toBookCardSummary(existing, summaries, this.cfg.mcpConnectorName),
          bookUrl: `/book/${existing.id}`,
          alreadyCompleted: true,
        };
      }
      throw new ConflictError("This book upload has already been completed.");
    }

    const format: BookFormat = blobKey.toLowerCase().endsWith(".pdf")
      ? "pdf"
      : input.filename
        ? inferFormatFromFilename(input.filename)
        : "epub";

    let actualSize = 0;
    let rawBytes: Buffer;
    try {
      actualSize = await this.blobs.headSize(this.cfg.uploadsBucket, blobKey);
      await assertUploadAllowed(this.db, email, actualSize, this.limits);
      rawBytes = await this.blobs.getBytes(this.cfg.uploadsBucket, blobKey);
    } catch (error) {
      // Safe cleanup ONLY when no committed book owns blobKey
      await this.bestEffortDeletePending(bookId, this.cfg.uploadsBucket, blobKey);
      throw error;
    }

    let parsed: ParsedBookInspect;
    try {
      parsed =
        format === "pdf"
          ? await inspectPdf(rawBytes, input.filename ?? "Uploaded PDF")
          : await inspectEpub(rawBytes);
      if (parsed.chapters.length === 0) {
        throw new UploadError(
          "ဒီဖိုင်ထဲမှာ ဖတ်လို့ရတဲ့ အခန်းစာသား မတွေ့ပါဘူး (DRM-free EPUB သို့မဟုတ် Digital PDF တင်ပေးပါ)။"
        );
      }
    } catch (error) {
      await this.bestEffortDeletePending(bookId, this.cfg.uploadsBucket, blobKey);
      if (error instanceof UploadError) throw error;
      throw new UploadError(
        `ဖိုင်ဖတ်ရာတွင် အခက်အခဲရှိနေပါသည်: ${
          error instanceof Error ? error.message : String(error)
        }`
      );
    }

    let coverBlobKey: string | null = null;
    let coverAsset:
      | {
          id: string;
          filename: string;
          blobKey: string;
          contentType: string;
          sizeBytes: number;
        }
      | null = null;

    if (parsed.coverImage) {
      coverBlobKey = `books/${bookId}/${parsed.coverImage.filename}`;
      await this.blobs.putBytes(
        this.cfg.mediaBucket,
        coverBlobKey,
        parsed.coverImage.buffer,
        parsed.coverImage.contentType
      );
      coverAsset = {
        id: makeShortId(),
        filename: parsed.coverImage.filename,
        blobKey: coverBlobKey,
        contentType: parsed.coverImage.contentType,
        sizeBytes: parsed.coverImage.buffer.byteLength,
      };
    }

    try {
      const created = await createBookWithChapters(this.db, {
        id: bookId,
        ownerEmail: email,
        title: parsed.title,
        author: parsed.author,
        description: parsed.description,
        format,
        coverBlobKey,
        coverPalette: parsed.coverPalette,
        sourceBlobKey: blobKey,
        sourceSizeBytes: actualSize,
        register: input.register ?? "modern",
        status: "inbox",
        totalChapters: parsed.totalChapters,
        totalWords: parsed.totalWords,
        coverAsset,
        chapters: parsed.chapters.map((ch) => ({
          id: makeShortId(),
          chapterIndex: ch.index,
          titleEn: ch.title,
          locator: ch.locator,
          startPage: ch.startPage,
          endPage: ch.endPage,
          wordCountEn: ch.wordCount,
        })),
      });

      const summaries = await listChapterSummaries(this.db, created.id);
      return {
        book: toBookCardSummary(created, summaries, this.cfg.mcpConnectorName),
        bookUrl: `/book/${created.id}`,
        alreadyCompleted: false,
      };
    } catch (error) {
      // Handle concurrent duplicate completion gracefully without deleting the live S3 blob!
      const raced = await getBookById(this.db, bookId);
      if (raced && raced.ownerEmail === email && raced.sourceBlobKey === blobKey) {
        const summaries = await listChapterSummaries(this.db, raced.id);
        return {
          book: toBookCardSummary(raced, summaries, this.cfg.mcpConnectorName),
          bookUrl: `/book/${raced.id}`,
          alreadyCompleted: true,
        };
      }
      if (coverBlobKey) {
        await this.blobs.delete(this.cfg.mediaBucket, coverBlobKey).catch(() => {});
      }
      await this.bestEffortDeletePending(bookId, this.cfg.uploadsBucket, blobKey);
      throw error;
    }
  }

  private async bestEffortDeletePending(
    bookId: string,
    bucket: string,
    blobKey: string
  ): Promise<void> {
    await deletePendingUpload(this.db, bookId).catch(() => {});
    await this.blobs.delete(bucket, blobKey).catch(() => {});
  }

  async startBook(
    ownerEmail: string,
    input: {
      bookId: string;
      register?: BookRegister;
      titleMy?: string | null;
    }
  ): Promise<{
    book: BookCardSummary;
    chapters: ChapterSummary[];
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);
    const desiredRegister =
      book.status === "inbox" && input.register ? input.register : book.register;
    const cleanedTitleMy = input.titleMy?.trim()
      ? cleanBurmeseMarkdown(input.titleMy.trim(), { register: desiredRegister }).cleanedText
      : book.titleMy;

    const nextStatus = book.status === "inbox" ? "reading" : book.status;

    await this.db
      .update(books)
      .set({
        register: desiredRegister,
        titleMy: cleanedTitleMy,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(books.id, book.id));

    const updatedBook = await requireBookForOwner(this.db, ownerEmail, book.id);
    const summaries = await listChapterSummaries(this.db, book.id);
    return {
      book: toBookCardSummary(updatedBook, summaries, this.cfg.mcpConnectorName),
      chapters: summaries,
    };
  }

  private async extractChapterFromSource(
    book: BookRow,
    chapter: ChapterRow,
    extractImages: boolean
  ): Promise<{ blocks: string[]; sourceMd: string }> {
    if (!book.sourceBlobKey) {
      throw new InvalidStateError(
        "Raw book file has already been pruned. Only translated/cached chapters remain."
      );
    }

    const rawBytes = await this.blobs.getBytes(
      this.cfg.uploadsBucket,
      book.sourceBlobKey
    );

    const extracted =
      book.format === "pdf"
        ? await extractPdfChapter({
            buffer: rawBytes,
            startPage: chapter.startPage ?? 1,
            endPage: chapter.endPage ?? 1,
            titleHint: chapter.titleEn,
          })
        : await extractEpubChapter({
            buffer: rawBytes,
            locator: chapter.locator ?? "",
            chapterIndex: chapter.chapterIndex,
            extractImages,
          });

    if (extractImages && extracted.assets.length > 0) {
      for (const asset of extracted.assets) {
        const assetKey = `books/${book.id}/${asset.filename}`;
        await this.blobs.putBytes(
          this.cfg.mediaBucket,
          assetKey,
          asset.buffer,
          asset.contentType
        );
        await upsertAssetIdempotent(this.db, {
          id: makeShortId(),
          bookId: book.id,
          chapterIndex: chapter.chapterIndex,
          filename: asset.filename,
          blobKey: assetKey,
          contentType: asset.contentType,
          sizeBytes: asset.sizeBytes,
        });
      }
    }

    const sourceMd = extracted.blocks.join("\n\n");
    return { blocks: extracted.blocks, sourceMd };
  }

  async getOriginalChapter(
    ownerEmail: string,
    bookId: string,
    chapterIndex: number
  ): Promise<{
    book: BookRow;
    chapter: ChapterRow;
    sourceMd: string;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    const chapter = await requireChapter(this.db, book.id, chapterIndex);

    if (chapter.sourceMd) {
      return {
        book,
        chapter,
        sourceMd: rewriteAssetLinks(chapter.sourceMd, book.id),
      };
    }

    const { sourceMd } = await this.extractChapterFromSource(book, chapter, true);
    await this.db
      .update(chapters)
      .set({ sourceMd, updatedAt: new Date() })
      .where(eq(chapters.id, chapter.id));

    const refreshed = await requireChapter(this.db, book.id, chapterIndex);
    return {
      book,
      chapter: refreshed,
      sourceMd: rewriteAssetLinks(sourceMd, book.id),
    };
  }

  async getChunkPacket(
    ownerEmail: string,
    input: {
      bookId: string;
      chapterIndex: number;
      chunkIndex?: number;
      chunkWordTarget?: number;
    }
  ): Promise<{
    bookId: string;
    chapterIndex: number;
    chapterTitle: string;
    register: BookRegister;
    chunkIndex: number;
    totalChunks: number;
    allVerified: boolean;
    sourceMd: string | null;
    activeGlossary: Array<{ en: string; my: string; notes: string }>;
    previousContextTail: string | null;
    imageInstructions: string;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);
    const chapter = await requireChapter(this.db, book.id, input.chapterIndex);

    const existingCount = await countChunksForChapter(this.db, chapter.id);
    if (existingCount === 0) {
      const extracted = await this.extractChapterFromSource(book, chapter, true);
      const chunkLists = chunkBlocks(
        extracted.blocks,
        input.chunkWordTarget ?? DEFAULT_CHUNK_WORD_TARGET
      );
      await insertChunksIdempotent(
        this.db,
        chunkLists.map((cBlocks, idx) => ({
          id: makeShortId(),
          chapterId: chapter.id,
          chunkIndex: idx + 1,
          sourceMd: cBlocks.join("\n\n"),
        }))
      );

      await this.db
        .update(chapters)
        .set({
          totalChunks: chunkLists.length,
          sourceMd: chapter.sourceMd ?? extracted.sourceMd,
          status: chapter.status === "unread" ? "in_progress" : chapter.status,
          updatedAt: new Date(),
        })
        .where(eq(chapters.id, chapter.id));

      if (book.status === "inbox") {
        await this.db
          .update(books)
          .set({ status: "reading", updatedAt: new Date() })
          .where(eq(books.id, book.id));
      }
    }

    const allChunks = await listChunksForChapter(this.db, chapter.id);
    const totalChunks = allChunks.length;

    let target: ChunkRow | undefined;
    if (input.chunkIndex !== undefined) {
      target = allChunks.find((c) => c.chunkIndex === input.chunkIndex);
      if (!target) {
        throw new NotFoundError(
          `Chunk ${input.chunkIndex} not found in chapter ${input.chapterIndex}`
        );
      }
    } else {
      target = allChunks.find((c) => c.status !== "verified");
    }

    if (!target) {
      return {
        bookId: book.id,
        chapterIndex: chapter.chapterIndex,
        chapterTitle: chapter.titleMy || chapter.titleEn,
        register: book.register,
        chunkIndex: totalChunks,
        totalChunks,
        allVerified: true,
        sourceMd: null,
        activeGlossary: [],
        previousContextTail: null,
        imageInstructions: "All chunks in this chapter are verified. Call finish_chapter.",
      };
    }

    // Verified-only continuity context tail (never leak unverified/needs_polish prose!)
    let previousContextTail: string | null = null;
    if (target.chunkIndex > 1) {
      const prev = allChunks.find((c) => c.chunkIndex === target.chunkIndex - 1);
      if (prev && prev.status === "verified" && prev.translatedMd) {
        previousContextTail = prev.translatedMd.slice(-600);
      }
    }

    const glossaryAll = await listGlossaryTerms(this.db, book.id);
    const activeGlossary = filterGlossaryForText(
      glossaryAll.map((g) => ({ en: g.enTerm, my: g.myTerm, notes: g.notes })),
      target.sourceMd
    ).map((g) => ({
      en: g.en,
      my: g.my,
      notes: g.notes ?? "",
    }));

    return {
      bookId: book.id,
      chapterIndex: chapter.chapterIndex,
      chapterTitle: chapter.titleMy || chapter.titleEn,
      register: book.register,
      chunkIndex: target.chunkIndex,
      totalChunks,
      allVerified: false,
      sourceMd: target.sourceMd,
      activeGlossary,
      previousContextTail,
      imageInstructions:
        "Preserve every `![alt](assets/ch_XX_img_YY.webp)` image link and `<!-- IMAGE: ... -->` comment verbatim; translate surrounding captions naturally.",
    };
  }

  async saveAndVerifyChunk(
    ownerEmail: string,
    input: {
      bookId: string;
      chapterIndex: number;
      chunkIndex: number;
      burmeseMd: string;
      newGlossaryTerms?: Array<{ en: string; my: string; notes?: string }>;
      reopen?: boolean;
      includeNextPacket?: boolean;
    }
  ): Promise<{
    bookId: string;
    chapterIndex: number;
    chunkIndex: number;
    totalChunks: number;
    passedGate: boolean;
    status: string;
    fluencyScore: number;
    hardFails: FluencyGateEvaluation["hardFails"];
    warnings: FluencyGateEvaluation["warnings"];
    fixes: Record<string, number>;
    nextChunkIndex: number | null;
    nextChunkPacket?: Awaited<ReturnType<BookService["getChunkPacket"]>> | null;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);
    const chapter = await requireChapter(this.db, book.id, input.chapterIndex);

    if ((chapter.status === "ready" || chapter.status === "read") && !input.reopen) {
      throw new InvalidStateError(
        `Chapter ${input.chapterIndex} is already finished (${chapter.status}). Pass reopen: true to revise or polish a chunk.`
      );
    }

    const chunk = await getChunk(this.db, chapter.id, input.chunkIndex);
    if (!chunk) {
      throw new NotFoundError(
        `Chunk ${input.chunkIndex} not found in chapter ${input.chapterIndex}. Call get_chunk_packet first.`
      );
    }

    if (input.newGlossaryTerms?.length) {
      for (const term of input.newGlossaryTerms) {
        const en = term.en.trim();
        const my = term.my.trim();
        if (en && my) {
          await upsertGlossaryTerm(this.db, {
            id: makeShortId(),
            bookId: book.id,
            enTerm: en,
            myTerm: my,
            notes: term.notes?.trim() ?? "",
            firstChapter: chapter.chapterIndex,
          });
        }
      }
    }

    const glossaryAll = await listGlossaryTerms(this.db, book.id);

    // Deterministic Burmese QA runs OUTSIDE transaction
    const evaluation = evaluateChunkFluency({
      burmeseMd: input.burmeseMd,
      sourceMd: chunk.sourceMd,
      register: book.register,
      glossaryEntries: glossaryAll.map((g) => ({
        en: g.enTerm,
        my: g.myTerm,
        notes: g.notes,
      })),
    });

    const newChunkStatus = evaluation.passedGate ? "verified" : "needs_polish";

    await this.db
      .update(chunks)
      .set({
        translatedMd: evaluation.cleanedText,
        fluencyScore: evaluation.fluencyScore,
        qaReportJson: {
          hardFails: evaluation.hardFails,
          warnings: evaluation.warnings,
          fixes: evaluation.fixes,
        },
        status: newChunkStatus,
        updatedAt: new Date(),
      })
      .where(eq(chunks.id, chunk.id));

    if (input.reopen && (chapter.status === "ready" || chapter.status === "read")) {
      // Mark chapter in_progress during reopen polish; finishChapter restores 'read' if already read
      if (chapter.status === "ready") {
        await this.db
          .update(chapters)
          .set({ status: "in_progress", updatedAt: new Date() })
          .where(eq(chapters.id, chapter.id));
      }
    } else if (chapter.status === "unread") {
      await this.db
        .update(chapters)
        .set({ status: "in_progress", updatedAt: new Date() })
        .where(eq(chapters.id, chapter.id));
    }

    const allChunks = await listChunksForChapter(this.db, chapter.id);
    const nextUnverified = allChunks.find((c) => c.status !== "verified") ?? null;

    let nextChunkPacket: Awaited<ReturnType<BookService["getChunkPacket"]>> | null =
      undefined as unknown as null;

    if (input.includeNextPacket && evaluation.passedGate && nextUnverified) {
      nextChunkPacket = await this.getChunkPacket(ownerEmail, {
        bookId: book.id,
        chapterIndex: chapter.chapterIndex,
        chunkIndex: nextUnverified.chunkIndex,
      });
    }

    return {
      bookId: book.id,
      chapterIndex: chapter.chapterIndex,
      chunkIndex: chunk.chunkIndex,
      totalChunks: allChunks.length,
      passedGate: evaluation.passedGate,
      status: newChunkStatus,
      fluencyScore: evaluation.fluencyScore,
      hardFails: evaluation.hardFails,
      warnings: evaluation.warnings,
      fixes: evaluation.fixes,
      nextChunkIndex: nextUnverified?.chunkIndex ?? null,
      ...(input.includeNextPacket ? { nextChunkPacket: nextChunkPacket ?? null } : {}),
    };
  }

  async finishChapter(
    ownerEmail: string,
    input: {
      bookId: string;
      chapterIndex: number;
      titleMy: string;
      recapMy: string;
      takeawaysMy: string[];
    }
  ): Promise<{
    bookId: string;
    chapterIndex: number;
    titleMy: string;
    status: string;
    readingMinutes: number;
    wordCountMy: number;
    readerUrl: string;
    nextUntranslatedChapter: number | null;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);
    const chapter = await requireChapter(this.db, book.id, input.chapterIndex);

    const rawTitle = input.titleMy.trim();
    const rawRecap = input.recapMy.trim();
    const rawTakeaways = input.takeawaysMy.map((t) => t.trim()).filter(Boolean);

    if (!rawTitle || !rawRecap || rawTakeaways.length !== 3) {
      throw new ValidationError(
        "finish_chapter requires non-empty titleMy, recapMy, and exactly 3 takeawaysMy."
      );
    }

    const allChunks = await listChunksForChapter(this.db, chapter.id);
    if (allChunks.length === 0) {
      throw new InvalidStateError("No chunks found for this chapter.");
    }
    const incomplete = allChunks.filter(
      (c) => c.status !== "verified" || !c.translatedMd
    );
    if (incomplete.length > 0) {
      throw new InvalidStateError(
        `Cannot finish chapter: chunk(s) ${incomplete
          .map((c) => c.chunkIndex)
          .join(", ")} are not verified.`
      );
    }

    // Validate & clean Burmese metadata against Zawgyi / orthography defects
    const titleClean = cleanBurmeseMarkdown(rawTitle, { register: book.register });
    const recapClean = cleanBurmeseMarkdown(rawRecap, { register: book.register });
    const takeawaysCleaned = rawTakeaways.map((t) =>
      cleanBurmeseMarkdown(t, { register: book.register })
    );
    const metaHardFails = [
      ...titleClean.hardFails,
      ...recapClean.hardFails,
      ...takeawaysCleaned.flatMap((x) => x.hardFails),
    ];
    if (metaHardFails.length > 0) {
      throw new ValidationError(
        `Metadata contains Zawgyi/orthography errors: ${metaHardFails
          .map((f) => f.detail)
          .join("; ")}`
      );
    }

    const stitched = allChunks
      .map((c) => c.translatedMd ?? "")
      .join("\n\n")
      .trim();
    const rewritten = rewriteAssetLinks(stitched, book.id);
    const counts = countMyanmarAndLatin(rewritten);
    const finalStatus =
      chapter.status === "read" || book.lastReadChapter >= chapter.chapterIndex
        ? "read"
        : "ready";

    await this.db
      .update(chapters)
      .set({
        titleMy: titleClean.cleanedText,
        recapMy: recapClean.cleanedText,
        takeawaysJson: takeawaysCleaned.map((t) => t.cleanedText),
        translatedMd: rewritten,
        wordCountMy: counts.myanmarChars,
        readingMinutes: counts.readingMinutes,
        status: finalStatus,
        updatedAt: new Date(),
      })
      .where(eq(chapters.id, chapter.id));

    const summaries = await listChapterSummaries(this.db, book.id);
    const nextUntranslated = computeNextUntranslated(summaries, book.currentChapter);
    const monotonicCurrent = Math.max(
      book.currentChapter,
      nextUntranslated ?? chapter.chapterIndex
    );

    await this.db
      .update(books)
      .set({
        status: book.status === "inbox" ? "reading" : book.status,
        currentChapter: monotonicCurrent,
        updatedAt: new Date(),
      })
      .where(eq(books.id, book.id));

    return {
      bookId: book.id,
      chapterIndex: chapter.chapterIndex,
      titleMy: titleClean.cleanedText,
      status: finalStatus,
      readingMinutes: counts.readingMinutes,
      wordCountMy: counts.myanmarChars,
      readerUrl: `${this.cfg.publicBaseUrl}/read/${book.id}/${chapter.chapterIndex}`,
      nextUntranslatedChapter: nextUntranslated,
    };
  }

  async skipChapter(
    ownerEmail: string,
    input: {
      bookId: string;
      chapterIndex: number;
      titleMy: string;
      recapMy: string;
      takeawaysMy: string[];
    }
  ): Promise<{
    bookId: string;
    chapterIndex: number;
    status: "skipped";
    nextUntranslatedChapter: number | null;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);
    const chapter = await requireChapter(this.db, book.id, input.chapterIndex);

    const titleClean = cleanBurmeseMarkdown(input.titleMy.trim(), {
      register: book.register,
    });
    const recapClean = cleanBurmeseMarkdown(input.recapMy.trim(), {
      register: book.register,
    });
    const takeawaysClean = input.takeawaysMy
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => cleanBurmeseMarkdown(t, { register: book.register }));

    if (!titleClean.cleanedText || !recapClean.cleanedText || takeawaysClean.length !== 3) {
      throw new ValidationError(
        "skip_chapter requires non-empty titleMy, recapMy, and exactly 3 takeawaysMy."
      );
    }

    await this.db
      .update(chapters)
      .set({
        titleMy: titleClean.cleanedText,
        recapMy: recapClean.cleanedText,
        takeawaysJson: takeawaysClean.map((t) => t.cleanedText),
        status: "skipped",
        updatedAt: new Date(),
      })
      .where(eq(chapters.id, chapter.id));

    const summaries = await listChapterSummaries(this.db, book.id);
    const nextUntranslated = computeNextUntranslated(summaries, book.currentChapter);

    await this.db
      .update(books)
      .set({
        status: book.status === "inbox" ? "reading" : book.status,
        currentChapter: Math.max(
          book.currentChapter,
          nextUntranslated ?? chapter.chapterIndex
        ),
        updatedAt: new Date(),
      })
      .where(eq(books.id, book.id));

    return {
      bookId: book.id,
      chapterIndex: chapter.chapterIndex,
      status: "skipped",
      nextUntranslatedChapter: nextUntranslated,
    };
  }

  async manageGlossary(
    ownerEmail: string,
    input: {
      bookId: string;
      action: "list" | "upsert" | "delete";
      terms?: Array<{ en: string; my?: string; notes?: string }>;
    }
  ): Promise<{
    bookId: string;
    action: string;
    terms: Array<{ en: string; my: string; notes: string; firstChapter: number | null }>;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);

    if (input.action === "upsert") {
      if (!input.terms?.length) {
        throw new ValidationError("upsert requires at least one glossary term.");
      }
      for (const t of input.terms) {
        const en = t.en.trim();
        const my = (t.my ?? "").trim();
        if (!en || !my) {
          throw new ValidationError("Each glossary upsert needs non-empty en and my.");
        }
        await upsertGlossaryTerm(this.db, {
          id: makeShortId(),
          bookId: book.id,
          enTerm: en,
          myTerm: my,
          notes: (t.notes ?? "").trim(),
          firstChapter: null,
        });
      }
    } else if (input.action === "delete") {
      if (!input.terms?.length) {
        throw new ValidationError("delete requires at least one en term.");
      }
      for (const t of input.terms) {
        const en = t.en.trim();
        if (en) {
          await deleteGlossaryTerm(this.db, book.id, en);
        }
      }
    }

    const updated = await listGlossaryTerms(this.db, book.id);
    return {
      bookId: book.id,
      action: input.action,
      terms: updated.map((g) => ({
        en: g.enTerm,
        my: g.myTerm,
        notes: g.notes,
        firstChapter: g.firstChapter,
      })),
    };
  }

  async markRead(
    ownerEmail: string,
    bookId: string,
    chapterIndex: number,
    scrollPct?: number
  ): Promise<{
    bookId: string;
    chapterIndex: number;
    lastReadChapter: number;
    lastReadScrollPct: number;
    copyPrompt: string | null;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    const chapter = await requireChapter(this.db, book.id, chapterIndex);

    const clampedScroll =
      scrollPct !== undefined
        ? Math.max(0, Math.min(100, Math.round(scrollPct)))
        : 100;

    await this.db
      .update(chapters)
      .set({
        status: chapter.status === "ready" || chapter.status === "read" ? "read" : chapter.status,
        lastReadScrollPct: clampedScroll,
        updatedAt: new Date(),
      })
      .where(eq(chapters.id, chapter.id));

    const newLastRead = Math.max(book.lastReadChapter, chapter.chapterIndex);
    await this.db
      .update(books)
      .set({
        lastReadChapter: newLastRead,
        updatedAt: new Date(),
      })
      .where(eq(books.id, book.id));

    const summaries = await listChapterSummaries(this.db, book.id);
    const nextUntranslated = computeNextUntranslated(summaries, book.currentChapter);

    return {
      bookId: book.id,
      chapterIndex: chapter.chapterIndex,
      lastReadChapter: newLastRead,
      lastReadScrollPct: clampedScroll,
      copyPrompt: buildGeminiCopyPrompt(this.cfg.mcpConnectorName, book, nextUntranslated),
    };
  }

  async releaseSource(
    ownerEmail: string,
    bookId: string
  ): Promise<{ bookId: string; releasedBytes: number }> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    if (!book.sourceBlobKey) {
      return { bookId: book.id, releasedBytes: 0 };
    }
    const releasedBytes = book.sourceSizeBytes;
    // Strict blob delete BEFORE clearing DB pointer
    await this.blobs.delete(this.cfg.uploadsBucket, book.sourceBlobKey);
    await this.db
      .update(books)
      .set({
        sourceBlobKey: null,
        sourceSizeBytes: 0,
        updatedAt: new Date(),
      })
      .where(eq(books.id, book.id));
    return { bookId: book.id, releasedBytes };
  }

  async archiveBook(
    ownerEmail: string,
    bookId: string
  ): Promise<{ bookId: string; status: "archived" }> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    const summaries = await listChapterSummaries(this.db, book.id);

    if (book.totalChapters <= 0 || summaries.length < book.totalChapters) {
      throw new InvalidStateError("Start and finish every chapter before archiving.");
    }
    const unfinished = summaries.filter(
      (c) => !["ready", "read", "skipped"].includes(c.status)
    );
    if (unfinished.length > 0) {
      throw new InvalidStateError("Start and finish every chapter before archiving.");
    }

    if (book.sourceBlobKey) {
      // Strict delete (never swallow BlobError!)
      await this.blobs.delete(this.cfg.uploadsBucket, book.sourceBlobKey);
    }

    await this.db.transaction(async (tx) => {
      const chIds = summaries.map((s) => s.id);
      if (chIds.length > 0) {
        await tx.delete(chunks).where(inArray(chunks.chapterId, chIds));
      }
      await tx
        .update(books)
        .set({
          sourceBlobKey: null,
          sourceSizeBytes: 0,
          status: "archived",
          updatedAt: new Date(),
        })
        .where(eq(books.id, book.id));
    });

    return { bookId: book.id, status: "archived" };
  }

  async deleteBook(
    ownerEmail: string,
    bookId: string
  ): Promise<{ bookId: string; deletedAssets: number }> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    const bookAssets = await listAssetsForBook(this.db, book.id);

    // Delete S3 source + media blobs FIRST (aborting DB deletion on BlobError so blobs never orphan!)
    if (book.sourceBlobKey) {
      await this.blobs.delete(this.cfg.uploadsBucket, book.sourceBlobKey);
    }
    for (const asset of bookAssets) {
      await this.blobs.delete(this.cfg.mediaBucket, asset.blobKey);
    }

    await this.db.delete(books).where(eq(books.id, book.id));
    return { bookId: book.id, deletedAssets: bookAssets.length };
  }

  async pruneCompletedSources(
    ownerEmail: string
  ): Promise<{
    removedSources: number;
    removedExpiredPending: number;
    freedBytes: number;
  }> {
    const email = ownerEmail.trim().toLowerCase();
    const ownerBooks = await listBooksForOwner(this.db, email, "all");
    const withSource = ownerBooks.filter(
      (b) => b.sourceBlobKey && b.totalChapters > 0
    );
    const byBook = await chapterSummariesByBook(
      this.db,
      withSource.map((b) => b.id)
    );

    let removedSources = 0;
    let freedBytes = 0;

    for (const book of withSource) {
      const summaries = byBook.get(book.id) ?? [];
      const allDone =
        summaries.length >= book.totalChapters &&
        summaries.every((c) => ["ready", "read", "skipped"].includes(c.status));
      if (!allDone || !book.sourceBlobKey) continue;

      try {
        await this.blobs.delete(this.cfg.uploadsBucket, book.sourceBlobKey);
      } catch (err) {
        if (err instanceof BlobError) {
          // Do NOT clear DB sourceBlobKey if S3 delete failed!
          continue;
        }
        throw err;
      }

      freedBytes += book.sourceSizeBytes;
      removedSources += 1;
      await this.db
        .update(books)
        .set({
          sourceBlobKey: null,
          sourceSizeBytes: 0,
          updatedAt: new Date(),
        })
        .where(eq(books.id, book.id));
    }

    // Sweep expired pending_uploads older than 24h
    const expired = await listExpiredPendingUploads(this.db, new Date());
    let removedExpiredPending = 0;
    for (const pend of expired) {
      if (pend.ownerEmail !== email) continue;
      const committed = await getBookById(this.db, pend.id);
      if (committed) {
        await deletePendingUpload(this.db, pend.id);
        continue;
      }
      try {
        await this.blobs.delete(this.cfg.uploadsBucket, pend.blobKey);
        await deletePendingUpload(this.db, pend.id);
        removedExpiredPending += 1;
      } catch {
        // retry next prune if blob delete transiently failed
      }
    }

    return { removedSources, removedExpiredPending, freedBytes };
  }

  async getAssetBytes(
    ownerEmail: string,
    bookId: string,
    filename: string
  ): Promise<{
    bytes: Buffer;
    contentType: string;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    const asset = await getAsset(this.db, book.id, filename);
    if (!asset) {
      throw new NotFoundError(`Asset not found: ${filename}`);
    }
    const bytes = await this.blobs.getBytes(this.cfg.mediaBucket, asset.blobKey);
    return { bytes, contentType: asset.contentType };
  }

  async getReaderChapterData(
    ownerEmail: string,
    bookId: string,
    chapterIndex: number
  ): Promise<{
    book: BookRow;
    chapter: ChapterRow;
    chapters: ChapterSummary[];
    glossary: GlossaryTermRow[];
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    const chapter = await getChapter(this.db, book.id, chapterIndex);
    if (!chapter) {
      throw new NotFoundError(`Chapter ${chapterIndex} not found`);
    }
    const [summaries, glossary] = await Promise.all([
      listChapterSummaries(this.db, book.id),
      listGlossaryTerms(this.db, book.id),
    ]);
    return { book, chapter, chapters: summaries, glossary };
  }
}

export async function getBookService(options?: {
  db?: AppDb;
  blobs?: BlobStore;
  cfg?: AppConfig;
}): Promise<BookService> {
  const { getDb } = await import("@/db");
  const db = options?.db ?? (await getDb());
  return new BookService({ db, blobs: options?.blobs, cfg: options?.cfg });
}
