import type { AuthInfo } from "@modelcontextprotocol/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { checkEmailAccess } from "@/lib/auth/access";
import { getConfig, type AppConfig } from "@/lib/config";

interface CachedUserInfo {
  sub: string;
  email: string;
  emailVerified: boolean;
  expiresAtMs: number;
}

const USERINFO_CACHE_MAX = 256;
const USERINFO_CACHE_TTL_MS = 5 * 60 * 1000;

export class BoundedUserInfoCache {
  private readonly store = new Map<string, CachedUserInfo>();

  get(token: string, nowMs = Date.now()): CachedUserInfo | null {
    const entry = this.store.get(token);
    if (!entry) return null;
    if (entry.expiresAtMs <= nowMs) {
      this.store.delete(token);
      return null;
    }
    // refresh LRU order
    this.store.delete(token);
    this.store.set(token, entry);
    return entry;
  }

  set(token: string, entry: CachedUserInfo): void {
    if (this.store.has(token)) {
      this.store.delete(token);
    } else if (this.store.size >= USERINFO_CACHE_MAX) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(token, entry);
  }

  clear(): void {
    this.store.clear();
  }
}

export interface VerifierDeps {
  jwks?: ReturnType<typeof createRemoteJWKSet>;
  fetchImpl?: typeof fetch;
  cache?: BoundedUserInfoCache;
  nowMs?: () => number;
  isEmailAllowed?: (email: string) => Promise<boolean>;
}

const globalCache = new BoundedUserInfoCache();
const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function getDefaultJwks(jwksUrl: string): ReturnType<typeof createRemoteJWKSet> {
  let jwks = jwksCache.get(jwksUrl);
  if (!jwks) {
    jwks = createRemoteJWKSet(new URL(jwksUrl));
    jwksCache.set(jwksUrl, jwks);
  }
  return jwks;
}

function normalizeUrlForAudience(value: string): string {
  return value.trim().replace(/\/+$/, "");
}

function audienceMatches(audClaim: string | string[] | undefined, expectedResource: string): boolean {
  if (!audClaim) return false;
  const normalizedExpected = normalizeUrlForAudience(expectedResource);
  const candidates = Array.isArray(audClaim) ? audClaim : [audClaim];
  return candidates.some((aud) => normalizeUrlForAudience(aud) === normalizedExpected);
}

export function createMcpTokenVerifier(
  cfg: AppConfig = getConfig(),
  deps: VerifierDeps = {}
) {
  const cache = deps.cache ?? globalCache;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const nowMsFn = deps.nowMs ?? Date.now;

  return async function verifyMcpToken(
    _req: Request,
    bearerToken?: string
  ): Promise<AuthInfo | undefined> {
    if (cfg.devAuthBypass) {
      return {
        token: bearerToken || "dev-bypass",
        clientId: "dev-local",
        scopes: ["openid", "email"],
        expiresAt: Math.floor(nowMsFn() / 1000) + 3600,
        resource: new URL(cfg.mcpResourceUrl),
        extra: {
          email: cfg.devOwnerEmail,
          sub: "dev-local",
        },
      };
    }

    if (!bearerToken) {
      return undefined;
    }
    if (!cfg.neonAuthBaseUrl) {
      console.warn("[mcp-auth] NEON_AUTH_BASE_URL is not configured.");
      return undefined;
    }

    const jwksUrl = `${cfg.neonAuthBaseUrl}/.well-known/jwks.json`;
    const jwks = deps.jwks ?? getDefaultJwks(jwksUrl);

    let sub = "";
    let clientId = "mcp-client";
    let scopes: string[] = [];
    let exp: number | undefined;
    let payloadEmail = "";
    let payloadEmailVerified = false;

    try {
      const { payload } = await jwtVerify(bearerToken, jwks, {
        issuer: cfg.neonAuthBaseUrl,
        algorithms: ["EdDSA"],
      });

      if (!audienceMatches(payload.aud, cfg.mcpResourceUrl)) {
        console.warn("[mcp-auth] Rejected token: audience mismatch", {
          expected: cfg.mcpResourceUrl,
        });
        return undefined;
      }

      sub = typeof payload.sub === "string" ? payload.sub.trim() : "";
      if (!sub) {
        console.warn("[mcp-auth] Rejected token: missing sub claim");
        return undefined;
      }

      if (typeof payload.client_id === "string" && payload.client_id.trim()) {
        clientId = payload.client_id.trim();
      } else if (typeof payload.azp === "string" && payload.azp.trim()) {
        clientId = payload.azp.trim();
      }

      const rawScope =
        typeof payload.scope === "string"
          ? payload.scope
          : Array.isArray(payload.scp)
            ? payload.scp.join(" ")
            : "";
      scopes = rawScope
        .split(/\s+/)
        .map((s) => s.trim())
        .filter(Boolean);

      exp = typeof payload.exp === "number" ? payload.exp : undefined;
      if (typeof payload.email === "string") {
        payloadEmail = payload.email.trim().toLowerCase();
      }
      if (typeof payload.email_verified === "boolean") {
        payloadEmailVerified = payload.email_verified;
      }
    } catch (error) {
      console.warn("[mcp-auth] Rejected token: JWT verification failed", {
        reason: error instanceof Error ? error.message : String(error),
      });
      return undefined;
    }

    // Resolve authoritative email + subject via /oauth2/userinfo (cached briefly, bounded LRU)
    const now = nowMsFn();
    let userInfo = cache.get(bearerToken, now);
    if (!userInfo) {
      const userinfoUrl = `${cfg.neonAuthBaseUrl}/oauth2/userinfo`;
      try {
        const resp = await fetchImpl(userinfoUrl, {
          headers: { Authorization: `Bearer ${bearerToken}` },
        });
        if (!resp.ok) {
          console.warn("[mcp-auth] Rejected token: /oauth2/userinfo failed", {
            status: resp.status,
          });
          return undefined;
        }
        const json = (await resp.json()) as Record<string, unknown>;
        const infoSub = typeof json.sub === "string" ? json.sub.trim() : "";
        const infoEmail =
          typeof json.email === "string" ? json.email.trim().toLowerCase() : "";
        const infoVerified = json.email_verified === true;

        // STRICT sub enforcement: never allow empty/omitted sub to pass!
        if (!infoSub || infoSub !== sub) {
          console.warn("[mcp-auth] Rejected token: userinfo sub mismatch or missing");
          return undefined;
        }
        const resolvedEmail = infoEmail || payloadEmail;
        const resolvedVerified =
          typeof json.email_verified === "boolean"
            ? infoVerified
            : payloadEmailVerified;

        const tokenRemainingMs =
          exp !== undefined ? Math.max(0, exp * 1000 - now) : USERINFO_CACHE_TTL_MS;
        userInfo = {
          sub: infoSub,
          email: resolvedEmail,
          emailVerified: resolvedVerified,
          expiresAtMs: now + Math.min(USERINFO_CACHE_TTL_MS, tokenRemainingMs),
        };
        cache.set(bearerToken, userInfo);
      } catch (error) {
        console.warn("[mcp-auth] Rejected token: userinfo network error", {
          reason: error instanceof Error ? error.message : String(error),
        });
        return undefined;
      }
    }

    if (!userInfo.email || !userInfo.emailVerified) {
      console.warn("[mcp-auth] Rejected token: missing or unverified email");
      return undefined;
    }
    const allowed = deps.isEmailAllowed
      ? await deps.isEmailAllowed(userInfo.email)
      : (await checkEmailAccess(userInfo.email, cfg)).allowed;
    if (!allowed) {
      console.warn("[mcp-auth] Rejected token: email not authorized");
      return undefined;
    }

    return {
      token: bearerToken,
      clientId,
      scopes,
      expiresAt: exp,
      resource: new URL(cfg.mcpResourceUrl),
      extra: {
        email: userInfo.email,
        sub: userInfo.sub,
      },
    };
  };
}
