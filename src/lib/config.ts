import { z } from "zod";

export const MAX_INVITED_MEMBERS = 2;

export const FREE_TIER_LIMITS = {
  maxDbMb: 900,
  maxObjectMb: 4096,
  maxActiveRawBooks: 5,
  maxUploadBytes: 40 * 1024 * 1024,
  warningRatio: 0.8,
  blockRatio: 0.95,
} as const;

export type FreeTierLimits = {
  maxDbMb: number;
  maxObjectMb: number;
  maxActiveRawBooks: number;
  maxUploadBytes: number;
  warningRatio: number;
  blockRatio: number;
};

export interface AppConfig {
  appName: string;
  mcpConnectorName: string;
  publicBaseUrl: string;
  publicHostname: string;
  mcpResourceUrl: string;
  mcpAllowedOrigins: string[];
  devAuthBypass: boolean;
  devOwnerEmail: string;
  databaseUrl: string;
  databaseUrlUnpooled: string;
  neonAuthBaseUrl: string;
  neonAuthCookieSecret: string;
  ownerEmails: Set<string>;
  s3EndpointUrl: string;
  s3AccessKeyId: string;
  s3SecretAccessKey: string;
  s3Region: string;
  uploadsBucket: string;
  mediaBucket: string;
  localBlobDir: string;
  localUploadSecret: string;
  opsCheckUrl: string;
  opsCheckToken: string;
}

const booleanEnvSchema = z
  .string()
  .optional()
  .transform((val) => {
    if (!val) return false;
    return ["1", "true", "yes", "on"].includes(val.trim().toLowerCase());
  });

function stripTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function parseCsvList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

let cachedConfig: AppConfig | null = null;

export function resetConfigCache(): void {
  cachedConfig = null;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const devAuthBypass = booleanEnvSchema.parse(env.DEV_AUTH_BYPASS);

  const rawPublicUrl =
    env.PUBLIC_BASE_URL?.trim() ||
    (env.VERCEL_URL?.trim() ? `https://${env.VERCEL_URL.trim()}` : "") ||
    "http://localhost:3000";
  const publicBaseUrl = stripTrailingSlash(rawPublicUrl);

  const isVercelEnv = Boolean(env.VERCEL && env.VERCEL !== "0" && env.VERCEL !== "false");
  const isProdNodeEnv = env.NODE_ENV === "production";
  const isHttpsPublicUrl = publicBaseUrl.toLowerCase().startsWith("https://");

  if (devAuthBypass && (isVercelEnv || isProdNodeEnv || isHttpsPublicUrl)) {
    throw new Error(
      "DEV_AUTH_BYPASS=true is strictly forbidden in production, Vercel, or HTTPS environments."
    );
  }

  let parsedPublicUrl: URL;
  try {
    parsedPublicUrl = new URL(publicBaseUrl);
  } catch {
    throw new Error(`Invalid PUBLIC_BASE_URL: ${publicBaseUrl}`);
  }

  const devOwnerEmail = (env.DEV_OWNER_EMAIL?.trim() || "dev@localhost.test").toLowerCase();
  const ownerEmailList = parseCsvList(env.ALLOWED_EMAILS).map((e) => e.toLowerCase());
  if (devAuthBypass && !ownerEmailList.includes(devOwnerEmail)) {
    ownerEmailList.push(devOwnerEmail);
  }

  const databaseUrl =
    env.DATABASE_URL?.trim() || (devAuthBypass ? "pglite://./var/pglite" : "");
  const databaseUrlUnpooled = env.DATABASE_URL_UNPOOLED?.trim() || databaseUrl;

  const neonAuthBaseUrl = stripTrailingSlash(env.NEON_AUTH_BASE_URL?.trim() || "");
  const neonAuthCookieSecret =
    env.NEON_AUTH_COOKIE_SECRET?.trim() ||
    env.SESSION_SECRET?.trim() ||
    (devAuthBypass ? "dev-only-local-cookie-secret-minimum-32-chars" : "");

  const extraOrigins = parseCsvList(env.MCP_ALLOWED_ORIGINS);
  const mcpAllowedOrigins = Array.from(
    new Set([parsedPublicUrl.origin, "https://gemini.google.com", ...extraOrigins])
  );

  const localUploadSecret =
    neonAuthCookieSecret ||
    env.SESSION_SECRET?.trim() ||
    "dev-only-local-upload-signing-secret-32chars";

  const derivedOpsCheckUrl =
    env.NEON_BRANCH_ID?.trim() && env.NEON_FUNCTION_HOST_SUFFIX?.trim()
      ? `https://${env.NEON_BRANCH_ID.trim()}-opscheck${env.NEON_FUNCTION_HOST_SUFFIX.trim()}/`
      : "";

  return {
    appName: "Sar Oak Sin",
    mcpConnectorName: env.MCP_CONNECTOR_NAME?.trim() || "SarOakSin",
    publicBaseUrl,
    publicHostname: parsedPublicUrl.hostname,
    mcpResourceUrl: `${publicBaseUrl}/mcp`,
    mcpAllowedOrigins,
    devAuthBypass,
    devOwnerEmail,
    databaseUrl,
    databaseUrlUnpooled,
    neonAuthBaseUrl,
    neonAuthCookieSecret,
    ownerEmails: new Set(ownerEmailList),
    s3EndpointUrl: stripTrailingSlash(env.AWS_ENDPOINT_URL_S3?.trim() || ""),
    s3AccessKeyId: env.AWS_ACCESS_KEY_ID?.trim() || "",
    s3SecretAccessKey: env.AWS_SECRET_ACCESS_KEY?.trim() || "",
    s3Region: env.AWS_REGION?.trim() || "auto",
    uploadsBucket: env.S3_UPLOADS_BUCKET?.trim() || env.UPLOADS_BUCKET?.trim() || "uploads",
    mediaBucket: env.S3_MEDIA_BUCKET?.trim() || env.MEDIA_BUCKET?.trim() || "media",
    localBlobDir: env.LOCAL_BLOB_DIR?.trim() || "./var/blobs",
    localUploadSecret,
    opsCheckUrl: env.OPS_CHECK_URL?.trim() || derivedOpsCheckUrl,
    opsCheckToken: env.OPS_CHECK_TOKEN?.trim() || "",
  };
}

export function getConfig(): AppConfig {
  if (!cachedConfig) {
    cachedConfig = loadConfig();
  }
  return cachedConfig;
}

export function assertAuthRuntimeConfigured(cfg: AppConfig): void {
  if (cfg.devAuthBypass) {
    return;
  }
  const missing: string[] = [];
  if (!cfg.databaseUrl) missing.push("DATABASE_URL");
  if (!cfg.neonAuthBaseUrl) missing.push("NEON_AUTH_BASE_URL");
  if (!cfg.neonAuthCookieSecret || cfg.neonAuthCookieSecret.length < 32) {
    missing.push("NEON_AUTH_COOKIE_SECRET (>=32 chars)");
  }
  if (cfg.ownerEmails.size === 0) missing.push("ALLOWED_EMAILS");
  if (missing.length > 0) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
}

export function hasS3Credentials(cfg: AppConfig): boolean {
  return Boolean(cfg.s3EndpointUrl && cfg.s3AccessKeyId && cfg.s3SecretAccessKey);
}
