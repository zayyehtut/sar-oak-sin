import { NextResponse } from "next/server";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { ValidationError } from "@/lib/errors";
import { renderSafeMarkdown } from "@/lib/markdown";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ bookId: string; chapter: string }> };

function parseChapterParam(raw: string): number {
  if (!/^\d+$/.test(raw)) {
    throw new ValidationError("Invalid chapter number");
  }
  const index = Number.parseInt(raw, 10);
  if (!Number.isSafeInteger(index) || index < 1) {
    throw new ValidationError("Invalid chapter number");
  }
  return index;
}

export async function GET(request: Request, context: Context) {
  try {
    const session = await requireApiSession(request);
    const { bookId, chapter } = await context.params;
    const chapterIndex = parseChapterParam(chapter);

    const service = await getBookService();
    const res = await service.getOriginalChapter(
      session.email,
      bookId,
      chapterIndex
    );
    const html = await renderSafeMarkdown(res.sourceMd, bookId);

    return NextResponse.json(
      {
        bookId,
        chapterIndex,
        titleEn: res.chapter.titleEn,
        titleMy: res.chapter.titleMy,
        wordCountEn: res.chapter.wordCountEn,
        sourceMd: res.sourceMd,
        html,
      },
      { status: 200 }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
