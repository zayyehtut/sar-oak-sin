"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  Check,
  Copy,
  Database,
  Download,
  Eraser,
  HardDrive,
  LogOut,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { ThemeSwatches } from "@/components/ThemeSwatches";
import { authClient } from "@/lib/auth/client";
import { copyToClipboard } from "@/lib/clipboard";
import { useUiLang } from "@/lib/i18n";
import { clearAllOfflineData } from "@/lib/offline-idb";
import { setThemePref, useReaderPrefs } from "@/lib/reader-prefs";
import type { QuotaStatus } from "@/lib/storage/quota";

interface InvitedMemberView {
  id: string;
  email: string;
  label: string;
  createdAt: string;
}

export interface StorageDrawerProps {
  open: boolean;
  onClose: () => void;
  quota: QuotaStatus;
  ownerEmail: string;
  isAdmin?: boolean;
  mcpUrl?: string;
  onPruned: () => void;
}

export function StorageDrawer({
  open,
  onClose,
  quota,
  ownerEmail,
  isAdmin = false,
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

  // Super Admin invite state (1 Super Admin + max 2 friends)
  const [members, setMembers] = useState<InvitedMemberView[]>([]);
  const [membersLoaded, setMembersLoaded] = useState(false);
  const [maxInvited, setMaxInvited] = useState(2);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteLabel, setInviteLabel] = useState("");
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [copiedGuide, setCopiedGuide] = useState(false);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || !isAdmin) return;
    let active = true;
    async function loadMembers() {
      try {
        const res = await fetch("/api/admin/members", { cache: "no-store" });
        if (!active) return;
        if (res.ok) {
          const data = (await res.json()) as {
            members?: InvitedMemberView[];
            maxInvited?: number;
          };
          if (active) {
            if (data.members) setMembers(data.members);
            if (typeof data.maxInvited === "number") {
              setMaxInvited(data.maxInvited);
            }
            setMembersLoaded(true);
          }
        }
      } catch {
        if (active) setMembersLoaded(true);
      }
    }
    void loadMembers();
    return () => {
      active = false;
    };
  }, [open, isAdmin]);

  if (!open) return null;

  const resolvedMcpUrl = mcpUrl?.trim() || "https://sar-oak-sin.vercel.app/mcp";
  const resolvedAppUrl = resolvedMcpUrl.replace(/\/mcp\/?$/, "");

  async function handleCopyMcpUrl() {
    const ok = await copyToClipboard(resolvedMcpUrl);
    if (ok) {
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2400);
    }
  }

  async function handleCopyFriendGuide() {
    const text =
      lang === "my"
        ? `စာအုပ်စင် (Sar Oak Sin) ဖိတ်ကြားလွှာ\n\n၁။ ${resolvedAppUrl} ကို ဖွင့်ပြီး သင့် Google အကောင့်နဲ့ ဝင်ပါ။\n၂။ Settings → Download Skill (.zip) ကို ဒေါင်းပြီး Gemini Web မှာ Custom Skill အဖြစ် ထည့်ပါ။\n၃။ Gemini Web → Settings → Connectors ထဲမှာ MCP URL: ${resolvedMcpUrl} ကို ထည့်ပြီး Google အကောင့်နဲ့ ချိတ်ဆက်ပါ။`
        : `You're invited to Sar Oak Sin!\n\n1. Open ${resolvedAppUrl} and sign in with your invited Google account.\n2. Open Settings → Download Skill (.zip) and import it as a Custom Skill in Gemini Web.\n3. In Gemini Web → Settings → Connectors, add MCP URL: ${resolvedMcpUrl} and authorize with your Google account.`;
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedGuide(true);
      window.setTimeout(() => setCopiedGuide(false), 2600);
    }
  }

  async function handleInviteSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim() || inviteBusy) return;
    setInviteBusy(true);
    setInviteError(null);
    try {
      const res = await fetch("/api/admin/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: inviteEmail.trim(),
          label: inviteLabel.trim(),
        }),
      });
      const data = (await res.json()) as {
        members?: InvitedMemberView[];
        detail?: string;
      };
      if (!res.ok) {
        setInviteError(
          data.detail ??
            (lang === "my" ? "ဖိတ်ကြားမှု မအောင်မြင်ပါ။" : "Could not add invite.")
        );
        return;
      }
      if (data.members) {
        setMembers(data.members);
      }
      setInviteEmail("");
      setInviteLabel("");
      setMembersLoaded(true);
    } catch {
      setInviteError(
        lang === "my" ? "ကွန်ရက်ချိတ်ဆက်မှု စစ်ဆေးပါ။" : "Network error."
      );
    } finally {
      setInviteBusy(false);
    }
  }

  async function handleRemoveMember(id: string) {
    setInviteBusy(true);
    setInviteError(null);
    try {
      const res = await fetch(`/api/admin/members/${id}`, { method: "DELETE" });
      const data = (await res.json()) as {
        members?: InvitedMemberView[];
        detail?: string;
      };
      if (!res.ok) {
        setInviteError(data.detail ?? "Failed to remove member.");
        return;
      }
      if (data.members) {
        setMembers(data.members);
      } else {
        setMembers((prev) => prev.filter((m) => m.id !== id));
      }
      setConfirmRemoveId(null);
    } catch {
      setInviteError(
        lang === "my" ? "ကွန်ရက်ချိတ်ဆက်မှု စစ်ဆေးပါ။" : "Network error."
      );
    } finally {
      setInviteBusy(false);
    }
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
        setPruneMsg(
          data.detail ??
            (lang === "my"
              ? "ရှင်းလင်းရာတွင် အခက်အခဲရှိနေပါသည်။"
              : "Failed to free space.")
        );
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
      setPruneMsg(
        lang === "my"
          ? "ကွန်ရက်ချိတ်ဆက်မှု စစ်ဆေးပါ။"
          : "Check network connection."
      );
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
      // proceed cleanly
    } finally {
      router.replace("/auth/sign-in?signout=1");
      router.refresh();
    }
  }

  const invitesFull = members.length >= maxInvited;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/45"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={t.storageTitle}
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--bg-window)] text-[var(--ink)] shadow-xl overflow-y-auto"
      >
        {/* Header Bar */}
        <div className="sticky top-0 z-10 flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--bg-window)] px-5">
          <div className="min-w-0">
            <h2 className="text-base font-semibold leading-tight text-[var(--ink)]">
              {t.storageTitle}
            </h2>
            <p className="truncate text-[11px] text-[var(--ink-muted)]">
              {ownerEmail}
              {isAdmin ? ` · ${t.adminBadge}` : ""}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="btn-ghost flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-6 p-5">
          {/* 1. Language & Paper Theme */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--ink-muted)]">
              {t.languageLabel} & {t.themeLabel}
            </h3>
            <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <span className="text-sm font-medium text-[var(--ink)]">
                  {t.languageLabel}
                </span>
                <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--bg-view)] p-0.5 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => setLang("my")}
                    className={`rounded px-2.5 py-1 transition-colors duration-150 ${
                      lang === "my"
                        ? "bg-[var(--bg-card)] text-[var(--ink)]"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    မြန်မာ
                  </button>
                  <button
                    type="button"
                    onClick={() => setLang("en")}
                    className={`rounded px-2.5 py-1 transition-colors duration-150 ${
                      lang === "en"
                        ? "bg-[var(--bg-card)] text-[var(--ink)]"
                        : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                    }`}
                  >
                    English
                  </button>
                </div>
              </div>

              <div className="space-y-2.5 px-4 py-3.5">
                <p className="text-sm font-medium text-[var(--ink)]">
                  {t.themeLabel}
                </p>
                <ThemeSwatches theme={theme} onSelect={setThemePref} />
              </div>
            </div>
          </section>

          {/* 2. Connect Gemini Web (3-step human setup + clean Skill ZIP) */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--ink-muted)]">
              {t.geminiSetupTitle}
            </h3>
            <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
              <div className="space-y-2 px-4 py-3.5">
                <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {t.geminiSetupDesc}
                </p>
                <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--ink)]">
                  <li>{t.geminiStep1}</li>
                  <li>{t.geminiStep2}</li>
                  <li>{t.geminiStep3}</li>
                </ol>
              </div>

              <div className="flex items-center justify-between gap-2 px-4 py-3">
                <code className="min-w-0 flex-1 truncate text-xs text-[var(--ink-secondary)]">
                  {resolvedMcpUrl}
                </code>
                <button
                  type="button"
                  onClick={handleCopyMcpUrl}
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-view)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--bg-window)]"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-[var(--status-ok-ink)]" />
                      <span>{t.copiedMcpUrl}</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 opacity-75" />
                      <span>{t.copyMcpUrl}</span>
                    </>
                  )}
                </button>
              </div>

              <div className="px-4 py-3">
                <a
                  href="/api/skill/download"
                  download="sar-oak-sin-skill.zip"
                  className="btn-contrast flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-xs font-semibold"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t.downloadSkillZip}</span>
                </a>
              </div>
            </div>
          </section>

          {/* 3. Super Admin: Invited Friends (1 + 2 max) */}
          {isAdmin ? (
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-xs font-semibold text-[var(--ink-muted)]">
                  <Users className="h-3.5 w-3.5" />
                  <span>
                    {t.invitesTitle} ({members.length} / {maxInvited})
                  </span>
                </h3>
                <span className="text-[11px] text-[var(--ink-muted)]">
                  {t.invitesSubtitle}
                </span>
              </div>

              <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
                {/* Super Admin Row */}
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-[var(--ink)]">
                      {ownerEmail}
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      {t.adminBadge}
                    </p>
                  </div>
                  <span
                    style={{
                      backgroundColor: "var(--accent-soft)",
                      color: "var(--accent-ink)",
                    }}
                    className="shrink-0 rounded px-2 py-0.5 text-[11px] font-medium"
                  >
                    Admin
                  </span>
                </div>

                {/* Invited Friend Rows */}
                {membersLoaded && members.length === 0 ? (
                  <div className="px-4 py-3 text-xs text-[var(--ink-muted)]">
                    {lang === "my"
                      ? "မိတ်ဆွေ email မထည့်ရသေးပါ (အများဆုံး ၂ ဦး ဖိတ်ကြားနိုင်ပါသည်)။"
                      : "No friends invited yet (up to 2 slots available)."}
                  </div>
                ) : null}

                {members.map((m) => (
                  <div
                    key={m.id}
                    className="flex items-center justify-between gap-2 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-[var(--ink)]">
                        {m.email}
                      </p>
                      {m.label ? (
                        <p className="truncate text-[11px] text-[var(--ink-muted)]">
                          {m.label}
                        </p>
                      ) : null}
                    </div>

                    {confirmRemoveId === m.id ? (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={inviteBusy}
                          onClick={() => handleRemoveMember(m.id)}
                          className="rounded-md px-2.5 py-1 text-xs font-semibold text-[var(--status-danger-ink)] bg-[var(--status-danger-bg)] hover:opacity-90 disabled:opacity-50"
                        >
                          {lang === "my" ? "ဖယ်ရှား" : "Remove"}
                        </button>
                        <button
                          type="button"
                          disabled={inviteBusy}
                          onClick={() => setConfirmRemoveId(null)}
                          className="btn-ghost flex h-7 w-7 items-center justify-center rounded-full text-[var(--ink-muted)]"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={inviteBusy}
                        onClick={() => setConfirmRemoveId(m.id)}
                        aria-label={`Remove ${m.email}`}
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-ink)] disabled:opacity-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                ))}

                {/* Add Invite Form */}
                <form onSubmit={handleInviteSubmit} className="space-y-2.5 px-4 py-3.5">
                  {invitesFull ? (
                    <p className="text-xs text-[var(--ink-muted)]">
                      {t.inviteLimitReached}
                    </p>
                  ) : (
                    <>
                      <div className="space-y-2">
                        <input
                          type="email"
                          required
                          disabled={inviteBusy}
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder={t.inviteEmailPlaceholder}
                          className="w-full rounded-md border border-[var(--border)] bg-[var(--bg-window)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                        />
                        <div className="flex gap-2">
                          <input
                            type="text"
                            disabled={inviteBusy}
                            maxLength={60}
                            value={inviteLabel}
                            onChange={(e) => setInviteLabel(e.target.value)}
                            placeholder={t.inviteLabelPlaceholder}
                            className="min-w-0 flex-1 rounded-md border border-[var(--border)] bg-[var(--bg-window)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                          />
                          <button
                            type="submit"
                            disabled={inviteBusy || !inviteEmail.trim()}
                            className="btn-contrast inline-flex shrink-0 items-center gap-1.5 rounded-md px-3.5 py-2 text-xs font-semibold disabled:opacity-45"
                          >
                            <UserPlus className="h-3.5 w-3.5" />
                            <span>{t.inviteAddBtn}</span>
                          </button>
                        </div>
                      </div>
                    </>
                  )}

                  {inviteError ? (
                    <p
                      role="alert"
                      className="text-xs text-[var(--status-danger-ink)]"
                    >
                      {inviteError}
                    </p>
                  ) : null}

                  <button
                    type="button"
                    onClick={handleCopyFriendGuide}
                    className="flex w-full items-center justify-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-view)] px-3 py-2 text-xs font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--bg-window)]"
                  >
                    {copiedGuide ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[var(--status-ok-ink)]" />
                        <span>{t.copiedFriendInviteBtn}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 opacity-75" />
                        <span>{t.copyFriendInviteBtn}</span>
                      </>
                    )}
                  </button>
                </form>
              </div>
            </section>
          ) : null}

          {/* 4. Storage & Free Space */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-[var(--ink-muted)]">
              {t.dbUsage} & {t.objectUsage}
            </h3>
            <div className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
              {quota.nudgeMessage ? (
                <div className="flex items-start gap-2 bg-[var(--status-warn-bg)] px-4 py-3 text-xs leading-relaxed text-[var(--status-warn-ink)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{quota.nudgeMessage}</span>
                </div>
              ) : null}

              <div className="space-y-3 px-4 py-3.5">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-[var(--ink)]">
                      <Database className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                      {t.dbUsage}
                    </span>
                    <span className="text-[var(--ink-muted)]">
                      {quota.dbMb} / {quota.maxDbMb} MB ({quota.dbPercent}%)
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-view)]">
                    <div
                      className="h-full rounded-full bg-[var(--accent)] transition-all"
                      style={{ width: `${Math.min(100, quota.dbPercent)}%` }}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 font-medium text-[var(--ink)]">
                      <HardDrive className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                      {t.objectUsage}
                    </span>
                    <span className="text-[var(--ink-muted)]">
                      {quota.objectMb} / {quota.maxObjectMb} MB ({quota.objectPercent}%)
                    </span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-view)]">
                    <div
                      className="h-full rounded-full bg-[var(--contrast-bg)] transition-all"
                      style={{ width: `${Math.min(100, quota.objectPercent)}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-1 text-xs">
                  <span className="text-[var(--ink-muted)]">{t.rawSlots}</span>
                  <span className="font-semibold text-[var(--ink)]">
                    {quota.activeRawBooks} / {quota.maxActiveRawBooks}
                  </span>
                </div>
              </div>

              <div className="space-y-2 px-4 py-3">
                <button
                  type="button"
                  disabled={pruning}
                  onClick={handlePrune}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--bg-window)] px-3.5 py-2 text-xs font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--bg-view)] disabled:opacity-50"
                >
                  <Eraser className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                  <span>{pruning ? t.pruningBtn : t.pruneBtn}</span>
                </button>

                {pruneMsg ? (
                  <p className="text-xs leading-relaxed text-[var(--accent-ink)]">
                    {pruneMsg}
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          {/* 5. Sign Out Row */}
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
            <button
              type="button"
              disabled={signingOut}
              onClick={handleSignOut}
              className="flex w-full items-center justify-center gap-2 px-4 py-3 text-sm font-medium text-[var(--status-danger-ink)] transition-colors duration-150 hover:bg-[var(--status-danger-bg)] disabled:opacity-50"
            >
              <LogOut className="h-4 w-4" />
              <span>{signingOut ? t.signingOutBtn : t.signOutBtn}</span>
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
