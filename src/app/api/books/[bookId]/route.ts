import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { ValidationError } from "@/lib/errors";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ bookId: string }> };

const PatchBookSchema = z.object({
  titleMy: z.string().max(300).nullable().optional(),
  register: z.enum(["modern", "literary"]).optional(),
  bookSummaryMy: z.string().max(12000).nullable().optional(),
  styleGuideMy: z.string().max(12000).nullable().optional(),
  setupCompleted: z.boolean().optional(),
});

export async function GET(request: Request, context: Context) {
  try {
    const session = await requireApiSession(request);
    const { bookId } = await context.params;
    const service = await getBookService();
    const res = await service.getBookDetail(session.email, bookId);
    return NextResponse.json(res, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function PATCH(request: Request, context: Context) {
  try {
    const session = await requireApiSession(request, { checkCsrf: true });
    const { bookId } = await context.params;
    const json = await request.json().catch(() => null);
    const parsed = PatchBookSchema.safeParse(json);
    if (!parsed.success) {
      throw new ValidationError("Invalid book setup update payload.");
    }
    const service = await getBookService();
    const book = await service.updateBookSetup(session.email, bookId, parsed.data);
    return NextResponse.json({ book }, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function DELETE(request: Request, context: Context) {
  try {
    const session = await requireApiSession(request, { checkCsrf: true });
    const { bookId } = await context.params;
    const service = await getBookService();
    const res = await service.deleteBook(session.email, bookId);
    return NextResponse.json(res, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
