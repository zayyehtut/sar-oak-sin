import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { ValidationError } from "@/lib/errors";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

const completeSchema = z.object({
  bookId: z.string().min(1),
  blobKey: z.string().min(1),
  filename: z.string().optional(),
  register: z.enum(["modern", "literary"]).optional(),
});

export async function POST(request: Request) {
  try {
    const session = await requireApiSession(request, { checkCsrf: true });
    const body = await request.json();
    const parsed = completeSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(
        parsed.error.issues[0]?.message ?? "Invalid complete-upload payload"
      );
    }
    const service = await getBookService();
    const res = await service.completeUpload(session.email, parsed.data);
    return NextResponse.json(res, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
