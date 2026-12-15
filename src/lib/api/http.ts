import { NextResponse } from "next/server";
import { assertSameOriginCsrf, getOwnerSession, type OwnerSession } from "@/lib/auth/server";
import { SarOakError, UnauthorizedError } from "@/lib/errors";

export async function requireApiSession(
  request: Request,
  options: { checkCsrf?: boolean } = {}
): Promise<OwnerSession> {
  if (options.checkCsrf) {
    assertSameOriginCsrf(request);
  }
  const session = await getOwnerSession();
  if (!session) {
    throw new UnauthorizedError("Authentication required");
  }
  return session;
}

export function apiErrorResponse(error: unknown): NextResponse {
  if (error instanceof SarOakError) {
    return NextResponse.json(
      { error: error.code, detail: error.message },
      { status: error.status }
    );
  }
  console.error("[api] unexpected error:", error);
  return NextResponse.json(
    { error: "internal_error", detail: "Internal server error" },
    { status: 500 }
  );
}
