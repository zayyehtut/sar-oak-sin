import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import type { AppDb } from "@/db";
import {
  chapterSummariesByBook,
  countChunksForChapter,
  countOpenReaderNotesByBook,
  createBookWithChapters,
  createPendingUpload,
  createReaderNote,
  deleteGlossaryTerm,
  deletePendingUpload,
  deleteReaderNote,
  getAsset,
  getBookById,
  getChapter,
  getChunk,
  getReaderNote,
  insertChunksIdempotent,
  listAssetsForBook,
  listBooksForOwner,
  listChapterSummaries,
  listChunksForChapter,
  listExpiredPendingUploads,
  listGlossaryTerms,
  listReaderNotes,
  requireBookForOwner,
  requireChapter,
  resolveReaderNotes,
  upsertAssetIdempotent,
  upsertGlossaryTerm,
  updateReaderNote,
} from "@/db/repository";
import {
  books,
  chapters,
  chunks,
  type BookRow,
  type ChapterRow,
  type ChunkRow,
  type GlossaryTermRow,
  type ReaderNoteRow,
} from "@/db/schema";
import {
  cleanBurmeseMarkdown,
  extractCandidateTerms,
  filterGlossaryForText,
  type GlossaryKind,
} from "@/lib/burmese/cleaner";
import { evaluateChunkFluency, type FluencyGateEvaluation } from "@/lib/burmese/fluency";
import { countMyanmarAndLatin, firstGraphemeCluster } from "@/lib/burmese/reading-time";
import { FREE_TIER_LIMITS, getConfig, type AppConfig, type FreeTierLimits } from "@/lib/config";
import {
  chunkBlocks,
  DEFAULT_CHUNK_WORD_TARGET,
  prepareSourceChunkForLlm,
  rebindChunkImages,
  rewriteAssetLinks,
} from "@/lib/epub/chunker";
import {
  cleanMetadataText,
  extractEpubChapter,
  extractEpubDigest,
  inspectEpub,
  type BookDigestResult,
  type ParsedBookInspect,
} from "@/lib/epub/parser";
import {
  BlobError,
  ConflictError,
  InvalidStateError,
  NotFoundError,
  SarOakError,
  UploadError,
  ValidationError,
} from "@/lib/errors";
import { extractPdfChapter, extractPdfDigest, inspectPdf } from "@/lib/pdf/parser";
import { getBlobStore, type BlobStore, type PresignedUpload } from "@/lib/storage/blobs";
import { assertUploadAllowed, computeQuotaStatus } from "@/lib/storage/quota";
import type {
  BookCardSummary,
  BookFormat,
  BookRegister,
  ChapterSummary,
  GlossaryTermKind,
  QuotaStatus,
  ReaderNoteStatus,
  ReaderNoteType,
} from "@/lib/types";

const CHAPTER_LEASE_KEY = "_chapterLease";

interface ChapterLease {
  token: string;
  chunkIndex: number;
  strictToken: boolean;
  acquiredAt: string;
  expiresAt: string;
}

interface FinishChapterResult {
  bookId: string;
  chapterIndex: number;
  titleMy: string;
  status: string;
  readingMinutes: number;
  wordCountMy: number;
  readerUrl: string;
  nextUntranslatedChapter: number | null;
  resolvedNotesCount?: number;
}

function readActiveLease(
  chunk1: ChunkRow | undefined,
  nowMs: number
): ChapterLease | null {
  const raw = chunk1?.qaReportJson?.[CHAPTER_LEASE_KEY];
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const candidate = raw as Partial<ChapterLease>;
  if (
    typeof candidate.token !== "string" ||
    !candidate.token ||
    typeof candidate.chunkIndex !== "number" ||
    typeof candidate.strictToken !== "boolean" ||
    typeof candidate.acquiredAt !== "string" ||
    typeof candidate.expiresAt !== "string"
  ) {
    return null;
  }
  const expiresMs = Date.parse(candidate.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return null;
  }
  return candidate as ChapterLease;
}

function withLeaseInQaReport(
  existingQa: Record<string, unknown> | null | undefined,
  lease: ChapterLease | null
): Record<string, unknown> | null {
  const next: Record<string, unknown> =
    existingQa && typeof existingQa === "object" ? { ...existingQa } : {};
  if (lease) {
    next[CHAPTER_LEASE_KEY] = lease;
    return next;
  }
  delete next[CHAPTER_LEASE_KEY];
  return Object.keys(next).length > 0 ? next : null;
}

function leaseRemainingSec(lease: ChapterLease, nowMs: number): number {
  return Math.max(1, Math.ceil((Date.parse(lease.expiresAt) - nowMs) / 1000));
}

function mergeGlossaryEntriesForEval(
  existing: GlossaryTermRow[],
  incoming?: Array<{
    en: string;
    my: string;
    kind?: GlossaryTermKind;
    notes?: string;
  }>
): Array<{ en: string; my: string; kind: GlossaryKind; notes: string }> {
  const map = new Map<
    string,
    { en: string; my: string; kind: GlossaryKind; notes: string }
  >();
  for (const g of existing) {
    map.set(g.enTerm.trim().toLowerCase(), {
      en: g.enTerm,
      my: g.myTerm,
      kind: g.kind as GlossaryKind,
      notes: g.notes,
    });
  }
  if (incoming?.length) {
    for (const term of incoming) {
      const en = term.en.trim();
      const my = term.my.trim();
      if (!en || !my) continue;
      const key = en.toLowerCase();
      const prev = map.get(key);
      map.set(key, {
        en,
        my,
        kind: (term.kind ?? prev?.kind ?? "concept") as GlossaryKind,
        notes: term.notes?.trim() ?? prev?.notes ?? "",
      });
    }
  }
  return [...map.values()];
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
  nextChapter: number | null,
  openNotesCount = 0
): string | null {
  if (book.status === "archived") return null;
  const handle = connectorName.startsWith("@") ? connectorName : `@${connectorName}`;
  const title = book.titleMy?.trim() || cleanMetadataText(book.title);
  if (book.status === "inbox" || !book.setupCompleted) {
    return `${handle} "${title}" (book_id: ${book.id}) ကို စာအုပ်တစ်အုပ်လုံး အရင်လေ့လာပြီး Glossary နဲ့ Style Guide ပြင်ဆင်ပေးပါ (Setup stage)။`;
  }
  if (openNotesCount > 0) {
    const chPart =
      nextChapter !== null ? ` အခန်း ${nextChapter} ကို ဆက်လက်ဘာသာပြန်ပေးပါ။` : "";
    return `${handle} "${title}" (book_id: ${book.id}) မှာ စာဖတ်သူမှတ်ချက် ${openNotesCount} ခုရှိနေလို့ အရင်ညှိနှိုင်းပြင်ဆင်ပြီး${chPart}`;
  }
  if (nextChapter !== null) {
    return `${handle} "${title}" (book_id: ${book.id}) ရဲ့ အခန်း ${nextChapter} ကို မြန်မာဘာသာပြန်ပေးပါ။`;
  }
  return null;
}

function toBookCardSummary(
  book: BookRow,
  summaries: ChapterSummary[],
  connectorName: string,
  openNotesCount = 0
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

  const ordered = [...summaries].sort((a, b) => a.chapterIndex - b.chapterIndex);
  const firstReadable = ordered.find((c) => readySet.has(c.status)) ?? ordered[0] ?? null;
  const lastReadMatch = ordered.find(
    (c) => c.chapterIndex === book.lastReadChapter && readySet.has(c.status)
  );
  const latestReadable = [...ordered].reverse().find((c) => readySet.has(c.status)) ?? null;
  const targetChapter =
    ordered.find((c) => c.status === "ready" && c.chapterIndex > book.lastReadChapter)
      ?.chapterIndex ??
    ordered.find((c) => c.status === "ready")?.chapterIndex ??
    lastReadMatch?.chapterIndex ??
    latestReadable?.chapterIndex ??
    firstReadable?.chapterIndex ??
    null;

  const continueUrl =
    targetChapter !== null ? `/read/${book.id}/${targetChapter}` : null;
  const canArchive =
    book.status !== "archived" &&
    book.totalChapters > 0 &&
    summaries.length >= book.totalChapters &&
    doneCount >= book.totalChapters;

  const cleanTitle = cleanMetadataText(book.title);
  const cleanAuthor = cleanMetadataText(book.author);
  const cleanDescription = cleanMetadataText(book.description);
  const displayTitle = book.titleMy?.trim() || cleanTitle;

  return {
    bookId: book.id,
    title: cleanTitle,
    titleMy: book.titleMy,
    displayTitle,
    author: cleanAuthor,
    description: cleanDescription,
    bookSummaryMy: book.bookSummaryMy,
    styleGuideMy: book.styleGuideMy,
    setupCompleted: book.setupCompleted,
    openNotesCount,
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
    continueChapter: targetChapter,
    nextUntranslatedChapter,
    continueUrl,
    bookUrl: `/book/${book.id}`,
    canArchive,
    copyPrompt: buildGeminiCopyPrompt(
      connectorName,
      book,
      nextUntranslatedChapter,
      openNotesCount
    ),
    updatedAt: book.updatedAt.toISOString(),
  };
}

export class BookService {
  private readonly db: AppDb;
  private readonly blobs: BlobStore;
  private readonly cfg: AppConfig;
  private readonly limits: FreeTierLimits;
  private readonly chapterLeaseTtlMs: number;

  constructor(options: {
    db: AppDb;
    blobs?: BlobStore;
    cfg?: AppConfig;
    limits?: FreeTierLimits;
    chapterLeaseTtlMs?: number;
  }) {
    this.db = options.db;
    this.cfg = options.cfg ?? getConfig();
    this.blobs = options.blobs ?? getBlobStore(this.cfg);
    this.limits = options.limits ?? FREE_TIER_LIMITS;
    this.chapterLeaseTtlMs = options.chapterLeaseTtlMs ?? 5 * 60 * 1000;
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

    const bookIds = bookRows.map((b) => b.id);
    const [byBook, openNotesByBook] = await Promise.all([
      chapterSummariesByBook(this.db, bookIds),
      countOpenReaderNotesByBook(this.db, bookIds),
    ]);

    return {
      books: bookRows.map((b) =>
        toBookCardSummary(
          b,
          byBook.get(b.id) ?? [],
          this.cfg.mcpConnectorName,
          openNotesByBook.get(b.id) ?? 0
        )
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
    readerNotes: ReaderNoteRow[];
    quota: QuotaStatus;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    const [summaries, glossary, readerNotes, quota] = await Promise.all([
      listChapterSummaries(this.db, book.id),
      listGlossaryTerms(this.db, book.id),
      listReaderNotes(this.db, book.id, { status: "all" }),
      computeQuotaStatus(this.db, ownerEmail, this.limits),
    ]);
    const openNotesCount = readerNotes.filter((n) => n.status === "open").length;

    return {
      book: toBookCardSummary(book, summaries, this.cfg.mcpConnectorName, openNotesCount),
      chapters: summaries,
      glossary,
      readerNotes,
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
      mode?: "digest" | "configure" | "status";
      register?: BookRegister;
      titleMy?: string | null;
      bookSummaryMy?: string | null;
      styleGuideMy?: string | null;
      setupCompleted?: boolean;
      starterGlossary?: Array<{
        en: string;
        my: string;
        kind?: GlossaryTermKind;
        notes?: string;
      }>;
      skipChapters?: Array<{
        chapterIndex: number;
        reason?: string;
      }>;
      resolveNotes?: Array<{
        id: string;
        resolutionNote?: string;
      }>;
    }
  ): Promise<{
    mode: "digest" | "configure" | "status";
    book: BookCardSummary;
    chapters?: ChapterSummary[];
    digest?: BookDigestResult;
    existingGlossary?: Array<{
      en: string;
      my: string;
      kind: GlossaryTermKind;
      notes: string;
    }>;
    glossary?: GlossaryTermRow[];
    openReaderNotes?: ReaderNoteRow[];
    skippedChapters?: number[];
    glossaryCount?: number;
    resolvedNotesCount?: number;
    needsSetup?: boolean;
    suggestedAction?: string;
    instruction?: string;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);
    const mode = input.mode ?? "status";

    if (mode === "digest") {
      if (!book.sourceBlobKey) {
        throw new InvalidStateError(
          "Raw book file has already been pruned; whole-book digest is unavailable."
        );
      }
      const rawBytes = await this.blobs.getBytes(
        this.cfg.uploadsBucket,
        book.sourceBlobKey
      );
      const digest: BookDigestResult =
        book.format === "pdf"
          ? await extractPdfDigest(rawBytes, cleanMetadataText(book.title))
          : await extractEpubDigest(rawBytes);

      const [summaries, glossary, openNotes] = await Promise.all([
        listChapterSummaries(this.db, book.id),
        listGlossaryTerms(this.db, book.id),
        listReaderNotes(this.db, book.id, { status: "open" }),
      ]);

      return {
        mode: "digest",
        book: toBookCardSummary(
          book,
          summaries,
          this.cfg.mcpConnectorName,
          openNotes.length
        ),
        digest,
        existingGlossary: glossary.map((g) => ({
          en: g.enTerm,
          my: g.myTerm,
          kind: g.kind,
          notes: g.notes,
        })),
        openReaderNotes: openNotes,
        instruction:
          "Read the full chapter outline, excerpts, and candidateTerms above. Identify front/back matter chapters to skip, draft Burmese titleMy, bookSummaryMy, styleGuideMy, and starterGlossary (tag each term kind: concept/person/place/other), then call start_book with mode='configure'.",
      };
    }

    if (mode === "configure") {
      const desiredRegister = input.register ?? book.register;
      const setupCompleted = input.setupCompleted ?? true;
      const cleanedTitleMy = input.titleMy?.trim()
        ? cleanBurmeseMarkdown(input.titleMy.trim(), { register: desiredRegister })
            .cleanedText
        : book.titleMy;
      const nextBookSummaryMy =
        input.bookSummaryMy !== undefined
          ? input.bookSummaryMy?.trim() || null
          : book.bookSummaryMy;
      const nextStyleGuideMy =
        input.styleGuideMy !== undefined
          ? input.styleGuideMy?.trim() || null
          : book.styleGuideMy;
      const nextStatus =
        setupCompleted && book.status === "inbox" ? "reading" : book.status;

      await this.db
        .update(books)
        .set({
          register: desiredRegister,
          titleMy: cleanedTitleMy,
          bookSummaryMy: nextBookSummaryMy,
          styleGuideMy: nextStyleGuideMy,
          setupCompleted,
          status: nextStatus,
          updatedAt: new Date(),
        })
        .where(eq(books.id, book.id));

      for (const term of input.starterGlossary ?? []) {
        const en = term.en.trim();
        const my = term.my.trim();
        if (!en || !my) continue;
        await upsertGlossaryTerm(this.db, {
          id: makeShortId(),
          bookId: book.id,
          enTerm: en,
          myTerm: my,
          kind: term.kind ?? "concept",
          notes: term.notes?.trim() ?? "",
          firstChapter: 0,
        });
      }

      const skippedIndices: number[] = [];
      for (const item of input.skipChapters ?? []) {
        const ch = await getChapter(this.db, book.id, item.chapterIndex);
        if (!ch) continue;
        if (ch.status === "ready" || ch.status === "read") continue;
        await this.db
          .update(chapters)
          .set({
            status: "skipped",
            recapMy:
              item.reason?.trim() ||
              ch.recapMy ||
              "Front/back matter skipped during whole-book setup.",
            updatedAt: new Date(),
          })
          .where(eq(chapters.id, ch.id));
        skippedIndices.push(ch.chapterIndex);
      }

      if (input.resolveNotes?.length) {
        await resolveReaderNotes(this.db, book.id, input.resolveNotes);
      }

      const [updatedBook, summaries, glossary, openNotes] = await Promise.all([
        requireBookForOwner(this.db, ownerEmail, book.id),
        listChapterSummaries(this.db, book.id),
        listGlossaryTerms(this.db, book.id),
        listReaderNotes(this.db, book.id, { status: "open" }),
      ]);

      const nextChapter = computeNextUntranslated(summaries, 1);
      if (nextChapter !== null && nextChapter !== updatedBook.currentChapter) {
        await this.db
          .update(books)
          .set({ currentChapter: nextChapter, updatedAt: new Date() })
          .where(eq(books.id, book.id));
        updatedBook.currentChapter = nextChapter;
      }

      return {
        mode: "configure",
        book: toBookCardSummary(
          updatedBook,
          summaries,
          this.cfg.mcpConnectorName,
          openNotes.length
        ),
        chapters: summaries,
        glossary,
        skippedChapters: skippedIndices,
        glossaryCount: glossary.length,
        resolvedNotesCount: input.resolveNotes?.length ?? 0,
        openReaderNotes: openNotes,
        instruction:
          "Setup saved. PAUSE here and show the user the Burmese title, book summary, style guide, starter glossary, and skipped front/back matter. Wait for user approval or adjustments before calling get_chunk_packet on the first real chapter.",
      };
    }

    const desiredRegister =
      book.status === "inbox" && input.register
        ? input.register
        : input.register ?? book.register;
    const cleanedTitleMy = input.titleMy?.trim()
      ? cleanBurmeseMarkdown(input.titleMy.trim(), { register: desiredRegister })
          .cleanedText
      : book.titleMy;
    const nextBookSummaryMy =
      input.bookSummaryMy !== undefined
        ? input.bookSummaryMy?.trim() || null
        : book.bookSummaryMy;
    const nextStyleGuideMy =
      input.styleGuideMy !== undefined
        ? input.styleGuideMy?.trim() || null
        : book.styleGuideMy;
    const nextSetupCompleted =
      input.setupCompleted !== undefined
        ? input.setupCompleted
        : book.setupCompleted;
    const nextStatus = book.status === "inbox" ? "reading" : book.status;

    await this.db
      .update(books)
      .set({
        register: desiredRegister,
        titleMy: cleanedTitleMy,
        bookSummaryMy: nextBookSummaryMy,
        styleGuideMy: nextStyleGuideMy,
        setupCompleted: nextSetupCompleted,
        status: nextStatus,
        updatedAt: new Date(),
      })
      .where(eq(books.id, book.id));

    const [updatedBook, summaries, glossary, openNotes] = await Promise.all([
      requireBookForOwner(this.db, ownerEmail, book.id),
      listChapterSummaries(this.db, book.id),
      listGlossaryTerms(this.db, book.id),
      listReaderNotes(this.db, book.id, { status: "open" }),
    ]);

    const readyCount = summaries.filter(
      (c) => c.status === "ready" || c.status === "read"
    ).length;
    const needsSetup = !updatedBook.setupCompleted && readyCount === 0;

    return {
      mode: "status",
      book: toBookCardSummary(
        updatedBook,
        summaries,
        this.cfg.mcpConnectorName,
        openNotes.length
      ),
      chapters: summaries,
      glossary,
      openReaderNotes: openNotes,
      needsSetup,
      ...(needsSetup
        ? {
            suggestedAction:
              "This book has not finished whole-book setup yet. Call start_book with mode='digest' to read all chapters and candidate terms, then configure the blueprint before translating.",
          }
        : {}),
    };
  }

  async updateBookSetup(
    ownerEmail: string,
    bookId: string,
    input: {
      titleMy?: string | null;
      register?: BookRegister;
      bookSummaryMy?: string | null;
      styleGuideMy?: string | null;
      setupCompleted?: boolean;
    }
  ): Promise<BookCardSummary> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    const desiredRegister = input.register ?? book.register;
    const nextTitleMy =
      input.titleMy === undefined
        ? book.titleMy
        : input.titleMy?.trim()
          ? cleanBurmeseMarkdown(input.titleMy.trim(), { register: desiredRegister })
              .cleanedText
          : null;
    const nextBookSummaryMy =
      input.bookSummaryMy === undefined
        ? book.bookSummaryMy
        : input.bookSummaryMy?.trim() || null;
    const nextStyleGuideMy =
      input.styleGuideMy === undefined
        ? book.styleGuideMy
        : input.styleGuideMy?.trim() || null;

    await this.db
      .update(books)
      .set({
        register: desiredRegister,
        titleMy: nextTitleMy,
        bookSummaryMy: nextBookSummaryMy,
        styleGuideMy: nextStyleGuideMy,
        setupCompleted:
          input.setupCompleted !== undefined
            ? input.setupCompleted
            : book.setupCompleted,
        updatedAt: new Date(),
      })
      .where(eq(books.id, book.id));

    const [updatedBook, summaries, openNotes] = await Promise.all([
      requireBookForOwner(this.db, ownerEmail, book.id),
      listChapterSummaries(this.db, book.id),
      listReaderNotes(this.db, book.id, { status: "open" }),
    ]);

    return toBookCardSummary(
      updatedBook,
      summaries,
      this.cfg.mcpConnectorName,
      openNotes.length
    );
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
            chapterIndex: chapter.chapterIndex,
            extractImages,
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
      if (book.sourceBlobKey) {
        const refMatches = [...chapter.sourceMd.matchAll(/ch_\d+_img_\d+\.(?:webp|png|jpe?g|gif)/gi)];
        if (refMatches.length > 0) {
          const existingAssets = await listAssetsForBook(this.db, book.id);
          const existingSet = new Set(existingAssets.map((a) => a.filename.toLowerCase()));
          const missingAny = refMatches.some((m) => !existingSet.has(m[0].toLowerCase()));
          if (missingAny) {
            const refreshed = await this.extractChapterFromSource(book, chapter, true);
            await this.db
              .update(chapters)
              .set({ sourceMd: refreshed.sourceMd, updatedAt: new Date() })
              .where(eq(chapters.id, chapter.id));
            return {
              book,
              chapter: { ...chapter, sourceMd: refreshed.sourceMd },
              sourceMd: rewriteAssetLinks(refreshed.sourceMd, book.id),
            };
          }
        }
      }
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

  private sliceSentenceBoundaryTail(text: string, maxChars = 650): string {
    const cleaned = text
      .replace(/^[ \t]*<!--\s*IMAGE:[^\n]*-->[ \t]*(?:\r?\n)?/gm, "")
      .trim();
    if (cleaned.length <= maxChars) return cleaned;
    const tail = cleaned.slice(-maxChars);
    const candidates = [
      tail.indexOf("\n\n"),
      tail.indexOf("။ "),
      tail.indexOf("။\n"),
      tail.indexOf("။"),
      tail.indexOf("\n"),
    ].filter((idx) => idx > 0 && idx < Math.floor(maxChars * 0.6));
    if (candidates.length > 0) {
      const cut = Math.min(...candidates);
      const offset = tail.startsWith("။", cut) ? cut + 1 : cut;
      const sliced = tail.slice(offset).trim();
      if (sliced.length >= 80) return sliced;
    }
    let i = 0;
    while (
      i < tail.length &&
      /[\u102B-\u103E\u1039\u200B\u200C\u200D]/.test(tail[i]!)
    ) {
      i += 1;
    }
    return tail.slice(i).trim();
  }

  async getChunkPacket(
    ownerEmail: string,
    input: {
      bookId: string;
      chapterIndex: number;
      chunkIndex?: number;
      chunkWordTarget?: number;
      lockToken?: string;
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
    images?: Array<{ index: number; token: string; filename: string; alt: string }>;
    activeGlossary: Array<{
      en: string;
      my: string;
      kind: GlossaryTermKind;
      notes: string;
    }>;
    suggestedNewTerms?: Array<{ term: string; count: number }>;
    previousContextTail: string | null;
    bookContext?: {
      titleMy: string | null;
      bookSummaryMy: string | null;
      styleGuideMy: string | null;
      register: BookRegister;
    };
    openReaderNotes: Array<{
      id: string;
      chapterIndex: number;
      noteType: ReaderNoteType;
      selectedText: string;
      comment: string;
    }>;
    imageInstructions?: string;
    lockToken?: string;
  }> {
    return this.getChunkPacketInternal(ownerEmail, input);
  }

  private async getChunkPacketInternal(
    ownerEmail: string,
    input: {
      bookId: string;
      chapterIndex: number;
      chunkIndex?: number;
      chunkWordTarget?: number;
      lockToken?: string;
    },
    opts: { internalAdvance?: boolean } = {}
  ): Promise<{
    bookId: string;
    chapterIndex: number;
    chapterTitle: string;
    register: BookRegister;
    chunkIndex: number;
    totalChunks: number;
    allVerified: boolean;
    sourceMd: string | null;
    images?: Array<{ index: number; token: string; filename: string; alt: string }>;
    activeGlossary: Array<{
      en: string;
      my: string;
      kind: GlossaryTermKind;
      notes: string;
    }>;
    suggestedNewTerms?: Array<{ term: string; count: number }>;
    previousContextTail: string | null;
    bookContext?: {
      titleMy: string | null;
      bookSummaryMy: string | null;
      styleGuideMy: string | null;
      register: BookRegister;
    };
    openReaderNotes: Array<{
      id: string;
      chapterIndex: number;
      noteType: ReaderNoteType;
      selectedText: string;
      comment: string;
    }>;
    imageInstructions?: string;
    lockToken?: string;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);
    const initialChapter = await requireChapter(this.db, book.id, input.chapterIndex);

    const existingCount = await countChunksForChapter(this.db, initialChapter.id);
    const preExtracted =
      existingCount === 0
        ? await this.extractChapterFromSource(book, initialChapter, true)
        : null;

    const txResult = await this.db.transaction(async (tx) => {
      const txDb = tx as unknown as AppDb;
      const [lockedChapter] = await tx
        .select()
        .from(chapters)
        .where(eq(chapters.id, initialChapter.id))
        .for("update");
      if (!lockedChapter) {
        throw new NotFoundError(`Chapter ${input.chapterIndex} not found`);
      }

      const countInTx = await countChunksForChapter(txDb, lockedChapter.id);
      if (countInTx === 0) {
        const extracted =
          preExtracted ??
          (await this.extractChapterFromSource(book, lockedChapter, true));
        const chunkLists = chunkBlocks(
          extracted.blocks,
          input.chunkWordTarget ?? DEFAULT_CHUNK_WORD_TARGET
        );
        await insertChunksIdempotent(
          txDb,
          chunkLists.map((cBlocks, idx) => ({
            id: makeShortId(),
            chapterId: lockedChapter.id,
            chunkIndex: idx + 1,
            sourceMd: cBlocks.join("\n\n"),
          }))
        );

        await tx
          .update(chapters)
          .set({
            totalChunks: chunkLists.length,
            sourceMd: lockedChapter.sourceMd ?? extracted.sourceMd,
            status:
              lockedChapter.status === "unread" ? "in_progress" : lockedChapter.status,
            updatedAt: new Date(),
          })
          .where(eq(chapters.id, lockedChapter.id));

        if (book.status === "inbox") {
          await tx
            .update(books)
            .set({ status: "reading", updatedAt: new Date() })
            .where(eq(books.id, book.id));
        }
      }

      const allChunks = await listChunksForChapter(txDb, lockedChapter.id);

      if (
        input.chunkIndex === undefined &&
        (lockedChapter.status === "ready" || lockedChapter.status === "read")
      ) {
        return {
          kind: "already_finished" as const,
          chapter: lockedChapter,
          allChunks,
          target: undefined as ChunkRow | undefined,
          lockToken: undefined as string | undefined,
        };
      }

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
          kind: "all_verified" as const,
          chapter: lockedChapter,
          allChunks,
          target: undefined as ChunkRow | undefined,
          lockToken: undefined as string | undefined,
        };
      }

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const expiresAt = new Date(nowMs + this.chapterLeaseTtlMs).toISOString();
      const chunk1 = allChunks.find((c) => c.chunkIndex === 1) ?? allChunks[0];
      const activeLease = readActiveLease(chunk1, nowMs);

      let nextLease: ChapterLease;
      if (activeLease) {
        if (input.lockToken && input.lockToken === activeLease.token) {
          nextLease = {
            ...activeLease,
            chunkIndex: target.chunkIndex,
            strictToken: opts.internalAdvance ? activeLease.strictToken : true,
            expiresAt,
          };
        } else if (input.lockToken && input.lockToken !== activeLease.token) {
          throw new SarOakError(
            `Chapter ${input.chapterIndex} is currently locked by another active translation run (lease expires in ${leaseRemainingSec(activeLease, nowMs)}s). Do not start a duplicate translation or modify glossary terms.`,
            409,
            "chapter_locked"
          );
        } else if (
          activeLease.strictToken ||
          activeLease.chunkIndex === target.chunkIndex
        ) {
          throw new SarOakError(
            `Chapter ${input.chapterIndex} is currently locked by another active translation run (lease expires in ${leaseRemainingSec(activeLease, nowMs)}s). Do not start a duplicate translation or modify glossary terms.`,
            409,
            "chapter_locked"
          );
        } else {
          nextLease = {
            ...activeLease,
            chunkIndex: target.chunkIndex,
            expiresAt,
          };
        }
      } else {
        nextLease = {
          token: makeShortId(),
          chunkIndex: target.chunkIndex,
          strictToken: false,
          acquiredAt: nowIso,
          expiresAt,
        };
      }

      if (chunk1) {
        await tx
          .update(chunks)
          .set({
            qaReportJson: withLeaseInQaReport(chunk1.qaReportJson, nextLease),
          })
          .where(eq(chunks.id, chunk1.id));
      }

      return {
        kind: "ok" as const,
        chapter: lockedChapter,
        allChunks,
        target,
        lockToken: nextLease.token,
      };
    });

    const { chapter, allChunks, target } = txResult;
    const totalChunks = allChunks.length;

    const rawOpenNotes = await listReaderNotes(this.db, book.id, { status: "open" });
    rawOpenNotes.sort((a, b) => {
      const aHere = a.chapterIndex === chapter.chapterIndex ? 0 : 1;
      const bHere = b.chapterIndex === chapter.chapterIndex ? 0 : 1;
      return aHere - bHere || a.chapterIndex - b.chapterIndex;
    });
    const openReaderNotes = rawOpenNotes.map((n) => ({
      id: n.id,
      chapterIndex: n.chapterIndex,
      noteType: n.noteType,
      selectedText: n.selectedText,
      comment: n.comment,
    }));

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
        openReaderNotes,
        imageInstructions:
          txResult.kind === "already_finished"
            ? "Chapter is already finished. Do not re-translate unless revising with reopen: true."
            : "All chunks in this chapter are verified. Call finish_chapter.",
      };
    }

    if (existingCount > 0 && book.sourceBlobKey) {
      const refMatches = [
        ...target.sourceMd.matchAll(/ch_\d+_img_\d+\.(?:webp|png|jpe?g|gif)/gi),
      ];
      if (refMatches.length > 0) {
        const existingAssets = await listAssetsForBook(this.db, book.id);
        const existingSet = new Set(existingAssets.map((a) => a.filename.toLowerCase()));
        if (refMatches.some((m) => !existingSet.has(m[0].toLowerCase()))) {
          await this.extractChapterFromSource(book, chapter, true);
        }
      }
    }

    // Verified-only continuity context tail (never leak unverified/needs_polish prose!)
    let previousContextTail: string | null = null;
    if (target.chunkIndex > 1) {
      const prev = allChunks.find((c) => c.chunkIndex === target.chunkIndex - 1);
      if (prev && prev.status === "verified" && prev.translatedMd) {
        previousContextTail = this.sliceSentenceBoundaryTail(prev.translatedMd, 650);
      }
    }

    const prepared = prepareSourceChunkForLlm(target.sourceMd);
    const glossaryAll = await listGlossaryTerms(this.db, book.id);
    const glossaryEntries = glossaryAll.map((g) => ({
      en: g.enTerm,
      my: g.myTerm,
      kind: g.kind as GlossaryKind,
      notes: g.notes,
    }));

    const activeGlossary = filterGlossaryForText(glossaryEntries, target.sourceMd).map(
      (g) => ({
        en: g.en,
        my: g.my,
        kind: (g.kind ?? "concept") as GlossaryTermKind,
        notes: g.notes ?? "",
      })
    );

    const suggestedNewTerms = extractCandidateTerms(
      prepared.promptMd,
      glossaryEntries,
      12
    );

    const includeBookContext =
      target.chunkIndex === 1 &&
      Boolean(book.bookSummaryMy || book.styleGuideMy || !book.setupCompleted);

    return {
      bookId: book.id,
      chapterIndex: chapter.chapterIndex,
      chapterTitle: chapter.titleMy || chapter.titleEn,
      register: book.register,
      chunkIndex: target.chunkIndex,
      totalChunks,
      allVerified: false,
      sourceMd: prepared.promptMd,
      ...(prepared.images.length > 0 ? { images: prepared.images } : {}),
      activeGlossary,
      ...(suggestedNewTerms.length > 0 ? { suggestedNewTerms } : {}),
      previousContextTail,
      ...(includeBookContext
        ? {
            bookContext: {
              titleMy: book.titleMy,
              bookSummaryMy: book.bookSummaryMy,
              styleGuideMy: book.styleGuideMy,
              register: book.register,
            },
          }
        : {}),
      openReaderNotes,
      ...(prepared.images.length > 0
        ? {
            imageInstructions:
              "Keep each [[IMG:N]] marker on its own line in its natural place (optionally [[IMG:N | Burmese caption]]); the server automatically binds each marker to its stored image.",
          }
        : {}),
      ...(txResult.lockToken ? { lockToken: txResult.lockToken } : {}),
    };
  }

  async saveAndVerifyChunk(
    ownerEmail: string,
    input: {
      bookId: string;
      chapterIndex: number;
      chunkIndex: number;
      burmeseMd: string;
      lockToken?: string;
      newGlossaryTerms?: Array<{
        en: string;
        my: string;
        kind?: GlossaryTermKind;
        notes?: string;
      }>;
      resolveNotes?: Array<{ id: string; resolutionNote?: string }>;
      reopen?: boolean;
      includeNextPacket?: boolean;
      finish?: {
        titleMy: string;
        recapMy: string;
        takeawaysMy: string[];
      };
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
    finishedChapter?: FinishChapterResult;
    resolvedNotesCount?: number;
    lockToken?: string;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);
    const chapter = await requireChapter(this.db, book.id, input.chapterIndex);

    const preChunk = await getChunk(this.db, chapter.id, input.chunkIndex);
    if (!preChunk) {
      throw new NotFoundError(
        `Chunk ${input.chunkIndex} not found in chapter ${input.chapterIndex}. Call get_chunk_packet first.`
      );
    }

    // Merge incoming glossary terms in memory for evaluation before acquiring the DB lock.
    // Zero glossary or chunk rows are written if state/lease/anti-overwrite guards reject the call.
    const existingGlossary = await listGlossaryTerms(this.db, book.id);
    const mergedGlossaryEntries = mergeGlossaryEntriesForEval(
      existingGlossary,
      input.newGlossaryTerms
    );

    const reboundMd = rebindChunkImages(input.burmeseMd, preChunk.sourceMd);
    const evaluation = evaluateChunkFluency({
      burmeseMd: reboundMd,
      sourceMd: preChunk.sourceMd,
      register: book.register,
      glossaryEntries: mergedGlossaryEntries,
    });
    const newChunkStatus = evaluation.passedGate ? "verified" : "needs_polish";

    const txResult = await this.db.transaction(async (tx) => {
      const txDb = tx as unknown as AppDb;
      const [lockedChapter] = await tx
        .select()
        .from(chapters)
        .where(eq(chapters.id, chapter.id))
        .for("update");
      if (!lockedChapter) {
        throw new NotFoundError(`Chapter ${input.chapterIndex} not found`);
      }

      const allChunks = await listChunksForChapter(txDb, lockedChapter.id);
      const chunk1 = allChunks.find((c) => c.chunkIndex === 1) ?? allChunks[0];
      const targetChunk = allChunks.find((c) => c.chunkIndex === input.chunkIndex);
      if (!targetChunk) {
        throw new NotFoundError(
          `Chunk ${input.chunkIndex} not found in chapter ${input.chapterIndex}. Call get_chunk_packet first.`
        );
      }

      if (
        (lockedChapter.status === "ready" || lockedChapter.status === "read") &&
        !input.reopen
      ) {
        throw new InvalidStateError(
          `Chapter ${input.chapterIndex} is already finished (${lockedChapter.status}). Pass reopen: true to revise or polish a chunk.`
        );
      }

      const nowMs = Date.now();
      const now = new Date(nowMs);
      const nowIso = now.toISOString();
      const activeLease = readActiveLease(chunk1, nowMs);
      if (activeLease) {
        const wrongToken = Boolean(
          input.lockToken && input.lockToken !== activeLease.token
        );
        const missingStrictToken = !input.lockToken && activeLease.strictToken;
        const jumpingChunkWithoutToken =
          !input.lockToken &&
          !activeLease.strictToken &&
          activeLease.chunkIndex > 0 &&
          activeLease.chunkIndex !== targetChunk.chunkIndex &&
          !input.reopen;
        if (wrongToken || missingStrictToken || jumpingChunkWithoutToken) {
          throw new SarOakError(
            `Chapter ${input.chapterIndex} is currently locked by another active translation run (lease expires in ${leaseRemainingSec(activeLease, nowMs)}s). Refusing chunk write and glossary updates.`,
            409,
            "chapter_locked"
          );
        }
      }

      if (
        targetChunk.status === "verified" &&
        !input.reopen &&
        targetChunk.translatedMd !== evaluation.cleanedText
      ) {
        throw new SarOakError(
          `Chunk ${input.chunkIndex} of chapter ${input.chapterIndex} is already verified. Refusing to overwrite verified prose to prevent mixed-run corruption. Pass reopen: true only to revise.`,
          409,
          "chunk_already_verified"
        );
      }

      if (input.newGlossaryTerms?.length) {
        for (const term of input.newGlossaryTerms) {
          const en = term.en.trim();
          const my = term.my.trim();
          if (en && my) {
            await upsertGlossaryTerm(txDb, {
              id: makeShortId(),
              bookId: book.id,
              enTerm: en,
              myTerm: my,
              kind: term.kind ?? "concept",
              notes: term.notes?.trim() ?? "",
              firstChapter: lockedChapter.chapterIndex,
            });
          }
        }
      }

      const otherUnverified =
        allChunks.find(
          (c) => c.chunkIndex !== targetChunk.chunkIndex && c.status !== "verified"
        ) ?? null;
      const nextUnverified = evaluation.passedGate ? otherUnverified : targetChunk;
      const willFinishInTx = Boolean(
        input.finish && evaluation.passedGate && !otherUnverified
      );
      const leaseToken = activeLease?.token ?? input.lockToken ?? makeShortId();
      const nextStrictToken = Boolean(activeLease?.strictToken || input.lockToken);
      const nextLease: ChapterLease | null = willFinishInTx
        ? null
        : {
            token: leaseToken,
            chunkIndex: !evaluation.passedGate
              ? targetChunk.chunkIndex
              : otherUnverified
                ? input.includeNextPacket
                  ? otherUnverified.chunkIndex
                  : 0
                : 0,
            strictToken: nextStrictToken,
            acquiredAt: activeLease?.acquiredAt ?? nowIso,
            expiresAt: new Date(nowMs + this.chapterLeaseTtlMs).toISOString(),
          };

      const targetQaBase: Record<string, unknown> = {
        hardFails: evaluation.hardFails,
        warnings: evaluation.warnings,
        fixes: evaluation.fixes,
      };
      const targetQa =
        targetChunk.chunkIndex === 1
          ? withLeaseInQaReport(targetQaBase, nextLease)
          : targetQaBase;

      await tx
        .update(chunks)
        .set({
          translatedMd: evaluation.cleanedText,
          fluencyScore: evaluation.fluencyScore,
          qaReportJson: targetQa,
          status: newChunkStatus,
          updatedAt: now,
        })
        .where(eq(chunks.id, targetChunk.id));

      if (targetChunk.chunkIndex !== 1 && chunk1) {
        await tx
          .update(chunks)
          .set({
            qaReportJson: withLeaseInQaReport(chunk1.qaReportJson, nextLease),
          })
          .where(eq(chunks.id, chunk1.id));
      }

      if (
        input.reopen &&
        (lockedChapter.status === "ready" || lockedChapter.status === "read")
      ) {
        if (lockedChapter.status === "ready") {
          await tx
            .update(chapters)
            .set({ status: "in_progress", updatedAt: now })
            .where(eq(chapters.id, lockedChapter.id));
        }
      } else if (lockedChapter.status === "unread") {
        await tx
          .update(chapters)
          .set({ status: "in_progress", updatedAt: now })
          .where(eq(chapters.id, lockedChapter.id));
      }

      let resolvedNotesCount = 0;
      if (input.resolveNotes?.length) {
        resolvedNotesCount = await resolveReaderNotes(
          txDb,
          book.id,
          input.resolveNotes
        );
      }

      const refreshedChunks = allChunks.map((c) => {
        if (c.id === targetChunk.id) {
          return {
            ...c,
            translatedMd: evaluation.cleanedText,
            fluencyScore: evaluation.fluencyScore,
            qaReportJson: targetQa,
            status: newChunkStatus as ChunkRow["status"],
            updatedAt: now,
          };
        }
        if (chunk1 && c.id === chunk1.id) {
          return {
            ...c,
            qaReportJson: withLeaseInQaReport(c.qaReportJson, nextLease),
          };
        }
        return c;
      });

      let finishedChapter: FinishChapterResult | undefined;
      if (willFinishInTx && input.finish) {
        finishedChapter = await this.finishChapterInTx(
          txDb,
          book,
          lockedChapter,
          refreshedChunks,
          {
            titleMy: input.finish.titleMy,
            recapMy: input.finish.recapMy,
            takeawaysMy: input.finish.takeawaysMy,
          }
        );
      }

      return {
        totalChunks: allChunks.length,
        nextUnverified,
        finishedChapter,
        resolvedNotesCount,
        lockToken: willFinishInTx ? undefined : leaseToken,
        usedExplicitToken: nextStrictToken,
      };
    });

    let nextChunkPacket: Awaited<ReturnType<BookService["getChunkPacket"]>> | null =
      undefined as unknown as null;

    if (
      input.includeNextPacket &&
      evaluation.passedGate &&
      txResult.nextUnverified
    ) {
      nextChunkPacket = await this.getChunkPacketInternal(
        ownerEmail,
        {
          bookId: book.id,
          chapterIndex: chapter.chapterIndex,
          chunkIndex: txResult.nextUnverified.chunkIndex,
          lockToken: txResult.lockToken,
        },
        { internalAdvance: !txResult.usedExplicitToken }
      );
    }

    return {
      bookId: book.id,
      chapterIndex: chapter.chapterIndex,
      chunkIndex: preChunk.chunkIndex,
      totalChunks: txResult.totalChunks,
      passedGate: evaluation.passedGate,
      status: newChunkStatus,
      fluencyScore: evaluation.fluencyScore,
      hardFails: evaluation.hardFails,
      warnings: evaluation.warnings,
      fixes: evaluation.fixes,
      nextChunkIndex: txResult.nextUnverified?.chunkIndex ?? null,
      ...(input.includeNextPacket ? { nextChunkPacket: nextChunkPacket ?? null } : {}),
      ...(txResult.finishedChapter ? { finishedChapter: txResult.finishedChapter } : {}),
      ...(txResult.resolvedNotesCount > 0
        ? { resolvedNotesCount: txResult.resolvedNotesCount }
        : {}),
      ...(txResult.lockToken ? { lockToken: txResult.lockToken } : {}),
    };
  }

  private async finishChapterInTx(
    tx: AppDb,
    book: BookRow,
    chapter: ChapterRow,
    allChunks: ChunkRow[],
    input: {
      titleMy: string;
      recapMy: string;
      takeawaysMy: string[];
      resolveNotes?: Array<{ id: string; resolutionNote?: string }>;
    }
  ): Promise<FinishChapterResult> {
    const rawTitle = input.titleMy.trim();
    const rawRecap = input.recapMy.trim();
    const rawTakeaways = input.takeawaysMy.map((t) => t.trim()).filter(Boolean);

    if (!rawTitle || !rawRecap || rawTakeaways.length !== 3) {
      throw new ValidationError(
        "finish_chapter requires non-empty titleMy, recapMy, and exactly 3 takeawaysMy."
      );
    }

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

    const now = new Date();
    await tx
      .update(chapters)
      .set({
        titleMy: titleClean.cleanedText,
        recapMy: recapClean.cleanedText,
        takeawaysJson: takeawaysCleaned.map((t) => t.cleanedText),
        translatedMd: rewritten,
        wordCountMy: counts.myanmarChars,
        readingMinutes: counts.readingMinutes,
        status: finalStatus,
        updatedAt: now,
      })
      .where(eq(chapters.id, chapter.id));

    const chunk1 = allChunks.find((c) => c.chunkIndex === 1) ?? allChunks[0];
    if (chunk1?.qaReportJson && CHAPTER_LEASE_KEY in chunk1.qaReportJson) {
      await tx
        .update(chunks)
        .set({
          qaReportJson: withLeaseInQaReport(chunk1.qaReportJson, null),
        })
        .where(eq(chunks.id, chunk1.id));
    }

    let resolvedNotesCount = 0;
    if (input.resolveNotes?.length) {
      resolvedNotesCount = await resolveReaderNotes(
        tx,
        book.id,
        input.resolveNotes
      );
    }

    const summaries = await listChapterSummaries(tx, book.id);
    const nextUntranslated = computeNextUntranslated(summaries, book.currentChapter);
    const monotonicCurrent = Math.max(
      book.currentChapter,
      nextUntranslated ?? chapter.chapterIndex
    );

    await tx
      .update(books)
      .set({
        status: book.status === "inbox" ? "reading" : book.status,
        currentChapter: monotonicCurrent,
        updatedAt: now,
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
      ...(resolvedNotesCount > 0 ? { resolvedNotesCount } : {}),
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
      lockToken?: string;
      resolveNotes?: Array<{ id: string; resolutionNote?: string }>;
    }
  ): Promise<FinishChapterResult> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);
    const chapter = await requireChapter(this.db, book.id, input.chapterIndex);

    return this.db.transaction(async (tx) => {
      const txDb = tx as unknown as AppDb;
      const [lockedChapter] = await tx
        .select()
        .from(chapters)
        .where(eq(chapters.id, chapter.id))
        .for("update");
      if (!lockedChapter) {
        throw new NotFoundError(`Chapter ${input.chapterIndex} not found`);
      }

      if (lockedChapter.status === "ready" || lockedChapter.status === "read") {
        throw new InvalidStateError(
          `Chapter ${input.chapterIndex} is already finished (${lockedChapter.status}).`
        );
      }

      const allChunks = await listChunksForChapter(txDb, lockedChapter.id);
      const nowMs = Date.now();
      const chunk1 = allChunks.find((c) => c.chunkIndex === 1) ?? allChunks[0];
      const activeLease = readActiveLease(chunk1, nowMs);
      if (activeLease) {
        if (
          (input.lockToken && input.lockToken !== activeLease.token) ||
          (!input.lockToken && activeLease.strictToken)
        ) {
          throw new SarOakError(
            `Chapter ${input.chapterIndex} is currently locked by another active translation run (lease expires in ${leaseRemainingSec(activeLease, nowMs)}s). Refusing finish_chapter.`,
            409,
            "chapter_locked"
          );
        }
      }

      return this.finishChapterInTx(txDb, book, lockedChapter, allChunks, input);
    });
  }

  async skipChapter(
    ownerEmail: string,
    input: {
      bookId: string;
      chapterIndex: number;
      titleMy?: string;
      recapMy?: string;
      takeawaysMy?: string[];
    }
  ): Promise<{
    bookId: string;
    chapterIndex: number;
    status: "skipped";
    nextUntranslatedChapter: number | null;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);
    const chapter = await requireChapter(this.db, book.id, input.chapterIndex);

    const rawTitle =
      input.titleMy?.trim() || chapter.titleMy?.trim() || chapter.titleEn;
    const rawRecap =
      input.recapMy?.trim() ||
      "မူရင်းစာအုပ်၏ အရှေ့ပိုင်း သို့မဟုတ် အနောက်ပိုင်း မှတ်တမ်းအပိုင်းဖြစ်၍ ကျော်လွှားထားပါသည်။";
    const titleClean = cleanBurmeseMarkdown(rawTitle, {
      register: book.register,
    });
    const recapClean = cleanBurmeseMarkdown(rawRecap, {
      register: book.register,
    });
    const takeawaysClean = (input.takeawaysMy ?? [])
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => cleanBurmeseMarkdown(t, { register: book.register }).cleanedText);

    if (!titleClean.cleanedText) {
      throw new ValidationError("skip_chapter could not determine a chapter title.");
    }

    return this.db.transaction(async (tx) => {
      const txDb = tx as unknown as AppDb;
      const [lockedChapter] = await tx
        .select()
        .from(chapters)
        .where(eq(chapters.id, chapter.id))
        .for("update");
      if (!lockedChapter) {
        throw new NotFoundError(`Chapter ${input.chapterIndex} not found`);
      }

      const allChunks = await listChunksForChapter(txDb, lockedChapter.id);
      const chunk1 = allChunks.find((c) => c.chunkIndex === 1) ?? allChunks[0];
      if (chunk1?.qaReportJson && CHAPTER_LEASE_KEY in chunk1.qaReportJson) {
        await tx
          .update(chunks)
          .set({
            qaReportJson: withLeaseInQaReport(chunk1.qaReportJson, null),
          })
          .where(eq(chunks.id, chunk1.id));
      }

      const now = new Date();
      await tx
        .update(chapters)
        .set({
          titleMy: titleClean.cleanedText,
          recapMy: recapClean.cleanedText || rawRecap,
          takeawaysJson: takeawaysClean,
          status: "skipped",
          updatedAt: now,
        })
        .where(eq(chapters.id, lockedChapter.id));

      const summaries = await listChapterSummaries(txDb, book.id);
      const nextUntranslated = computeNextUntranslated(summaries, book.currentChapter);

      await tx
        .update(books)
        .set({
          status: book.status === "inbox" ? "reading" : book.status,
          currentChapter: Math.max(
            book.currentChapter,
            nextUntranslated ?? lockedChapter.chapterIndex
          ),
          updatedAt: now,
        })
        .where(eq(books.id, book.id));

      return {
        bookId: book.id,
        chapterIndex: lockedChapter.chapterIndex,
        status: "skipped",
        nextUntranslatedChapter: nextUntranslated,
      };
    });
  }

  async manageGlossary(
    ownerEmail: string,
    input: {
      bookId: string;
      action: "list" | "upsert" | "delete";
      terms?: Array<{
        en: string;
        my?: string;
        kind?: GlossaryTermKind;
        notes?: string;
      }>;
      styleGuideMy?: string;
      resolveNotes?: Array<{ id: string; resolutionNote?: string }>;
    }
  ): Promise<{
    bookId: string;
    action: string;
    terms: Array<{
      en: string;
      my: string;
      kind: GlossaryTermKind;
      notes: string;
      firstChapter: number | null;
    }>;
    styleGuideMy: string | null;
    resolvedNotesCount?: number;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);

    if (input.action === "upsert") {
      if (!input.terms?.length && !input.styleGuideMy && !input.resolveNotes?.length) {
        throw new ValidationError("upsert requires at least one glossary term.");
      }
      for (const t of input.terms ?? []) {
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
          kind: t.kind ?? "concept",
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

    let nextStyleGuide = book.styleGuideMy;
    if (input.styleGuideMy !== undefined) {
      nextStyleGuide = input.styleGuideMy.trim() || null;
      await this.db
        .update(books)
        .set({ styleGuideMy: nextStyleGuide, updatedAt: new Date() })
        .where(eq(books.id, book.id));
    }

    let resolvedNotesCount = 0;
    if (input.resolveNotes?.length) {
      resolvedNotesCount = await resolveReaderNotes(
        this.db,
        book.id,
        input.resolveNotes
      );
    }

    const updated = await listGlossaryTerms(this.db, book.id);
    return {
      bookId: book.id,
      action: input.action,
      terms: updated.map((g) => ({
        en: g.enTerm,
        my: g.myTerm,
        kind: g.kind,
        notes: g.notes,
        firstChapter: g.firstChapter,
      })),
      styleGuideMy: nextStyleGuide,
      ...(resolvedNotesCount > 0 ? { resolvedNotesCount } : {}),
    };
  }

  async listBookReaderNotes(
    ownerEmail: string,
    bookId: string,
    opts?: { chapterIndex?: number; status?: ReaderNoteStatus | "all" }
  ): Promise<ReaderNoteRow[]> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    return listReaderNotes(this.db, book.id, opts);
  }

  async createBookReaderNote(
    ownerEmail: string,
    input: {
      bookId: string;
      chapterIndex: number;
      selectedText: string;
      contextSnippet?: string;
      noteType: ReaderNoteType;
      comment: string;
    }
  ): Promise<{ note: ReaderNoteRow; copyPrompt: string }> {
    const book = await requireBookForOwner(this.db, ownerEmail, input.bookId);
    const chapter = await requireChapter(this.db, book.id, input.chapterIndex);

    const selectedText = input.selectedText.trim().slice(0, 600);
    const comment = input.comment.trim().slice(0, 2000);
    if (!selectedText || !comment) {
      throw new ValidationError(
        "Highlighted passage and note comment cannot be empty."
      );
    }

    const note = await createReaderNote(this.db, {
      id: makeShortId(),
      bookId: book.id,
      chapterIndex: chapter.chapterIndex,
      selectedText,
      contextSnippet: (input.contextSnippet ?? "").trim().slice(0, 800),
      noteType: input.noteType,
      comment,
    });

    const handle = this.cfg.mcpConnectorName.startsWith("@")
      ? this.cfg.mcpConnectorName
      : `@${this.cfg.mcpConnectorName}`;
    const title = book.titleMy?.trim() || cleanMetadataText(book.title);
    const actionHint =
      input.noteType === "fix"
        ? `အခန်း ${chapter.chapterIndex} ကို reopen လုပ်ပြီး ပြင်ဆင်ပေးပါ`
        : "Glossary/Style Guide ကို ညှိပြီး နောင်အခန်းတွေမှာ အသုံးပြုပေးပါ";
    const copyPrompt = `${handle} "${title}" (book_id: ${book.id}) အခန်း ${chapter.chapterIndex} မှာ စာဖတ်သူမှတ်ချက် (${note.id}): "${selectedText}" -> "${comment}"။ ${actionHint}။`;

    return { note, copyPrompt };
  }

  async updateBookReaderNote(
    ownerEmail: string,
    bookId: string,
    noteId: string,
    input: {
      status?: ReaderNoteStatus;
      noteType?: ReaderNoteType;
      comment?: string;
      resolutionNote?: string;
    }
  ): Promise<ReaderNoteRow> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    const existing = await getReaderNote(this.db, book.id, noteId);
    if (!existing) {
      throw new NotFoundError(`Reader note ${noteId} not found.`);
    }
    const updated = await updateReaderNote(this.db, book.id, noteId, {
      status: input.status,
      noteType: input.noteType,
      comment: input.comment?.trim(),
      resolutionNote: input.resolutionNote?.trim(),
      resolvedAt:
        input.status === "applied"
          ? new Date()
          : input.status === "open"
            ? null
            : undefined,
    });
    if (!updated) {
      throw new NotFoundError(`Reader note ${noteId} not found.`);
    }
    return updated;
  }

  async deleteBookReaderNote(
    ownerEmail: string,
    bookId: string,
    noteId: string
  ): Promise<{ deleted: true; id: string }> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    const ok = await deleteReaderNote(this.db, book.id, noteId);
    if (!ok) {
      throw new NotFoundError(`Reader note ${noteId} not found.`);
    }
    return { deleted: true, id: noteId };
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
        status:
          chapter.status === "ready" || chapter.status === "read"
            ? "read"
            : chapter.status,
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

    const [summaries, openNotesByBook] = await Promise.all([
      listChapterSummaries(this.db, book.id),
      countOpenReaderNotesByBook(this.db, [book.id]),
    ]);
    const nextUntranslated = computeNextUntranslated(summaries, book.currentChapter);

    return {
      bookId: book.id,
      chapterIndex: chapter.chapterIndex,
      lastReadChapter: newLastRead,
      lastReadScrollPct: clampedScroll,
      copyPrompt: buildGeminiCopyPrompt(
        this.cfg.mcpConnectorName,
        book,
        nextUntranslated,
        openNotesByBook.get(book.id) ?? 0
      ),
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
    readerNotes: ReaderNoteRow[];
    bookOpenNotesCount: number;
  }> {
    const book = await requireBookForOwner(this.db, ownerEmail, bookId);
    const chapter = await getChapter(this.db, book.id, chapterIndex);
    if (!chapter) {
      throw new NotFoundError(`Chapter ${chapterIndex} not found`);
    }
    const [summaries, glossary, readerNotes, openByBook] = await Promise.all([
      listChapterSummaries(this.db, book.id),
      listGlossaryTerms(this.db, book.id),
      listReaderNotes(this.db, book.id, {
        chapterIndex: chapter.chapterIndex,
        status: "all",
      }),
      countOpenReaderNotesByBook(this.db, [book.id]),
    ]);
    return {
      book: {
        ...book,
        title: cleanMetadataText(book.title),
        author: cleanMetadataText(book.author),
        description: cleanMetadataText(book.description),
      },
      chapter,
      chapters: summaries,
      glossary,
      readerNotes,
      bookOpenNotesCount: openByBook.get(book.id) ?? 0,
    };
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
