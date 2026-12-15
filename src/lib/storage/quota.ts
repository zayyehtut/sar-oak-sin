import type { AppDb } from "@/db";
import { getStorageTotals } from "@/db/repository";
import { FREE_TIER_LIMITS, type FreeTierLimits } from "@/lib/config";
import { QuotaExceededError } from "@/lib/errors";

export interface QuotaStatus {
  dbBytes: number;
  dbMb: number;
  appDbMb: number;
  maxDbMb: number;
  dbPercent: number;
  objectBytes: number;
  objectMb: number;
  maxObjectMb: number;
  objectPercent: number;
  activeRawBooks: number;
  maxActiveRawBooks: number;
  completedWithSources: number;
  percentUsed: number;
  warnThreshold: boolean;
  blockUpload: boolean;
  nudgeMessage: string | null;
}

export async function computeQuotaStatus(
  db: AppDb,
  ownerEmail: string,
  limits: FreeTierLimits = FREE_TIER_LIMITS
): Promise<QuotaStatus> {
  const totals = await getStorageTotals(db, ownerEmail);

  const dbMb = Number((totals.dbBytes / (1024 * 1024)).toFixed(2));
  const appDbMb = Number((totals.appBytes / (1024 * 1024)).toFixed(2));
  const totalObjectBytes = totals.sourceBytes + totals.assetBytes + totals.pendingBytes;
  const objectMb = Number((totalObjectBytes / (1024 * 1024)).toFixed(2));

  const maxDbBytes = limits.maxDbMb * 1024 * 1024;
  const maxObjectBytes = limits.maxObjectMb * 1024 * 1024;

  const dbRatio = maxDbBytes > 0 ? totals.dbBytes / maxDbBytes : 0;
  const objectRatio = maxObjectBytes > 0 ? totalObjectBytes / maxObjectBytes : 0;

  const dbPercent = Number(Math.min(100, dbRatio * 100).toFixed(1));
  const objectPercent = Number(Math.min(100, objectRatio * 100).toFixed(1));
  const percentUsed = Number(Math.min(100, Math.max(dbRatio, objectRatio) * 100).toFixed(1));

  const slotsWarning =
    limits.maxActiveRawBooks > 0 &&
    totals.activeRawBooks >= Math.max(1, limits.maxActiveRawBooks - 1);
  const storageWarning = Math.max(dbRatio, objectRatio) >= limits.warningRatio;
  const warnThreshold = slotsWarning || storageWarning;

  const blockSlots = totals.activeRawBooks >= limits.maxActiveRawBooks;
  const blockBytes = Math.max(dbRatio, objectRatio) >= limits.blockRatio;
  const blockUpload = blockSlots || blockBytes;

  let nudgeMessage: string | null = null;
  if (blockSlots) {
    nudgeMessage = `စာအုပ်အစိမ်း ${totals.activeRawBooks}/${limits.maxActiveRawBooks} အုပ် ပြည့်နေပါပြီ။ အသစ်တင်ရန် ပြီးစီးသည့်စာအုပ်ဖိုင် ရှင်းလင်းပါ သို့မဟုတ် မလိုအပ်သည့်စာအုပ် ဖျက်ပါ။`;
  } else if (blockBytes) {
    nudgeMessage = `Free-tier storage (${percentUsed}%) ပြည့်လုနီးနေပါပြီ။ နေရာလွတ်စေရန် ပြီးစီးသည့်စာအုပ်ဖိုင်များ ရှင်းလင်းပါ။`;
  } else if (slotsWarning) {
    nudgeMessage = `စာအုပ်အစိမ်းနေရာ ${totals.activeRawBooks}/${limits.maxActiveRawBooks} အုပ် သုံးထားပါသည်။`;
  } else if (storageWarning) {
    nudgeMessage = `သိမ်းဆည်းမှုပမာဏ ${percentUsed}% သုံးထားပါသည်။`;
  }

  return {
    dbBytes: totals.dbBytes,
    dbMb,
    appDbMb,
    maxDbMb: limits.maxDbMb,
    dbPercent,
    objectBytes: totalObjectBytes,
    objectMb,
    maxObjectMb: limits.maxObjectMb,
    objectPercent,
    activeRawBooks: totals.activeRawBooks,
    maxActiveRawBooks: limits.maxActiveRawBooks,
    completedWithSources: totals.completedWithSources,
    percentUsed,
    warnThreshold,
    blockUpload,
    nudgeMessage,
  };
}

export async function assertUploadAllowed(
  db: AppDb,
  ownerEmail: string,
  expectedBytes: number,
  limits: FreeTierLimits = FREE_TIER_LIMITS
): Promise<QuotaStatus> {
  if (expectedBytes <= 0) {
    throw new QuotaExceededError("Upload size must be positive.");
  }
  if (expectedBytes > limits.maxUploadBytes) {
    const maxMb = Math.round(limits.maxUploadBytes / (1024 * 1024));
    throw new QuotaExceededError(
      `ဖိုင်ဆိုဒ် ${maxMb} MB ထက် မကျော်ရပါ။`
    );
  }

  const status = await computeQuotaStatus(db, ownerEmail, limits);
  if (status.activeRawBooks >= limits.maxActiveRawBooks) {
    throw new QuotaExceededError(
      `စာအုပ်အစိမ်း ${status.activeRawBooks}/${limits.maxActiveRawBooks} အုပ် ပြည့်နေပါပြီ — စာအုပ်အဟောင်းဖျက်ပြီး သို့မဟုတ် Free Space နှိပ်ပြီးမှ အသစ်တင်ပါ။`
    );
  }

  const maxDbBytes = limits.maxDbMb * 1024 * 1024;
  const maxObjectBytes = limits.maxObjectMb * 1024 * 1024;
  const dbRatio = maxDbBytes > 0 ? status.dbBytes / maxDbBytes : 0;
  const projectedObjectRatio =
    maxObjectBytes > 0 ? (status.objectBytes + expectedBytes) / maxObjectBytes : 0;

  if (dbRatio >= limits.blockRatio || projectedObjectRatio >= limits.blockRatio) {
    throw new QuotaExceededError(
      "Free-tier storage ceiling (95%) ကျော်နေပါပြီ — Free Space နှိပ်ပြီး နေရာရှင်းလင်းပါ။"
    );
  }

  return status;
}
