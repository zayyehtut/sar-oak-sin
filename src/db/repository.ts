import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, inArray, lte, sql } from "drizzle-orm";
import { MAX_INVITED_MEMBERS } from "@/lib/config";
import {
  ConflictError,
  NotFoundError,
  SarOakError,
  ValidationError,
} from "@/lib/errors";
import type {
  BookFormat,
  BookRegister,
  BookStatus,
  ChapterSummary,
  ChunkStatus,
  CoverPalette,
  GlossaryTermKind,
  ReaderNoteStatus,
  ReaderNoteType,
} from "@/lib/types";
import type { AppDb } from "./index";
import {
  assets,
  books,
  chapters,
  chunks,
  glossaryTerms,
  invitedMembers,
  pendingUploads,
  readerNotes,
  type AssetRow,
  type BookRow,
  type ChapterRow,
  type ChunkRow,
  type GlossaryTermRow,
  type InvitedMemberRow,
  type PendingUploadRow,
  type ReaderNoteRow,
} from "./schema";

const chapterSummaryColumns = {
  id: chapters.id,
  bookId: chapters.bookId,
  chapterIndex: chapters.chapterIndex,
  titleEn: chapters.titleEn,
  titleMy: chapters.titleMy,
  locator: chapters.locator,
  startPage: chapters.startPage,
  endPage: chapters.endPage,
  wordCountEn: chapters.wordCountEn,
  wordCountMy: chapters.wordCountMy,
  readingMinutes: chapters.readingMinutes,
  status: chapters.status,
  totalChunks: chapters.totalChunks,
  recapMy: chapters.recapMy,
  lastReadScrollPct: chapters.lastReadScrollPct,
  updatedAt: chapters.updatedAt,
};

export async function listBooksForOwner(
  db: AppDb,
  ownerEmail: string,
  statusFilter?: string
): Promise<BookRow[]> {
  const email = ownerEmail.trim().toLowerCase();
  const condition =
    statusFilter && statusFilter !== "all"
      ? and(eq(books.ownerEmail, email), eq(books.status, statusFilter as BookStatus))
      : eq(books.ownerEmail, email);

  return db
    .select()
    .from(books)
    .where(condition)
    .orderBy(desc(books.updatedAt), desc(books.createdAt));
}

async function getBookForOwner(
  db: AppDb,
  ownerEmail: string,
  bookId: string
): Promise<BookRow | null> {
  const [row] = await db
    .select()
    .from(books)
    .where(
      and(eq(books.id, bookId), eq(books.ownerEmail, ownerEmail.trim().toLowerCase()))
    )
    .limit(1);
  return row ?? null;
}

export async function getBookById(db: AppDb, bookId: string): Promise<BookRow | null> {
  const [row] = await db.select().from(books).where(eq(books.id, bookId)).limit(1);
  return row ?? null;
}

export async function requireBookForOwner(
  db: AppDb,
  ownerEmail: string,
  bookId: string
): Promise<BookRow> {
  const row = await getBookForOwner(db, ownerEmail, bookId);
  if (!row) {
    throw new NotFoundError("Book not found");
  }
  return row;
}

export async function createBookWithChapters(
  db: AppDb,
  input: {
    id: string;
    ownerEmail: string;
    title: string;
    author: string;
    description: string;
    format: BookFormat;
    coverBlobKey: string | null;
    coverPalette: CoverPalette;
    sourceBlobKey: string | null;
    sourceSizeBytes: number;
    register: BookRegister;
    status: BookStatus;
    totalChapters: number;
    totalWords: number;
    coverAsset?: {
      id: string;
      filename: string;
      blobKey: string;
      contentType: string;
      sizeBytes: number;
    } | null;
    chapters: Array<{
      id: string;
      chapterIndex: number;
      titleEn: string;
      locator: string | null;
      startPage: number | null;
      endPage: number | null;
      wordCountEn: number;
    }>;
  }
): Promise<BookRow> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const [created] = await tx
      .insert(books)
      .values({
        id: input.id,
        ownerEmail: input.ownerEmail.trim().toLowerCase(),
        title: input.title,
        author: input.author,
        description: input.description,
        format: input.format,
        coverBlobKey: input.coverBlobKey,
        coverPalette: input.coverPalette,
        sourceBlobKey: input.sourceBlobKey,
        sourceSizeBytes: input.sourceSizeBytes,
        register: input.register,
        status: input.status,
        totalChapters: input.totalChapters,
        totalWords: input.totalWords,
        currentChapter: 1,
        lastReadChapter: 0,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    if (input.chapters.length > 0) {
      await tx.insert(chapters).values(
        input.chapters.map((ch) => ({
          id: ch.id,
          bookId: input.id,
          chapterIndex: ch.chapterIndex,
          titleEn: ch.titleEn,
          locator: ch.locator,
          startPage: ch.startPage,
          endPage: ch.endPage,
          wordCountEn: ch.wordCountEn,
          status: "unread" as const,
          updatedAt: now,
        }))
      );
    }

    if (input.coverAsset) {
      await tx.insert(assets).values({
        id: input.coverAsset.id,
        bookId: input.id,
        chapterIndex: 0,
        filename: input.coverAsset.filename,
        blobKey: input.coverAsset.blobKey,
        contentType: input.coverAsset.contentType,
        sizeBytes: input.coverAsset.sizeBytes,
      });
    }

    await tx.delete(pendingUploads).where(eq(pendingUploads.id, input.id));

    if (!created) {
      throw new Error("Failed to insert book row");
    }
    return created;
  });
}

export async function listChapterSummaries(
  db: AppDb,
  bookId: string
): Promise<ChapterSummary[]> {
  return db
    .select(chapterSummaryColumns)
    .from(chapters)
    .where(eq(chapters.bookId, bookId))
    .orderBy(asc(chapters.chapterIndex));
}

export async function chapterSummariesByBook(
  db: AppDb,
  bookIds: string[]
): Promise<Map<string, ChapterSummary[]>> {
  const map = new Map<string, ChapterSummary[]>();
  if (bookIds.length === 0) {
    return map;
  }
  const rows = await db
    .select(chapterSummaryColumns)
    .from(chapters)
    .where(inArray(chapters.bookId, bookIds))
    .orderBy(asc(chapters.chapterIndex));

  for (const row of rows) {
    const existing = map.get(row.bookId);
    if (existing) {
      existing.push(row);
    } else {
      map.set(row.bookId, [row]);
    }
  }
  return map;
}

export async function getChapter(
  db: AppDb,
  bookId: string,
  chapterIndex: number
): Promise<ChapterRow | null> {
  const [row] = await db
    .select()
    .from(chapters)
    .where(and(eq(chapters.bookId, bookId), eq(chapters.chapterIndex, chapterIndex)))
    .limit(1);
  return row ?? null;
}

export async function requireChapter(
  db: AppDb,
  bookId: string,
  chapterIndex: number
): Promise<ChapterRow> {
  const row = await getChapter(db, bookId, chapterIndex);
  if (!row) {
    throw new NotFoundError(`Chapter ${chapterIndex} not found`);
  }
  return row;
}

export async function listChunksForChapter(
  db: AppDb,
  chapterId: string
): Promise<ChunkRow[]> {
  return db
    .select()
    .from(chunks)
    .where(eq(chunks.chapterId, chapterId))
    .orderBy(asc(chunks.chunkIndex));
}

export async function countChunksForChapter(
  db: AppDb,
  chapterId: string
): Promise<number> {
  const [row] = await db
    .select({ cnt: sql<number>`count(*)::int` })
    .from(chunks)
    .where(eq(chunks.chapterId, chapterId));
  return row?.cnt ?? 0;
}

export async function getChunk(
  db: AppDb,
  chapterId: string,
  chunkIndex: number
): Promise<ChunkRow | null> {
  const [row] = await db
    .select()
    .from(chunks)
    .where(and(eq(chunks.chapterId, chapterId), eq(chunks.chunkIndex, chunkIndex)))
    .limit(1);
  return row ?? null;
}

export async function insertChunksIdempotent(
  db: AppDb,
  items: Array<{
    id: string;
    chapterId: string;
    chunkIndex: number;
    sourceMd: string;
  }>
): Promise<void> {
  if (items.length === 0) return;
  const now = new Date();
  await db
    .insert(chunks)
    .values(
      items.map((item) => ({
        id: item.id,
        chapterId: item.chapterId,
        chunkIndex: item.chunkIndex,
        sourceMd: item.sourceMd,
        status: "pending" as ChunkStatus,
        updatedAt: now,
      }))
    )
    .onConflictDoNothing({
      target: [chunks.chapterId, chunks.chunkIndex],
    });
}

export async function listGlossaryTerms(
  db: AppDb,
  bookId: string
): Promise<GlossaryTermRow[]> {
  return db
    .select()
    .from(glossaryTerms)
    .where(eq(glossaryTerms.bookId, bookId))
    .orderBy(asc(glossaryTerms.enTerm));
}

export async function upsertGlossaryTerm(
  db: AppDb,
  input: {
    id: string;
    bookId: string;
    enTerm: string;
    myTerm: string;
    kind?: GlossaryTermKind;
    notes: string;
    firstChapter: number | null;
  }
): Promise<GlossaryTermRow> {
  const now = new Date();
  const [existing] = await db
    .select()
    .from(glossaryTerms)
    .where(
      and(
        eq(glossaryTerms.bookId, input.bookId),
        sql`lower(${glossaryTerms.enTerm}) = lower(${input.enTerm})`
      )
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(glossaryTerms)
      .set({
        enTerm: input.enTerm,
        myTerm: input.myTerm,
        ...(input.kind ? { kind: input.kind } : {}),
        notes: input.notes,
        updatedAt: now,
      })
      .where(eq(glossaryTerms.id, existing.id))
      .returning();
    return updated!;
  }

  const [inserted] = await db
    .insert(glossaryTerms)
    .values({
      id: input.id,
      bookId: input.bookId,
      enTerm: input.enTerm,
      myTerm: input.myTerm,
      kind: input.kind ?? "concept",
      notes: input.notes,
      firstChapter: input.firstChapter,
      updatedAt: now,
    })
    .onConflictDoNothing()
    .returning();
  if (inserted) {
    return inserted;
  }

  const [raced] = await db
    .select()
    .from(glossaryTerms)
    .where(
      and(
        eq(glossaryTerms.bookId, input.bookId),
        sql`lower(${glossaryTerms.enTerm}) = lower(${input.enTerm})`
      )
    )
    .limit(1);
  if (!raced) {
    throw new Error(`Glossary upsert conflict lookup failed for ${input.enTerm}`);
  }
  const [racedUpdated] = await db
    .update(glossaryTerms)
    .set({
      enTerm: input.enTerm,
      myTerm: input.myTerm,
      ...(input.kind ? { kind: input.kind } : {}),
      notes: input.notes,
      updatedAt: now,
    })
    .where(eq(glossaryTerms.id, raced.id))
    .returning();
  return racedUpdated!;
}

export async function deleteGlossaryTerm(
  db: AppDb,
  bookId: string,
  enTerm: string
): Promise<boolean> {
  const deleted = await db
    .delete(glossaryTerms)
    .where(
      and(
        eq(glossaryTerms.bookId, bookId),
        sql`lower(${glossaryTerms.enTerm}) = lower(${enTerm})`
      )
    )
    .returning({ id: glossaryTerms.id });
  return deleted.length > 0;
}

export async function listAssetsForBook(
  db: AppDb,
  bookId: string
): Promise<AssetRow[]> {
  return db.select().from(assets).where(eq(assets.bookId, bookId));
}

export async function getAsset(
  db: AppDb,
  bookId: string,
  filename: string
): Promise<AssetRow | null> {
  const [row] = await db
    .select()
    .from(assets)
    .where(and(eq(assets.bookId, bookId), eq(assets.filename, filename)))
    .limit(1);
  return row ?? null;
}

export async function upsertAssetIdempotent(
  db: AppDb,
  input: {
    id: string;
    bookId: string;
    chapterIndex: number;
    filename: string;
    blobKey: string;
    contentType: string;
    sizeBytes: number;
  }
): Promise<AssetRow> {
  const [inserted] = await db
    .insert(assets)
    .values(input)
    .onConflictDoNothing({
      target: [assets.bookId, assets.filename],
    })
    .returning();
  if (inserted) return inserted;
  const existing = await getAsset(db, input.bookId, input.filename);
  if (!existing) {
    throw new Error(`Asset conflict lookup failed for ${input.filename}`);
  }
  return existing;
}

export async function createPendingUpload(
  db: AppDb,
  input: {
    id: string;
    ownerEmail: string;
    blobKey: string;
    format: BookFormat;
    expectedBytes: number;
    expiresAt: Date;
  }
): Promise<void> {
  await db
    .insert(pendingUploads)
    .values({
      id: input.id,
      ownerEmail: input.ownerEmail.trim().toLowerCase(),
      blobKey: input.blobKey,
      format: input.format,
      expectedBytes: input.expectedBytes,
      expiresAt: input.expiresAt,
    })
    .onConflictDoUpdate({
      target: pendingUploads.id,
      set: {
        blobKey: input.blobKey,
        format: input.format,
        expectedBytes: input.expectedBytes,
        expiresAt: input.expiresAt,
      },
    });
}

export async function listExpiredPendingUploads(
  db: AppDb,
  now: Date
): Promise<PendingUploadRow[]> {
  return db
    .select()
    .from(pendingUploads)
    .where(lte(pendingUploads.expiresAt, now));
}

export async function deletePendingUpload(db: AppDb, id: string): Promise<void> {
  await db.delete(pendingUploads).where(eq(pendingUploads.id, id));
}

function extractExecuteRows<T>(result: unknown): T[] {
  if (Array.isArray(result)) {
    return result as T[];
  }
  if (
    result &&
    typeof result === "object" &&
    "rows" in result &&
    Array.isArray((result as { rows: unknown }).rows)
  ) {
    return (result as { rows: T[] }).rows;
  }
  return [];
}

export async function getStorageTotals(
  db: AppDb,
  ownerEmail: string
): Promise<{
  dbBytes: number;
  appBytes: number;
  sourceBytes: number;
  assetBytes: number;
  pendingBytes: number;
  activeRawBooks: number;
  completedWithSources: number;
}> {
  const email = ownerEmail.trim().toLowerCase();

  let dbBytes = 0;
  let appBytes = 0;
  try {
    const sizeRes = await db.execute(
      sql`SELECT
        pg_database_size(current_database())::bigint AS db_bytes,
        (
          coalesce(pg_total_relation_size('public.books'), 0) +
          coalesce(pg_total_relation_size('public.chapters'), 0) +
          coalesce(pg_total_relation_size('public.chunks'), 0) +
          coalesce(pg_total_relation_size('public.glossary_terms'), 0) +
          coalesce(pg_total_relation_size('public.assets'), 0) +
          coalesce(pg_total_relation_size('public.pending_uploads'), 0) +
          coalesce(pg_total_relation_size('public.reader_notes'), 0)
        )::bigint AS app_bytes`
    );
    const first = extractExecuteRows<{ db_bytes: string | number; app_bytes: string | number }>(
      sizeRes
    )[0];
    if (first) {
      dbBytes = Number(first.db_bytes ?? 0);
      appBytes = Number(first.app_bytes ?? 0);
    }
  } catch {
    dbBytes = 0;
    appBytes = 0;
  }

  const [bookAgg] = await db
    .select({
      totalSourceBytes: sql<number>`coalesce(sum(${books.sourceSizeBytes}), 0)::bigint`,
    })
    .from(books);

  const [ownerRawAgg] = await db
    .select({
      activeRaw: sql<number>`count(*) filter (where ${books.sourceBlobKey} is not null)::int`,
    })
    .from(books)
    .where(eq(books.ownerEmail, email));

  const [assetAgg] = await db
    .select({
      totalAssetBytes: sql<number>`coalesce(sum(${assets.sizeBytes}), 0)::bigint`,
    })
    .from(assets);

  const [pendingAgg] = await db
    .select({
      totalPendingBytes: sql<number>`coalesce(sum(${pendingUploads.expectedBytes}), 0)::bigint`,
    })
    .from(pendingUploads);

  // Single grouped query to count owner books with raw source where ALL chapters are finished
  const completedRes = await db.execute(
    sql`SELECT count(*)::int AS cnt FROM (
      SELECT b.id
      FROM public.books b
      JOIN public.chapters c ON c.book_id = b.id
      WHERE b.owner_email = ${email}
        AND b.source_blob_key IS NOT NULL
        AND b.total_chapters > 0
      GROUP BY b.id, b.total_chapters
      HAVING count(c.id) >= b.total_chapters
        AND count(c.id) FILTER (WHERE c.status IN ('ready', 'read', 'skipped')) = count(c.id)
    ) done`
  );
  const completedFirst = extractExecuteRows<{ cnt: number }>(completedRes)[0];

  return {
    dbBytes,
    appBytes,
    sourceBytes: Number(bookAgg?.totalSourceBytes ?? 0),
    assetBytes: Number(assetAgg?.totalAssetBytes ?? 0),
    pendingBytes: Number(pendingAgg?.totalPendingBytes ?? 0),
    activeRawBooks: Number(ownerRawAgg?.activeRaw ?? 0),
    completedWithSources: Number(completedFirst?.cnt ?? 0),
  };
}

export async function listReaderNotes(
  db: AppDb,
  bookId: string,
  opts?: { chapterIndex?: number; status?: ReaderNoteStatus | "all" }
): Promise<ReaderNoteRow[]> {
  const conditions = [eq(readerNotes.bookId, bookId)];
  if (opts?.chapterIndex !== undefined) {
    conditions.push(eq(readerNotes.chapterIndex, opts.chapterIndex));
  }
  if (opts?.status && opts.status !== "all") {
    conditions.push(eq(readerNotes.status, opts.status));
  }
  return db
    .select()
    .from(readerNotes)
    .where(and(...conditions))
    .orderBy(desc(readerNotes.createdAt));
}

export async function countOpenReaderNotesByBook(
  db: AppDb,
  bookIds: string[]
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (bookIds.length === 0) return map;
  const rows = await db
    .select({
      bookId: readerNotes.bookId,
      cnt: sql<number>`count(*)::int`,
    })
    .from(readerNotes)
    .where(and(inArray(readerNotes.bookId, bookIds), eq(readerNotes.status, "open")))
    .groupBy(readerNotes.bookId);

  for (const row of rows) {
    map.set(row.bookId, Number(row.cnt ?? 0));
  }
  return map;
}

export async function getReaderNote(
  db: AppDb,
  bookId: string,
  noteId: string
): Promise<ReaderNoteRow | null> {
  const [row] = await db
    .select()
    .from(readerNotes)
    .where(and(eq(readerNotes.bookId, bookId), eq(readerNotes.id, noteId)))
    .limit(1);
  return row ?? null;
}

export async function createReaderNote(
  db: AppDb,
  input: {
    id: string;
    bookId: string;
    chapterIndex: number;
    selectedText: string;
    contextSnippet: string;
    noteType: ReaderNoteType;
    comment: string;
  }
): Promise<ReaderNoteRow> {
  const [inserted] = await db
    .insert(readerNotes)
    .values({
      id: input.id,
      bookId: input.bookId,
      chapterIndex: input.chapterIndex,
      selectedText: input.selectedText,
      contextSnippet: input.contextSnippet,
      noteType: input.noteType,
      comment: input.comment,
      status: "open",
      createdAt: new Date(),
    })
    .returning();
  return inserted!;
}

export async function updateReaderNote(
  db: AppDb,
  bookId: string,
  noteId: string,
  patch: {
    status?: ReaderNoteStatus;
    noteType?: ReaderNoteType;
    comment?: string;
    resolutionNote?: string | null;
    resolvedAt?: Date | null;
  }
): Promise<ReaderNoteRow | null> {
  const [updated] = await db
    .update(readerNotes)
    .set(patch)
    .where(and(eq(readerNotes.bookId, bookId), eq(readerNotes.id, noteId)))
    .returning();
  return updated ?? null;
}

export async function resolveReaderNotes(
  db: AppDb,
  bookId: string,
  items: Array<{ id: string; resolutionNote?: string }>
): Promise<number> {
  let count = 0;
  const now = new Date();
  for (const item of items) {
    const id = item.id.trim();
    if (!id) continue;
    const updated = await db
      .update(readerNotes)
      .set({
        status: "applied",
        resolutionNote: item.resolutionNote?.trim() || null,
        resolvedAt: now,
      })
      .where(and(eq(readerNotes.bookId, bookId), eq(readerNotes.id, id)))
      .returning({ id: readerNotes.id });
    if (updated.length > 0) count += 1;
  }
  return count;
}

export async function deleteReaderNote(
  db: AppDb,
  bookId: string,
  noteId: string
): Promise<boolean> {
  const deleted = await db
    .delete(readerNotes)
    .where(and(eq(readerNotes.bookId, bookId), eq(readerNotes.id, noteId)))
    .returning({ id: readerNotes.id });
  return deleted.length > 0;
}

const EMAIL_SIMPLE_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function listInvitedMembers(db: AppDb): Promise<InvitedMemberRow[]> {
  return db
    .select()
    .from(invitedMembers)
    .orderBy(asc(invitedMembers.createdAt));
}

export async function isEmailInvited(
  db: AppDb,
  email: string
): Promise<boolean> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  const rows = await db
    .select({ id: invitedMembers.id })
    .from(invitedMembers)
    .where(sql`lower(${invitedMembers.email}) = ${normalized}`)
    .limit(1);
  return rows.length > 0;
}

export async function addInvitedMember(
  db: AppDb,
  input: {
    email: string;
    label?: string;
    invitedBy: string;
    maxInvited?: number;
  }
): Promise<InvitedMemberRow> {
  const email = input.email.trim().toLowerCase();
  if (!email || email.length > 200 || !EMAIL_SIMPLE_RE.test(email)) {
    throw new ValidationError("Please enter a valid Google email address.");
  }

  const label = (input.label ?? "").trim();
  if (label.length > 60) {
    throw new ValidationError("Nickname must be 60 characters or fewer.");
  }

  const maxInvited = input.maxInvited ?? MAX_INVITED_MEMBERS;

  return db.transaction(async (tx) => {
    const existing = await tx
      .select({ id: invitedMembers.id })
      .from(invitedMembers)
      .where(sql`lower(${invitedMembers.email}) = ${email}`)
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictError("This email is already invited.");
    }

    const [agg] = await tx
      .select({ cnt: sql<number>`count(*)::int` })
      .from(invitedMembers);

    const currentCount = Number(agg?.cnt ?? 0);
    if (currentCount >= maxInvited) {
      throw new SarOakError(
        `All ${maxInvited} friend invite slots are full (maximum ${maxInvited + 1} users including Super Admin).`,
        409,
        "invite_limit_reached"
      );
    }

    const [inserted] = await tx
      .insert(invitedMembers)
      .values({
        id: randomUUID(),
        email,
        label,
        invitedBy: input.invitedBy.trim().toLowerCase(),
        createdAt: new Date(),
      })
      .returning();

    return inserted!;
  });
}

export async function removeInvitedMember(
  db: AppDb,
  id: string
): Promise<boolean> {
  const deleted = await db
    .delete(invitedMembers)
    .where(eq(invitedMembers.id, id))
    .returning({ id: invitedMembers.id });
  return deleted.length > 0;
}

