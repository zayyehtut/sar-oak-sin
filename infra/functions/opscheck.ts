import { timingSafeEqual } from "node:crypto";

/**
 * Off-path Neon Functions health endpoint.
 *
 * The Next.js app calls this through /api/health/functions; it never touches
 * book data. Requiring OPS_CHECK_TOKEN keeps the public Function URL from
 * being an open compute endpoint.
 */
function matchesBearerToken(provided: string | null, expected: string): boolean {
  if (!provided) {
    return false;
  }
  const expectedHeader = `Bearer ${expected}`;
  const providedBuf = Buffer.from(provided, "utf8");
  const expectedBuf = Buffer.from(expectedHeader, "utf8");
  if (providedBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(providedBuf, expectedBuf);
}

export default async function opscheck(request: Request): Promise<Response> {
  const expected = process.env.OPS_CHECK_TOKEN?.trim();
  if (!expected) {
    return Response.json({ error: "misconfigured" }, { status: 503 });
  }
  const provided = request.headers.get("authorization");
  if (!matchesBearerToken(provided, expected)) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  return Response.json({
    ok: true,
    service: "sar-oak-sin",
    function: "opscheck",
    branch: process.env.NEON_BRANCH ?? null,
  });
}
