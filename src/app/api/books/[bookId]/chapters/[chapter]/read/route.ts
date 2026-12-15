import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { ValidationError } from "@/lib/errors";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ bookId: string; chapter: string }> };

const readBodySchema = z.object({
  scrollPct: z.number().min(0).max(100).optional(),
});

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

export async function POST(request: Request, context: Context) {
  try {
    const session = await requireApiSession(request, { checkCsrf: true });
    const { bookId, chapter } = await context.params;
    const chapterIndex = parseChapterParam(chapter);

    let scrollPct: number | undefined;
    const rawText = await request.text();
    if (rawText.trim()) {
      let jsonBody: unknown;
      try {
        jsonBody = JSON.parse(rawText);
      } catch {
        throw new ValidationError("Invalid JSON body");
      }
      const parsed = readBodySchema.safeParse(jsonBody);
      if (!parsed.success) {
        throw new ValidationError(
          parsed.error.issues[0]?.message ?? "Invalid read progress payload"
        );
      }
      scrollPct = parsed.data.scrollPct;
    }

    const service = await getBookService();
    const res = await service.markRead(
      session.email,
      bookId,
      chapterIndex,
      scrollPct
    );
    return NextResponse.json(res, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
