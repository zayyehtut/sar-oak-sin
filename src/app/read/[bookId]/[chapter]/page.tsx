import { notFound, redirect } from "next/navigation";
import { ReaderClient } from "@/components/ReaderClient";
import { getAuthResult } from "@/lib/auth/server";
import { getConfig } from "@/lib/config";
import { InvalidStateError, NotFoundError } from "@/lib/errors";
import { renderSafeMarkdown } from "@/lib/markdown";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

type PageProps = { params: Promise<{ bookId: string; chapter: string }> };

export default async function ReaderPage({ params }: PageProps) {
  const { bookId, chapter } = await params;
  const auth = await getAuthResult();
  if (auth.status === "not_invited") {
    redirect("/auth/sign-in?unauthorized=1");
  }
  if (auth.status === "unauthenticated") {
    redirect(
      `/auth/sign-in?next=${encodeURIComponent(`/read/${bookId}/${chapter}`)}`
    );
  }
  const session = auth.session;

  if (!/^\d+$/.test(chapter)) {
    notFound();
  }
  const chapterIndex = Number.parseInt(chapter, 10);
  if (!Number.isSafeInteger(chapterIndex) || chapterIndex < 1) {
    notFound();
  }

  const cfg = getConfig();
  const service = await getBookService({ cfg });

  let data;
  try {
    data = await service.getReaderChapterData(
      session.email,
      bookId,
      chapterIndex
    );
  } catch (error) {
    if (error instanceof NotFoundError) {
      notFound();
    }
    throw error;
  }

  const initialHtmlMy = data.chapter.translatedMd
    ? await renderSafeMarkdown(data.chapter.translatedMd, data.book.id)
    : null;

  let initialHtmlEn: string | null = null;
  if (!initialHtmlMy) {
    try {
      const orig = await service.getOriginalChapter(
        session.email,
        data.book.id,
        data.chapter.chapterIndex
      );
      initialHtmlEn = await renderSafeMarkdown(orig.sourceMd, data.book.id);
    } catch (error) {
      if (!(error instanceof InvalidStateError)) {
        throw error;
      }
    }
  }

  const nextUntranslated =
    data.chapters.find(
      (c) =>
        c.chapterIndex > data.chapter.chapterIndex &&
        !["ready", "read", "skipped"].includes(c.status)
    )?.chapterIndex ??
    data.chapters.find(
      (c) =>
        c.chapterIndex !== data.chapter.chapterIndex &&
        !["ready", "read", "skipped"].includes(c.status)
    )?.chapterIndex ??
    null;

  const isTranslated = ["ready", "read", "skipped"].includes(
    data.chapter.status
  );

  const handle = cfg.mcpConnectorName.startsWith("@")
    ? cfg.mcpConnectorName
    : `@${cfg.mcpConnectorName}`;
  const noteHint =
    data.bookOpenNotesCount > 0
      ? ` (စာဖတ်သူမှတ်ချက် ${data.bookOpenNotesCount} ခုကိုလည်း အရင်စစ်ဆေးပေးပါ)`
      : "";

  const chapterPrompt = !isTranslated
    ? `${handle} "${data.book.titleMy || data.book.title}" (book_id: ${data.book.id}) ရဲ့ အခန်း ${data.chapter.chapterIndex} ကို မြန်မာဘာသာပြန်ပေးပါ${noteHint}။`
    : null;

  const nextChapterPrompt = nextUntranslated
    ? `${handle} "${data.book.titleMy || data.book.title}" (book_id: ${data.book.id}) ရဲ့ အခန်း ${nextUntranslated} ကို ဆက်လက်ဘာသာပြန်ပေးပါ${noteHint}။`
    : null;

  const initialNotes = data.readerNotes.map((n) => ({
    id: n.id,
    chapterIndex: n.chapterIndex,
    selectedText: n.selectedText,
    contextSnippet: n.contextSnippet,
    noteType: n.noteType,
    comment: n.comment,
    status: n.status,
    resolutionNote: n.resolutionNote,
    createdAt: n.createdAt.toISOString(),
    resolvedAt: n.resolvedAt ? n.resolvedAt.toISOString() : null,
  }));

  return (
    <ReaderClient
      key={`${data.book.id}:${data.chapter.chapterIndex}`}
      book={{
        id: data.book.id,
        title: data.book.title,
        titleMy: data.book.titleMy,
        author: data.book.author,
        format: data.book.format,
        register: data.book.register,
        hasRawSource: Boolean(data.book.sourceBlobKey),
        totalChapters: data.book.totalChapters,
      }}
      chapter={{
        chapterIndex: data.chapter.chapterIndex,
        titleEn: data.chapter.titleEn,
        titleMy: data.chapter.titleMy,
        status: data.chapter.status,
        wordCountMy: data.chapter.wordCountMy,
        wordCountEn: data.chapter.wordCountEn,
        readingMinutes: data.chapter.readingMinutes,
        recapMy: data.chapter.recapMy,
        takeaways: Array.isArray(data.chapter.takeawaysJson)
          ? data.chapter.takeawaysJson
          : [],
        lastReadScrollPct: data.chapter.lastReadScrollPct,
      }}
      chapters={data.chapters}
      glossary={data.glossary}
      initialNotes={initialNotes}
      bookOpenNotesCount={data.bookOpenNotesCount}
      initialHtmlMy={initialHtmlMy}
      initialHtmlEn={initialHtmlEn}
      chapterPrompt={chapterPrompt}
      nextChapterPrompt={nextChapterPrompt}
      nextUntranslatedChapter={nextUntranslated}
    />
  );
}
