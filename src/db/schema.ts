import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/pg-core";

export type BookFormat = "epub" | "pdf";
export type BookRegister = "modern" | "literary";
export type BookStatus = "inbox" | "reading" | "archived";
export type ChapterStatus = "unread" | "in_progress" | "ready" | "read" | "skipped";
export type ChunkStatus = "pending" | "needs_polish" | "verified";
export type CoverPalette = "jade" | "lacquer" | "indigo" | "ochre" | "plum" | "teak";
export type GlossaryTermKind = "concept" | "person" | "place" | "other";
export type ReaderNoteType = "glossary" | "style" | "fix";
export type ReaderNoteStatus = "open" | "applied";

export const books = pgTable(
  "books",
  {
    id: text("id").primaryKey(),
    ownerEmail: text("owner_email").notNull(),
    title: text("title").notNull(),
    titleMy: text("title_my"),
    author: text("author").notNull().default(""),
    description: text("description").notNull().default(""),
    bookSummaryMy: text("book_summary_my"),
    styleGuideMy: text("style_guide_my"),
    setupCompleted: boolean("setup_completed").notNull().default(false),
    format: varchar("format", { length: 16 }).$type<BookFormat>().notNull().default("epub"),
    coverBlobKey: text("cover_blob_key"),
    coverPalette: varchar("cover_palette", { length: 32 })
      .$type<CoverPalette>()
      .notNull()
      .default("jade"),
    sourceBlobKey: text("source_blob_key"),
    sourceSizeBytes: integer("source_size_bytes").notNull().default(0),
    register: varchar("register", { length: 16 })
      .$type<BookRegister>()
      .notNull()
      .default("modern"),
    status: varchar("status", { length: 16 })
      .$type<BookStatus>()
      .notNull()
      .default("inbox"),
    totalChapters: integer("total_chapters").notNull().default(0),
    totalWords: integer("total_words").notNull().default(0),
    currentChapter: integer("current_chapter").notNull().default(1),
    lastReadChapter: integer("last_read_chapter").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_books_owner_email").on(table.ownerEmail),
    index("idx_books_status").on(table.status),
  ]
);

export const chapters = pgTable(
  "chapters",
  {
    id: text("id").primaryKey(),
    bookId: text("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    chapterIndex: integer("chapter_index").notNull(),
    titleEn: text("title_en").notNull().default(""),
    titleMy: text("title_my"),
    locator: text("locator"),
    startPage: integer("start_page"),
    endPage: integer("end_page"),
    wordCountEn: integer("word_count_en").notNull().default(0),
    wordCountMy: integer("word_count_my").notNull().default(0),
    readingMinutes: integer("reading_minutes").notNull().default(0),
    status: varchar("status", { length: 16 })
      .$type<ChapterStatus>()
      .notNull()
      .default("unread"),
    totalChunks: integer("total_chunks").notNull().default(0),
    sourceMd: text("source_md"),
    translatedMd: text("translated_md"),
    recapMy: text("recap_my"),
    takeawaysJson: jsonb("takeaways_json").$type<string[]>(),
    lastReadScrollPct: integer("last_read_scroll_pct").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_chapters_book_id").on(table.bookId),
    uniqueIndex("uq_chapters_book_index").on(table.bookId, table.chapterIndex),
  ]
);

export const chunks = pgTable(
  "chunks",
  {
    id: text("id").primaryKey(),
    chapterId: text("chapter_id")
      .notNull()
      .references(() => chapters.id, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    sourceMd: text("source_md").notNull(),
    translatedMd: text("translated_md"),
    fluencyScore: integer("fluency_score"),
    qaReportJson: jsonb("qa_report_json").$type<Record<string, unknown>>(),
    status: varchar("status", { length: 16 })
      .$type<ChunkStatus>()
      .notNull()
      .default("pending"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_chunks_chapter_id").on(table.chapterId),
    uniqueIndex("uq_chunks_chapter_index").on(table.chapterId, table.chunkIndex),
  ]
);

export const glossaryTerms = pgTable(
  "glossary_terms",
  {
    id: text("id").primaryKey(),
    bookId: text("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    enTerm: text("en_term").notNull(),
    myTerm: text("my_term").notNull(),
    kind: varchar("kind", { length: 24 })
      .$type<GlossaryTermKind>()
      .notNull()
      .default("concept"),
    notes: text("notes").notNull().default(""),
    firstChapter: integer("first_chapter"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("idx_glossary_book_id").on(table.bookId),
    uniqueIndex("uq_glossary_book_en_lower").on(
      table.bookId,
      sql`lower(${table.enTerm})`
    ),
  ]
);

export const assets = pgTable(
  "assets",
  {
    id: text("id").primaryKey(),
    bookId: text("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    chapterIndex: integer("chapter_index").notNull(),
    filename: text("filename").notNull(),
    blobKey: text("blob_key").notNull(),
    contentType: varchar("content_type", { length: 64 })
      .notNull()
      .default("image/webp"),
    sizeBytes: integer("size_bytes").notNull().default(0),
  },
  (table) => [
    index("idx_assets_book_id").on(table.bookId),
    uniqueIndex("uq_assets_book_filename").on(table.bookId, table.filename),
  ]
);

export const pendingUploads = pgTable(
  "pending_uploads",
  {
    id: text("id").primaryKey(),
    ownerEmail: text("owner_email").notNull(),
    blobKey: text("blob_key").notNull(),
    format: varchar("format", { length: 16 }).$type<BookFormat>().notNull().default("epub"),
    expectedBytes: integer("expected_bytes").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [index("idx_pending_uploads_expires").on(table.expiresAt)]
);

export const readerNotes = pgTable(
  "reader_notes",
  {
    id: text("id").primaryKey(),
    bookId: text("book_id")
      .notNull()
      .references(() => books.id, { onDelete: "cascade" }),
    chapterIndex: integer("chapter_index").notNull(),
    selectedText: text("selected_text").notNull(),
    contextSnippet: text("context_snippet").notNull().default(""),
    noteType: varchar("note_type", { length: 24 })
      .$type<ReaderNoteType>()
      .notNull()
      .default("glossary"),
    comment: text("comment").notNull(),
    status: varchar("status", { length: 16 })
      .$type<ReaderNoteStatus>()
      .notNull()
      .default("open"),
    resolutionNote: text("resolution_note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (table) => [
    index("idx_reader_notes_book_status").on(table.bookId, table.status),
    index("idx_reader_notes_book_chapter").on(table.bookId, table.chapterIndex),
  ]
);

export const invitedMembers = pgTable(
  "invited_members",
  {
    id: text("id").primaryKey(),
    email: text("email").notNull(),
    label: text("label").notNull().default(""),
    invitedBy: text("invited_by").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_invited_members_email_lower").on(sql`lower(${table.email})`),
  ]
);

export type BookRow = typeof books.$inferSelect;
export type ChapterRow = typeof chapters.$inferSelect;
export type ChunkRow = typeof chunks.$inferSelect;
export type GlossaryTermRow = typeof glossaryTerms.$inferSelect;
export type AssetRow = typeof assets.$inferSelect;
export type PendingUploadRow = typeof pendingUploads.$inferSelect;
export type ReaderNoteRow = typeof readerNotes.$inferSelect;
export type InvitedMemberRow = typeof invitedMembers.$inferSelect;
