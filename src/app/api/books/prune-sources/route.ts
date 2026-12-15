import { NextResponse } from "next/server";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const session = await requireApiSession(request, { checkCsrf: true });
    const service = await getBookService();
    const result = await service.pruneCompletedSources(session.email);

    const accept = request.headers.get("accept") ?? "";
    if (accept.includes("text/html") && !accept.includes("application/json")) {
      return NextResponse.redirect(new URL("/", request.url), 303);
    }

    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
