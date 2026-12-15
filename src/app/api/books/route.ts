import { NextResponse } from "next/server";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const session = await requireApiSession(request);
    const url = new URL(request.url);
    const statusFilter = url.searchParams.get("status") ?? "all";
    const service = await getBookService();
    const res = await service.shelfStatus(session.email, statusFilter);
    return NextResponse.json(res, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
