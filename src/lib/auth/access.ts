import { getDb, type AppDb } from "@/db";
import { isEmailInvited } from "@/db/repository";
import { getConfig, type AppConfig } from "@/lib/config";

export function isSuperAdminEmail(
  email: string,
  cfg: AppConfig = getConfig()
): boolean {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return cfg.ownerEmails.has(normalized);
}

export async function checkEmailAccess(
  email: string,
  cfg: AppConfig = getConfig(),
  dbOverride?: AppDb
): Promise<{ allowed: boolean; isAdmin: boolean }> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) {
    return { allowed: false, isAdmin: false };
  }

  if (isSuperAdminEmail(normalized, cfg)) {
    return { allowed: true, isAdmin: true };
  }

  if (!dbOverride && !cfg.databaseUrl) {
    return { allowed: false, isAdmin: false };
  }

  const db = dbOverride ?? (await getDb());
  const invited = await isEmailInvited(db, normalized);
  return { allowed: invited, isAdmin: false };
}
