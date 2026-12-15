import { NextResponse } from "next/server";
import { apiErrorResponse, requireApiSession } from "@/lib/api/http";
import { FREE_TIER_LIMITS, getConfig } from "@/lib/config";
import { NotFoundError, UploadError } from "@/lib/errors";
import { getBlobStore, LocalBlobStore } from "@/lib/storage/blobs";

export const dynamic = "force-dynamic";

export async function PUT(request: Request) {
  try {
    const cfg = getConfig();
    const blobs = getBlobStore(cfg);
    if (!cfg.devAuthBypass || !(blobs instanceof LocalBlobStore)) {
      throw new NotFoundError("Local upload endpoint is disabled.");
    }

    await requireApiSession(request, { checkCsrf: true });

    const url = new URL(request.url);
    const bucket = url.searchParams.get("bucket") ?? "";
    const key = url.searchParams.get("key") ?? "";
    const contentType = url.searchParams.get("contentType") ?? "";
    const sizeBytes = Number(url.searchParams.get("sizeBytes") ?? "0");
    const expires = Number(url.searchParams.get("expires") ?? "0");
    const sig = url.searchParams.get("sig") ?? "";

    if (
      bucket !== cfg.uploadsBucket ||
      !blobs.verifyUploadSignature(bucket, key, contentType, sizeBytes, expires, sig)
    ) {
      throw new UploadError("Invalid or expired local upload signature.");
    }

    const buf = Buffer.from(await request.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > FREE_TIER_LIMITS.maxUploadBytes) {
      throw new UploadError("Uploaded file is empty or exceeds 40 MB limit.");
    }
    if (buf.byteLength !== sizeBytes) {
      throw new UploadError("Uploaded size does not match presigned size.");
    }

    await blobs.putBytes(bucket, key, buf, contentType);
    return NextResponse.json({ ok: true, key, sizeBytes: buf.byteLength }, { status: 200 });
  } catch (error) {
    return apiErrorResponse(error);
  }
}
