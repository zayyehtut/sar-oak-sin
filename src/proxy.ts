import { NextResponse, type NextRequest } from "next/server";
import { getNeonAuth, sanitizeNextPath } from "@/lib/auth/server";
import { getConfig } from "@/lib/config";

export async function proxy(request: NextRequest) {
  const cfg = getConfig();
  if (cfg.devAuthBypass) {
    return NextResponse.next();
  }

  const pathname = request.nextUrl.pathname;
  const search = request.nextUrl.search;

  const middleware = getNeonAuth().middleware({
    loginUrl: "/auth/sign-in",
    publicRoutes: ["/mcp", "/.well-known", "/auth/consent"],
  });

  const response = await middleware(request);

  // Preserve exact deep link (e.g., /read/bookId/3) on unauthenticated redirects
  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (location) {
      try {
        const dest = new URL(location, request.url);
        if (dest.pathname === "/auth/sign-in" && !dest.searchParams.has("next")) {
          const safeNext = sanitizeNextPath(`${pathname}${search}`, "/");
          if (safeNext !== "/") {
            dest.searchParams.set("next", safeNext);
            const headers = new Headers(response.headers);
            headers.set("location", dest.toString());
            return new NextResponse(null, { status: 303, headers });
          }
        }
      } catch {
        // leave original redirect intact
      }
    }
  }

  return response;
}

export const config = {
  matcher: ["/", "/book/:path*", "/read/:path*"],
};
