import { NextResponse } from "next/server";
import { z } from "zod";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { ValidationError } from "@/lib/errors";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ bookId: string }> };

const glossaryBodySchema = z.object({
  action: z.enum(["list", "upsert", "delete"]).default("upsert"),
  terms: z
    .array(
      z.object({
        en: z.string().trim().min(1).max(200),
        my: z.string().trim().max(400).optional(),
        kind: z.enum(["concept", "person", "place", "other"]).optional(),
        notes: z.string().trim().max(800).optional(),
      })
    )
    .optional(),
  styleGuideMy: z.string().max(12000).optional(),
});

export async function GET(request: Request, context: Context) {
  try {
    const session = await requireApiSession(request);
    const { bookId } = await context.params;
    const service = await getBookService();
    const res = await service.manageGlossary(session.email, {
      bookId,
      action: "list",
    });
    return NextResponse.json(res, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}

export async function POST(request: Request, context: Context) {
  try {
    const session = await requireApiSession(request, { checkCsrf: true });
    const { bookId } = await context.params;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new ValidationError("Invalid JSON body");
    }

    const parsed = glossaryBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      throw new ValidationError(
        parsed.error.issues[0]?.message ?? "Invalid glossary payload"
      );
    }

    const service = await getBookService();
    const res = await service.manageGlossary(session.email, {
      bookId,
      action: parsed.data.action,
      terms: parsed.data.terms,
      styleGuideMy: parsed.data.styleGuideMy,
    });
    return NextResponse.json(res, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
