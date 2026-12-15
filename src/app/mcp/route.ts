import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { createMcpTokenVerifier, type VerifierDeps } from "@/lib/auth/mcp-verifier";
import { getConfig, type AppConfig } from "@/lib/config";
import type { BookService } from "@/lib/services/books";
import { registerSarOakTools } from "@/mcp/tools";

export const dynamic = "force-dynamic";

function resolveCorsOrigin(request: Request, cfg: AppConfig): string {
  const origin = request.headers.get("origin");
  if (!origin) return "*";
  if (cfg.mcpAllowedOrigins.includes(origin)) {
    return origin;
  }
  return "*";
}

function applyMcpCorsHeaders(
  request: Request,
  response: Response,
  cfg: AppConfig
): Response {
  const headers = new Headers(response.headers);
  const allowOrigin = resolveCorsOrigin(request, cfg);
  headers.set("Access-Control-Allow-Origin", allowOrigin);
  if (allowOrigin !== "*") {
    headers.append("Vary", "Origin");
  }
  headers.set("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  headers.set(
    "Access-Control-Allow-Headers",
    "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id"
  );
  headers.set(
    "Access-Control-Expose-Headers",
    "WWW-Authenticate, Mcp-Session-Id"
  );
  headers.set("Access-Control-Max-Age", "86400");

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function createSarOakMcpRouteHandlers(options: {
  cfg?: AppConfig;
  resolveService?: () => Promise<BookService>;
  verifierDeps?: VerifierDeps;
} = {}) {
  const baseHandler = createMcpHandler(
    (server) => {
      registerSarOakTools(server, options.resolveService);
    },
    {
      serverInfo: {
        name: "sar-oak-sin",
        version: "3.0.0",
      },
      telemetry: false,
    }
  );

  const handleRequest = async (req: Request): Promise<Response> => {
    const cfg = options.cfg ?? getConfig();
    const verifier = createMcpTokenVerifier(cfg, options.verifierDeps);
    const authed = withMcpAuth(baseHandler, verifier, {
      required: true,
      requiredScopes: ["openid", "email"],
      resourceMetadataPath: "/.well-known/oauth-protected-resource/mcp",
      resourceUrl: cfg.publicBaseUrl,
    });
    const res = await authed(req);
    return applyMcpCorsHeaders(req, res, cfg);
  };

  const handleOptions = (req: Request): Response => {
    const cfg = options.cfg ?? getConfig();
    return applyMcpCorsHeaders(req, new Response(null, { status: 204 }), cfg);
  };

  return {
    GET: handleRequest,
    POST: handleRequest,
    DELETE: handleRequest,
    OPTIONS: handleOptions,
  };
}

const routeHandlers = createSarOakMcpRouteHandlers();

export const GET = routeHandlers.GET;
export const POST = routeHandlers.POST;
export const DELETE = routeHandlers.DELETE;
export const OPTIONS = routeHandlers.OPTIONS;
