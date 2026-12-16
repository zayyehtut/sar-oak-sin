import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { ValidationError } from "@/lib/errors";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ bookId: string }> };

const CreateNoteSchema = z.object({
  chapterIndex: z.number().int().min(1),
  selectedText: z.string().trim().min(1).max(600),
  contextSnippet: z.string().max(800).optional(),
  noteType: z.enum(["glossary", "style", "fix"]).default("glossary"),
  comment: z.string().trim().min(1).max(2000),
});

export async function GET(request: Request, context: Context) {
  try {
    const session = await requireApiSession(request);
    const { bookId } = await context.params;
    const url = new URL(request.url);
    const chapterParam = url.searchParams.get("chapter");
    const statusParam = url.searchParams.get("status") ?? "all";
    const chapterIndex =
      chapterParam !== null ? Number.parseInt(chapterParam, 10) : undefined;
    if (
      chapterParam !== null &&
      (chapterIndex === undefined || !Number.isFinite(chapterIndex) || chapterIndex < 1)
    ) {
      throw new ValidationError("Invalid chapter query parameter.");
    }
    if (!["open", "applied", "all"].includes(statusParam)) {
      throw new ValidationError("Invalid status query parameter.");
    }

    const service = await getBookService();
    const notes = await service.listBookReaderNotes(session.email, bookId, {
      chapterIndex,
      status: statusParam as "open" | "applied" | "all",
    });
    return NextResponse.json({ notes }, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request, context: Context) {
  try {
    const session = await requireApiSession(request, { checkCsrf: true });
    const { bookId } = await context.params;
    const json = await request.json().catch(() => null);
    const parsed = CreateNoteSchema.safeParse(json);
    if (!parsed.success) {
      throw new ValidationError("Invalid reader highlight note payload.");
    }

    const service = await getBookService();
    const res = await service.createBookReaderNote(session.email, {
      bookId,
      ...parsed.data,
    });
    return NextResponse.json(res, { status: 201 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
