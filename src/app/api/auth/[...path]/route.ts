import { NextResponse } from "next/server";
import { getNeonAuth } from "@/lib/auth/server";
import { getConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ path: string[] }>;
};

async function forwardAuth(
  method: "GET" | "POST" | "PUT" | "DELETE" | "PATCH",
  request: Request,
  context: RouteContext
) {
  const cfg = getConfig();
  if (cfg.devAuthBypass) {
    return NextResponse.json(
      { ok: true, devAuthBypass: true, email: cfg.devOwnerEmail },
      { status: 200 }
    );
  }
  const handler = getNeonAuth().handler();
  return handler[method](request, context);
}

export async function GET(request: Request, context: RouteContext) {
  return forwardAuth("GET", request, context);
}

export async function POST(request: Request, context: RouteContext) {
  return forwardAuth("POST", request, context);
}

export async function PUT(request: Request, context: RouteContext) {
  return forwardAuth("PUT", request, context);
}

export async function DELETE(request: Request, context: RouteContext) {
  return forwardAuth("DELETE", request, context);
}

export async function PATCH(request: Request, context: RouteContext) {
  return forwardAuth("PATCH", request, context);
}
