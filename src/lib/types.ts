export type BookFormat = "epub" | "pdf";
export type BookRegister = "modern" | "literary";
export type BookStatus = "inbox" | "reading" | "archived";
export type ChapterStatus = "unread" | "in_progress" | "ready" | "read" | "skipped";
export type ChunkStatus = "pending" | "needs_polish" | "verified";
export type CoverPalette = "jade" | "lacquer" | "indigo" | "ochre" | "plum" | "teak";
export type GlossaryTermKind = "concept" | "person" | "place" | "other";
export type ReaderNoteType = "glossary" | "style" | "fix";
export type ReaderNoteStatus = "open" | "applied";

export interface ChapterSummary {
  id: string;
  bookId: string;
  chapterIndex: number;
  titleEn: string;
  titleMy: string | null;
  locator: string | null;
  startPage: number | null;
  endPage: number | null;
  wordCountEn: number;
  wordCountMy: number;
  readingMinutes: number;
  status: ChapterStatus;
  totalChunks: number;
  recapMy: string | null;
  lastReadScrollPct: number;
  updatedAt: Date;
}

export interface BookCardSummary {
  bookId: string;
  title: string;
  titleMy: string | null;
  displayTitle: string;
  author: string;
  description: string;
  bookSummaryMy: string | null;
  styleGuideMy: string | null;
  setupCompleted: boolean;
  openNotesCount: number;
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
  continueChapter: number | null;
  nextUntranslatedChapter: number | null;
  continueUrl: string | null;
  bookUrl: string;
  canArchive: boolean;
  copyPrompt: string | null;
  updatedAt: string;
}

export interface QuotaStatus {
  dbBytes: number;
  dbMb: number;
  appDbMb: number;
  maxDbMb: number;
  dbPercent: number;
  objectBytes: number;
  objectMb: number;
  maxObjectMb: number;
  objectPercent: number;
  activeRawBooks: number;
  maxActiveRawBooks: number;
  completedWithSources: number;
  percentUsed: number;
  warnThreshold: boolean;
  blockUpload: boolean;
  nudgeMessage: string | null;
}

export interface GlossaryTermItem {
  id: string;
  bookId: string;
  enTerm: string;
  myTerm: string;
  kind: GlossaryTermKind;
  notes: string;
  firstChapter: number | null;
  updatedAt: Date;
}

export interface ReaderNoteItem {
  id: string;
  bookId: string;
  chapterIndex: number;
  selectedText: string;
  contextSnippet: string;
  noteType: ReaderNoteType;
  comment: string;
  status: ReaderNoteStatus;
  resolutionNote: string | null;
  createdAt: Date;
  resolvedAt: Date | null;
}
