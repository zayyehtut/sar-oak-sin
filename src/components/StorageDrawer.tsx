"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  Download,
  HardDrive,
  Languages,
  LogOut,
  Moon,
  Sparkles,
  Sun,
  Sunset,
  X,
} from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { useUiLang } from "@/lib/i18n";
import { clearAllOfflineData } from "@/lib/offline-idb";
import { setThemePref, useReaderPrefs, type ThemeOption } from "@/lib/reader-prefs";
import type { QuotaStatus } from "@/lib/storage/quota";

export interface StorageDrawerProps {
  open: boolean;
  onClose: () => void;
  quota: QuotaStatus;
  ownerEmail: string;
  mcpUrl?: string;
  onPruned: () => void;
}

function fallbackCopyMcpUrl(text: string): boolean {
  try {
    const el = document.createElement("textarea");
    el.value = text;
    el.setAttribute("readonly", "");
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

export function StorageDrawer({
  open,
  onClose,
  quota,
  ownerEmail,
  mcpUrl,
  onPruned,
}: StorageDrawerProps) {
  const router = useRouter();
  const { lang, setLang, t } = useUiLang();
  const { theme } = useReaderPrefs();
  const [pruning, setPruning] = useState(false);
  const [pruneMsg, setPruneMsg] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (!open) return null;

  const resolvedMcpUrl = mcpUrl?.trim() || "https://sar-oak-sin.vercel.app/mcp";

  async function handleCopyMcpUrl() {
    let ok = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(resolvedMcpUrl);
        ok = true;
      }
    } catch {
      ok = false;
    }
    if (!ok) {
      ok = fallbackCopyMcpUrl(resolvedMcpUrl);
    }
    if (ok) {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2400);
    }
  }

  function applyTheme(next: ThemeOption) {
    setThemePref(next);
  }

  async function handlePrune() {
    setPruning(true);
    setPruneMsg(null);
    try {
      const res = await fetch("/api/books/prune-sources", {
        method: "POST",
        headers: { Accept: "application/json" },
      });
      const data = (await res.json()) as {
        removedSources?: number;
        freedBytes?: number;
        detail?: string;
      };
      if (!res.ok) {
        setPruneMsg(data.detail ?? "ရှင်းလင်းရာတွင် အခက်အခဲရှိနေပါသည်။");
      } else {
        const freedMb = ((data.freedBytes ?? 0) / (1024 * 1024)).toFixed(2);
        setPruneMsg(
          lang === "my"
            ? `ပြီးစီးသည့်ဖိုင် ${data.removedSources ?? 0} ခု (${freedMb} MB) ရှင်းလင်းပြီးပါပြီ။`
            : `Freed ${freedMb} MB across ${data.removedSources ?? 0} completed source files.`
        );
        onPruned();
      }
    } catch {
      setPruneMsg("ကွန်ရက်ချိတ်ဆက်မှု စစ်ဆေးပါ။");
    } finally {
      setPruning(false);
    }
  }

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await clearAllOfflineData();
      await authClient.signOut();
    } catch {
      // proceed to sign-out page cleanly
    } finally {
      router.replace("/auth/sign-in?signout=1");
      router.refresh();
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t.storageTitle}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-sm flex-col justify-between border-l border-[var(--shelf-border)] bg-[var(--card-bg)] p-6 shadow-2xl overflow-y-auto"
      >
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-[var(--ink)]">
                {t.storageTitle}
              </h2>
              <p className="mt-0.5 text-xs text-[var(--muted)] break-all">
                {ownerEmail}
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close settings"
              className="rounded-xl p-2 text-[var(--muted)] hover:bg-[var(--paper-muted)] hover:text-[var(--ink)]"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {/* Language Switcher */}
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              <Languages className="h-3.5 w-3.5" />
              <span>{t.languageLabel}</span>
            </label>
            <div className="grid grid-cols-2 gap-2 rounded-2xl bg-[var(--paper-muted)] p-1">
              <button
                type="button"
                onClick={() => setLang("my")}
                className={`rounded-xl py-2 text-sm font-semibold transition ${
                  lang === "my"
                    ? "bg-[var(--card-bg)] text-[var(--ink)] shadow-sm"
                    : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                မြန်မာ
              </button>
              <button
                type="button"
                onClick={() => setLang("en")}
                className={`rounded-xl py-2 text-sm font-semibold transition ${
                  lang === "en"
                    ? "bg-[var(--card-bg)] text-[var(--ink)] shadow-sm"
                    : "text-[var(--muted)] hover:text-[var(--ink)]"
                }`}
              >
                English
              </button>
            </div>
          </div>

          {/* Paper Theme Switcher */}
          <div className="space-y-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              {t.themeLabel}
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => applyTheme("paper")}
                className={`flex flex-col items-center gap-1 rounded-2xl border p-2.5 text-xs font-medium transition ${
                  theme === "paper"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                    : "border-[var(--shelf-border)] bg-[#f7f3ea] text-[#1f1a14]"
                }`}
              >
                <Sun className="h-4 w-4" />
                <span>Paper</span>
              </button>
              <button
                type="button"
                onClick={() => applyTheme("sepia")}
                className={`flex flex-col items-center gap-1 rounded-2xl border p-2.5 text-xs font-medium transition ${
                  theme === "sepia"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                    : "border-[var(--shelf-border)] bg-[#f1e6d2] text-[#2e2216]"
                }`}
              >
                <Sunset className="h-4 w-4" />
                <span>Sepia</span>
              </button>
              <button
                type="button"
                onClick={() => applyTheme("night")}
                className={`flex flex-col items-center gap-1 rounded-2xl border p-2.5 text-xs font-medium transition ${
                  theme === "night"
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-strong)]"
                    : "border-[var(--shelf-border)] bg-[#141210] text-[#ede6da]"
                }`}
              >
                <Moon className="h-4 w-4" />
                <span>Night</span>
              </button>
            </div>
          </div>

          {/* Gemini Web Skill ZIP & MCP Connector Setup */}
          <div className="space-y-3 rounded-2xl border border-[var(--shelf-border)] bg-[var(--accent-soft)]/35 p-4">
            <div>
              <h3 className="text-xs font-bold text-[var(--accent-strong)]">
                {t.geminiSetupTitle}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                {t.geminiSetupDesc}
              </p>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-[var(--shelf-border)] bg-[var(--card-bg)] px-3 py-2">
              <code className="min-w-0 flex-1 truncate text-[11px] font-medium text-[var(--ink)]">
                {resolvedMcpUrl}
              </code>
              <button
                type="button"
                onClick={handleCopyMcpUrl}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[var(--paper-muted)] px-2 py-1 text-[11px] font-semibold text-[var(--ink)] hover:bg-[var(--shelf-border)] transition"
              >
                {copiedUrl ? (
                  <>
                    <Check className="h-3 w-3 text-emerald-600" />
                    <span>{t.copiedMcpUrl}</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3 w-3" />
                    <span>{t.copyMcpUrl}</span>
                  </>
                )}
              </button>
            </div>

            <a
              href="/api/skill/download"
              download="sar-oak-sin-skill.zip"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--accent)] px-3.5 py-2.5 text-xs font-semibold text-[var(--accent-contrast)] shadow-xs transition hover:bg-[var(--accent-strong)]"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t.downloadSkillZip}</span>
            </a>
          </div>

          {/* Quota Breakdown */}
          <div className="space-y-4 rounded-2xl border border-[var(--shelf-border)] bg-[var(--paper-muted)]/55 p-4">
            {quota.nudgeMessage ? (
              <div className="flex items-start gap-2 rounded-xl bg-amber-500/15 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{quota.nudgeMessage}</span>
              </div>
            ) : null}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-[var(--ink)]">
                  <Database className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {t.dbUsage}
                </span>
                <span className="text-[var(--muted)]">
                  {quota.dbMb} / {quota.maxDbMb} MB ({quota.dbPercent}%)
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--shelf-border)]">
                <div
                  className="h-full rounded-full bg-[var(--accent)] transition-all"
                  style={{ width: `${Math.min(100, quota.dbPercent)}%` }}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="flex items-center gap-1.5 font-medium text-[var(--ink)]">
                  <HardDrive className="h-3.5 w-3.5 text-[var(--accent)]" />
                  {t.objectUsage}
                </span>
                <span className="text-[var(--muted)]">
                  {quota.objectMb} / {quota.maxObjectMb} MB ({quota.objectPercent}%)
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-[var(--shelf-border)]">
                <div
                  className="h-full rounded-full bg-[var(--gold)] transition-all"
                  style={{ width: `${Math.min(100, quota.objectPercent)}%` }}
                />
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1 border-t border-[var(--shelf-border)]">
              <span className="text-[var(--muted)]">{t.rawSlots}</span>
              <span className="font-semibold text-[var(--ink)]">
                {quota.activeRawBooks} / {quota.maxActiveRawBooks}
              </span>
            </div>

            <button
              type="button"
              disabled={pruning}
              onClick={handlePrune}
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--shelf-border)] bg-[var(--card-bg)] px-3.5 py-2.5 text-xs font-semibold text-[var(--ink)] transition hover:bg-[var(--paper-muted)] disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" />
              <span>{pruning ? t.pruningBtn : t.pruneBtn}</span>
            </button>

            {pruneMsg ? (
              <p className="text-xs text-[var(--accent-strong)] leading-relaxed">
                {pruneMsg}
              </p>
            ) : null}
          </div>
        </div>

        {/* Sign Out with Cache Purge */}
        <div className="pt-6 border-t border-[var(--shelf-border)] mt-6">
          <button
            type="button"
            disabled={signingOut}
            onClick={handleSignOut}
            className="w-full inline-flex items-center justify-center gap-2 rounded-2xl border border-red-300/60 bg-red-500/10 px-4 py-3 text-sm font-semibold text-red-700 transition hover:bg-red-500/20 disabled:opacity-60 dark:text-red-300"
          >
            <LogOut className="h-4 w-4" />
            <span>{signingOut ? t.signingOutBtn : t.signOutBtn}</span>
          </button>
        </div>
      </aside>
    </div>
  );
}
