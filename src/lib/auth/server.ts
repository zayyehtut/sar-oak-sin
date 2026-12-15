import { createNeonAuth, type NeonAuth } from "@neon/auth/next/server";
import { assertAuthRuntimeConfigured, getConfig } from "@/lib/config";
import { ForbiddenError } from "@/lib/errors";

export interface OwnerSession {
  email: string;
  name: string;
  isDevBypass: boolean;
}

const globalForAuth = globalThis as unknown as {
  __sarOakNeonAuth?: NeonAuth;
  __sarOakNeonAuthKey?: string;
};

export function getNeonAuth(): NeonAuth {
  const cfg = getConfig();
  assertAuthRuntimeConfigured(cfg);
  const key = `${cfg.neonAuthBaseUrl}|${cfg.neonAuthCookieSecret}`;
  if (globalForAuth.__sarOakNeonAuth && globalForAuth.__sarOakNeonAuthKey === key) {
    return globalForAuth.__sarOakNeonAuth;
  }
  const instance = createNeonAuth({
    baseUrl: cfg.neonAuthBaseUrl,
    cookies: {
      secret: cfg.neonAuthCookieSecret,
      sessionDataTtl: 300,
      sameSite: "lax",
    },
  });
  globalForAuth.__sarOakNeonAuth = instance;
  globalForAuth.__sarOakNeonAuthKey = key;
  return instance;
}

export function sanitizeNextPath(raw: string | null | undefined, fallback = "/"): string {
  if (!raw) return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.startsWith("/\\")) {
    return fallback;
  }
  if (/[\r\n\0]/.test(trimmed)) {
    return fallback;
  }
  return trimmed;
}

export async function getOwnerSession(): Promise<OwnerSession | null> {
  const cfg = getConfig();
  if (cfg.devAuthBypass) {
    return {
      email: cfg.devOwnerEmail,
      name: "Local Dev",
      isDevBypass: true,
    };
  }

  assertAuthRuntimeConfigured(cfg);
  try {
    const auth = getNeonAuth();
    const res = await auth.getSession();
    const user = res?.data?.user;
    if (!user?.email) {
      return null;
    }
    const email = user.email.trim().toLowerCase();
    if (user.emailVerified === false) {
      return null;
    }
    if (cfg.ownerEmails.size > 0 && !cfg.ownerEmails.has(email)) {
      return null;
    }
    return {
      email,
      name: user.name?.trim() || email,
      isDevBypass: false,
    };
  } catch {
    return null;
  }
}

export function assertSameOriginCsrf(request: Request): void {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return;
  }

  const cfg = getConfig();
  const expectedOrigin = new URL(cfg.publicBaseUrl).origin;
  const secFetchSite = request.headers.get("sec-fetch-site");
  if (secFetchSite && secFetchSite !== "same-origin" && secFetchSite !== "none") {
    throw new ForbiddenError("Cross-site state mutation blocked (Sec-Fetch-Site).");
  }

  const origin = request.headers.get("origin");
  if (origin) {
    if (origin !== expectedOrigin) {
      // Allow local dev aliasing between localhost and 127.0.0.1 if both are http local
      const allowedLocal =
        cfg.devAuthBypass &&
        (origin.startsWith("http://localhost:") || origin.startsWith("http://127.0.0.1:"));
      if (!allowedLocal) {
        throw new ForbiddenError("Cross-origin state mutation blocked.");
      }
    }
    return;
  }

  const referer = request.headers.get("referer");
  if (referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (refOrigin !== expectedOrigin) {
        const allowedLocal =
          cfg.devAuthBypass &&
          (refOrigin.startsWith("http://localhost:") ||
            refOrigin.startsWith("http://127.0.0.1:"));
        if (!allowedLocal) {
          throw new ForbiddenError("Cross-origin referer blocked.");
        }
      }
    } catch {
      throw new ForbiddenError("Invalid referer header.");
    }
  }
}
