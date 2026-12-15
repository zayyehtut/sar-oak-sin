import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { ValidationError } from "@/lib/errors";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

const presignSchema = z.object({
  filename: z.string().min(1).max(300),
  sizeBytes: z.number().int().positive(),
  contentType: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    const session = await requireApiSession(request, { checkCsrf: true });
    const body = await request.json();
    const parsed = presignSchema.safeParse(body);
    if (!parsed.success) {
      throw new ValidationError(parsed.error.issues[0]?.message ?? "Invalid upload request");
    }
    const service = await getBookService();
    const res = await service.presignUpload(session.email, parsed.data);
    return NextResponse.json(res, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
