import { generateProtectedResourceMetadata } from "mcp-handler";
import { getConfig } from "@/lib/config";

export const dynamic = "force-dynamic";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Max-Age": "86400",
};

export function buildProtectedResourceResponse(): Response {
  const cfg = getConfig();
  const metadata = generateProtectedResourceMetadata({
    authServerUrls: cfg.neonAuthBaseUrl ? [cfg.neonAuthBaseUrl] : [],
    resourceUrl: cfg.mcpResourceUrl,
    additionalMetadata: {
      resource_name: cfg.appName,
      scopes_supported: ["openid", "email"],
      bearer_methods_supported: ["header"],
    },
  });

  return new Response(JSON.stringify(metadata), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "max-age=300",
    },
  });
}

export function buildProtectedResourceOptionsResponse(): Response {
  return new Response(null, {
    status: 204,
    headers: CORS_HEADERS,
  });
}

export function GET() {
  return buildProtectedResourceResponse();
}

export function OPTIONS() {
  return buildProtectedResourceOptionsResponse();
}
