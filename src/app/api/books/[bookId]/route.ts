import { NextResponse } from "next/server";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ bookId: string }> };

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
