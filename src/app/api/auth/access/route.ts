import { NextResponse } from "next/server";
import { getAuthResult } from "@/lib/auth/server";

export const dynamic = "force-dynamic";

export async function GET() {
  const result = await getAuthResult();
  const headers = { "Cache-Control": "private, no-store" };

  if (result.status === "authorized") {
    return NextResponse.json(
      {
        status: "authorized" as const,
        email: result.session.email,
        isAdmin: result.session.isAdmin,
      },
      { status: 200, headers }
    );
  }

  if (result.status === "not_invited") {
    return NextResponse.json(
      {
        status: "not_invited" as const,
        email: result.email,
        isAdmin: false,
      },
      { status: 200, headers }
    );
  }

  return NextResponse.json(
    {
      status: "unauthenticated" as const,
      email: null,
      isAdmin: false,
    },
    { status: 200, headers }
  );
}
