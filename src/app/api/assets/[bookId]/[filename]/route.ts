import { NextResponse } from "next/server";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { ValidationError } from "@/lib/errors";
import { getBookService } from "@/lib/services/books";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ bookId: string; filename: string }> };

export async function GET(request: Request, context: Context) {
  try {
    const session = await requireApiSession(request);
    const { bookId, filename } = await context.params;
    const cleanFilename = decodeURIComponent(filename);

    if (
      !cleanFilename ||
      cleanFilename.includes("/") ||
      cleanFilename.includes("\\") ||
      cleanFilename.includes("..")
    ) {
      throw new ValidationError("Invalid asset filename");
    }

    const service = await getBookService();
    const { bytes, contentType } = await service.getAssetBytes(
      session.email,
      bookId,
      cleanFilename
    );

    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
