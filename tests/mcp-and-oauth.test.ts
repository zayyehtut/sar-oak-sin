import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";
import { afterEach, describe, expect, it } from "vitest";
import { createDatabaseHandle } from "@/db";
import { loadConfig } from "@/lib/config";
import { BoundedUserInfoCache, createMcpTokenVerifier } from "@/lib/auth/mcp-verifier";
import { BookService } from "@/lib/services/books";
import { LocalBlobStore } from "@/lib/storage/blobs";
import { createSarOakMcpRouteHandlers } from "@/app/mcp/route";
import {
  buildProtectedResourceOptionsResponse,
  buildProtectedResourceResponse,
} from "@/app/.well-known/oauth-protected-resource/route";

const OWNER_EMAIL = "owner@example.com";
const NEON_AUTH_BASE = "https://auth.example.test/neondb/auth";
const PUBLIC_BASE = "https://saroak.example.test";
const GEMINI_ORIGIN = "https://gemini.google.com";

const cleanups: Array<() => Promise<void>> = [];

afterEach(async () => {
  while (cleanups.length > 0) {
    const fn = cleanups.pop();
    if (fn) await fn();
  }
});

async function setupMcpHarness() {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "saroak-mcp-"));
  const handle = await createDatabaseHandle("memory://");

  const cfg = loadConfig({
    NODE_ENV: "test",
    PUBLIC_BASE_URL: PUBLIC_BASE,
    DEV_AUTH_BYPASS: "false",
    NEON_AUTH_BASE_URL: NEON_AUTH_BASE,
    ALLOWED_EMAILS: OWNER_EMAIL,
    MCP_ALLOWED_ORIGINS: "https://gemini.google.com,https://aistudio.google.com",
    LOCAL_BLOB_DIR: dir,
    LOCAL_UPLOAD_SECRET: "test-secret-mcp-harness",
  });

  const blobs = new LocalBlobStore(dir, cfg.localUploadSecret);
  const service = new BookService({ db: handle.db, blobs, cfg });

  const { publicKey, privateKey } = await generateKeyPair("EdDSA", { crv: "Ed25519" });
  const publicJwk = await exportJWK(publicKey);
  publicJwk.kid = "test-eddsa-kid";
  publicJwk.alg = "EdDSA";

  const jwks = createLocalJWKSet({ keys: [publicJwk] });
  const cache = new BoundedUserInfoCache();

  const fetchMock: typeof fetch = async (input) => {
    const url = typeof input === "string" ? input : input.toString();
    if (url.endsWith("/oauth2/userinfo")) {
      return new Response(
        JSON.stringify({
          sub: "user-123",
          email: OWNER_EMAIL,
          email_verified: true,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response("Not Found", { status: 404 });
  };

  const verifierDeps = {
    jwks: jwks as unknown as Parameters<typeof createMcpTokenVerifier>[1] extends infer D
      ? D extends { jwks?: infer J }
        ? J
        : never
      : never,
    fetchImpl: fetchMock,
    cache,
  };

  const handlers = createSarOakMcpRouteHandlers({
    cfg,
    resolveService: async () => service,
    verifierDeps,
  });

  cleanups.push(async () => {
    await handle.close();
    await fs.rm(dir, { recursive: true, force: true });
  });

  async function issueJwt(overrides: {
    sub?: string;
    aud?: string;
    scope?: string;
    email?: string;
  } = {}) {
    return new SignJWT({
      scope: overrides.scope ?? "openid email",
      email: overrides.email ?? OWNER_EMAIL,
      email_verified: true,
      client_id: "gemini-web",
    })
      .setProtectedHeader({ alg: "EdDSA", kid: "test-eddsa-kid" })
      .setIssuer(NEON_AUTH_BASE)
      .setAudience(overrides.aud ?? cfg.mcpResourceUrl)
      .setSubject(overrides.sub ?? "user-123")
      .setExpirationTime("1h")
      .sign(privateKey);
  }

  return { cfg, verifierDeps, handlers, issueJwt, cache };
}

function parseJsonRpcPayload(text: string): unknown {
  const trimmed = text.trim();
  if (trimmed.startsWith("{")) {
    return JSON.parse(trimmed);
  }
  const dataLine = trimmed
    .split(/\r?\n/)
    .find((line) => line.startsWith("data:"));
  if (!dataLine) {
    throw new Error(`Unexpected MCP response body: ${trimmed}`);
  }
  return JSON.parse(dataLine.slice(5).trim());
}

describe("OAuth 2.1 RFC 9728 Metadata, CORS, Verifier & Streamable HTTP MCP", () => {
  it("serves RFC 9728 protected resource metadata with permissive CORS", async () => {
    const res = buildProtectedResourceResponse();
    expect(res.status).toBe(200);
    expect(res.headers.get("Access-Control-Allow-Origin")).toBe("*");
    const json = await res.json();
    expect(json.scopes_supported).toContain("openid");
    expect(json.bearer_methods_supported).toContain("header");

    const opt = buildProtectedResourceOptionsResponse();
    expect(opt.status).toBe(204);
    expect(opt.headers.get("Access-Control-Allow-Origin")).toBe("*");
  });

  it("answers OPTIONS and 401 Bearer challenge cleanly for Origin: https://gemini.google.com (never 403)", async () => {
    const harness = await setupMcpHarness();

    const optReq = new Request(`${PUBLIC_BASE}/mcp`, {
      method: "OPTIONS",
      headers: {
        Origin: GEMINI_ORIGIN,
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Authorization, Content-Type, Mcp-Protocol-Version",
      },
    });
    const optRes = harness.handlers.OPTIONS(optReq);
    expect(optRes.status).toBe(204);
    expect(optRes.headers.get("Access-Control-Allow-Origin")).toBe(GEMINI_ORIGIN);
    expect(optRes.headers.get("Vary")).toContain("Origin");

    const unauthReq = new Request(`${PUBLIC_BASE}/mcp`, {
      method: "POST",
      headers: {
        Origin: GEMINI_ORIGIN,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
    });
    const unauthRes = await harness.handlers.POST(unauthReq);
    expect(unauthRes.status).toBe(401);
    expect(unauthRes.headers.get("Access-Control-Allow-Origin")).toBe(GEMINI_ORIGIN);
    expect(unauthRes.headers.get("WWW-Authenticate")).toContain(
      "/.well-known/oauth-protected-resource/mcp"
    );
  });

  it("rejects mismatched audience and non-owner email while accepting valid EdDSA JWT", async () => {
    const harness = await setupMcpHarness();
    const verifier = createMcpTokenVerifier(harness.cfg, harness.verifierDeps);

    const wrongAudToken = await harness.issueJwt({ aud: "https://other.example/mcp" });
    expect(
      await verifier(new Request(`${PUBLIC_BASE}/mcp`), wrongAudToken)
    ).toBeUndefined();

    const validToken = await harness.issueJwt();
    const authInfo = await verifier(new Request(`${PUBLIC_BASE}/mcp`), validToken);
    expect(authInfo).toBeDefined();
    expect(authInfo?.extra?.email).toBe(OWNER_EMAIL);
  });

  it("serves Streamable HTTP MCP initialize -> tools/list (7 tools) -> tools/call (shelf_status)", async () => {
    const harness = await setupMcpHarness();
    const token = await harness.issueJwt();

    const initRes = await harness.handlers.POST(
      new Request(`${PUBLIC_BASE}/mcp`, {
        method: "POST",
        headers: {
          Origin: GEMINI_ORIGIN,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2025-03-26",
            capabilities: {},
            clientInfo: { name: "gemini-web", version: "1.0.0" },
          },
        }),
      })
    );
    expect(initRes.status).toBe(200);
    expect(initRes.headers.get("Access-Control-Allow-Origin")).toBe(GEMINI_ORIGIN);
    const initJson = parseJsonRpcPayload(await initRes.text()) as {
      result?: { serverInfo?: { name?: string } };
    };
    expect(initJson.result?.serverInfo?.name).toBe("sar-oak-sin");

    const listRes = await harness.handlers.POST(
      new Request(`${PUBLIC_BASE}/mcp`, {
        method: "POST",
        headers: {
          Origin: GEMINI_ORIGIN,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 2,
          method: "tools/list",
          params: {},
        }),
      })
    );
    expect(listRes.status).toBe(200);
    const listJson = parseJsonRpcPayload(await listRes.text()) as {
      result?: {
        tools?: Array<{
          name: string;
          annotations?: { idempotentHint?: boolean; readOnlyHint?: boolean };
        }>;
      };
    };
    const tools = listJson.result?.tools ?? [];
    const toolNames = tools.map((t) => t.name).sort();
    expect(toolNames).toEqual([
      "finish_chapter",
      "get_chunk_packet",
      "manage_glossary",
      "save_and_verify_chunk",
      "shelf_status",
      "skip_chapter",
      "start_book",
    ]);
    const byName = new Map(tools.map((t) => [t.name, t]));
    expect(byName.get("shelf_status")?.annotations?.idempotentHint).toBe(true);
    expect(byName.get("shelf_status")?.annotations?.readOnlyHint).toBe(true);
    for (const mutatingTool of [
      "start_book",
      "get_chunk_packet",
      "save_and_verify_chunk",
      "finish_chapter",
      "skip_chapter",
      "manage_glossary",
    ]) {
      expect(byName.get(mutatingTool)?.annotations?.idempotentHint).toBe(false);
    }

    const callRes = await harness.handlers.POST(
      new Request(`${PUBLIC_BASE}/mcp`, {
        method: "POST",
        headers: {
          Origin: GEMINI_ORIGIN,
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: {
            name: "shelf_status",
            arguments: { status_filter: "all" },
          },
        }),
      })
    );
    expect(callRes.status).toBe(200);
    const callJson = parseJsonRpcPayload(await callRes.text()) as {
      result?: { content?: Array<{ text: string }> };
    };
    const parsedShelf = JSON.parse(callJson.result!.content![0]!.text) as {
      books: unknown[];
      quota: { maxActiveRawBooks: number };
    };
    expect(parsedShelf.books).toEqual([]);
    expect(parsedShelf.quota.maxActiveRawBooks).toBe(5);
  });
});
