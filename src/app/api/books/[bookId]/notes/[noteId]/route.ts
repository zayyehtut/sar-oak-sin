import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { ValidationError } from "@/lib/errors";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ bookId: string; noteId: string }> };

const UpdateNoteSchema = z.object({
  status: z.enum(["open", "applied"]).optional(),
  noteType: z.enum(["glossary", "style", "fix"]).optional(),
  comment: z.string().trim().min(1).max(2000).optional(),
  resolutionNote: z.string().max(2000).optional(),
});

export async function PATCH(request: Request, context: Context) {
  try {
    const session = await requireApiSession(request, { checkCsrf: true });
    const { bookId, noteId } = await context.params;
    const json = await request.json().catch(() => null);
    const parsed = UpdateNoteSchema.safeParse(json);
    if (!parsed.success) {
      throw new ValidationError("Invalid reader note update payload.");
    }

    const service = await getBookService();
    const note = await service.updateBookReaderNote(
      session.email,
      bookId,
      noteId,
      parsed.data
    );
    return NextResponse.json({ note }, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const session = await requireApiSession(request, { checkCsrf: true });
    const { bookId, noteId } = await context.params;
    const service = await getBookService();
    const res = await service.deleteBookReaderNote(session.email, bookId, noteId);
    return NextResponse.json(res, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
