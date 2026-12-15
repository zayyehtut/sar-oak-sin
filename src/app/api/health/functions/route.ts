import { NextResponse } from "next/server";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { getConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    await requireApiSession(request);
    const cfg = getConfig();

    if (!cfg.opsCheckUrl) {
      return NextResponse.json(
        { configured: false, ok: true, status: "local_mode" },
        { status: 200 }
      );
    }

    const headers: Record<string, string> = {};
    if (cfg.opsCheckToken) {
      headers.Authorization = `Bearer ${cfg.opsCheckToken}`;
    }

    const upstream = await fetch(cfg.opsCheckUrl, {
      headers,
      cache: "no-store",
    });

    const text = await upstream.text();
    let payload: unknown = text;
    try {
      payload = JSON.parse(text);
    } catch {
      // keep plain text
    }

    return NextResponse.json(
      {
        configured: true,
        ok: upstream.ok,
        status: upstream.status,
        payload,
      },
      { status: 200 }
    );
  } catch (error) {
    return apiErrorResponse(error);
  }
}
