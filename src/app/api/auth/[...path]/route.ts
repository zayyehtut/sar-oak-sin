import { NextResponse } from "next/server";
import { getNeonAuth } from "@/lib/auth/server";
import { getConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

export async function GET(request: Request, context: RouteContext) {
  const cfg = getConfig();
  if (cfg.devAuthBypass) {
    return NextResponse.json(
      { ok: true, devAuthBypass: true, email: cfg.devOwnerEmail },
      { status: 200 }
    );
  }
  const handler = getNeonAuth().handler();
  return handler.GET(request, context);
}

export async function POST(request: Request, context: RouteContext) {
  const cfg = getConfig();
  if (cfg.devAuthBypass) {
    return NextResponse.json(
      { ok: true, devAuthBypass: true, email: cfg.devOwnerEmail },
      { status: 200 }
    );
  }
  const handler = getNeonAuth().handler();
  return handler.POST(request, context);
}
