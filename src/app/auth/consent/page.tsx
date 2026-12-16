"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, Check, Lock, RefreshCw, ShieldCheck, X } from "lucide-react";
import { authClient } from "@/lib/auth/client";

const noopSubscribe = () => () => {};

interface ClientMeta {
  client_name?: string;
  client_uri?: string;
  redirect_uris?: string[];
}

interface AccessApiPayload {
  status: "authorized" | "not_invited" | "unauthenticated";
  email: string | null;
  isAdmin: boolean;
}

function safeHost(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).host;
  } catch {
    return rawUrl;
  }
}

export default function ConsentPage() {
  const router = useRouter();
  const rawSearch = useSyncExternalStore(
    noopSubscribe,
    () => window.location.search,
    () => "__ssr__"
  );

  const { clientId, scope, resource, hasValidRequest } = useMemo(() => {
    if (rawSearch === "__ssr__") {
      return {
        clientId: "",
        scope: "openid email",
        resource: "",
        hasValidRequest: true,
      };
    }
    const params = new URLSearchParams(rawSearch);
    const cid = params.get("client_id") ?? "";
    const valid =
      Boolean(cid) ||
      (params.has("sig") && params.getAll("ba_param").length > 0);
    return {
      clientId: cid,
      scope: params.get("scope") ?? "openid email",
      resource: params.get("resource") ?? "",
      hasValidRequest: valid,
    };
  }, [rawSearch]);

  const missingSignedRequest = rawSearch !== "__ssr__" && !hasValidRequest;

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [client, setClient] = useState<ClientMeta | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [notInvited, setNotInvited] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadConsentContext() {
      await Promise.resolve();
      if (!active) return;

      if (!hasValidRequest) {
        setLoading(false);
        return;
      }

      try {
        const [sessionRes, accessRes, clientRes] = await Promise.all([
          authClient.getSession(),
          fetch("/api/auth/access", { cache: "no-store" }).catch(() => null),
          clientId
            ? authClient.oauth2.publicClient({ query: { client_id: clientId } })
            : Promise.resolve({ data: null, error: null }),
        ]);

        if (!active) return;
        const email = sessionRes?.data?.user?.email ?? null;
        let accessData: AccessApiPayload | null = null;
        if (accessRes && accessRes.ok) {
          accessData = (await accessRes.json()) as AccessApiPayload;
        }

        const resolvedEmail = accessData?.email ?? email;
        setUserEmail(resolvedEmail);

        if (!resolvedEmail) {
          router.replace(`/auth/sign-in${window.location.search}`);
          return;
        }

        if (accessData?.status === "not_invited") {
          setNotInvited(true);
        }

        if (clientRes?.error) {
          setErrorMsg(
            "App အချက်အလက်ကို ဖတ်မရပါ။ Gemini ဘက်ကနေ ပြန်လည်စတင်ပေးပါ။"
          );
        } else {
          setClient((clientRes?.data as ClientMeta | null) ?? null);
        }
      } catch {
        if (active) {
          setErrorMsg(
            "ခွင့်ပြုချက်တောင်းခံမှု မအောင်မြင်ပါ။ Gemini ဘက်ကနေ ပြန်စတင်ပေးပါ။"
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadConsentContext();
    return () => {
      active = false;
    };
  }, [clientId, hasValidRequest, router]);

  async function handleDecision(accept: boolean) {
    if (accept && notInvited) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await authClient.oauth2.consent({ accept });
      if (res?.error) {
        setErrorMsg("တုံ့ပြန်ချက် ပေးပို့ရာတွင် အခက်အခဲရှိနေပါသည်။ ထပ်မံကြိုးစားပါ။");
        setBusy(false);
        return;
      }
      const nextUrl = (res?.data as { url?: string } | null)?.url;
      if (nextUrl) {
        window.location.assign(nextUrl);
        return;
      }
      setErrorMsg("Redirect URL ပြန်မရရှိပါ။ Gemini ဘက်ကနေ ထပ်စမ်းကြည့်ပါ။");
    } catch {
      setErrorMsg("တုံ့ပြန်ချက် ပေးပို့ရာတွင် အခက်အခဲရှိနေပါသည်။");
    }
    setBusy(false);
  }

  async function handleSwitchAccount() {
    setBusy(true);
    try {
      await authClient.signOut();
    } catch {
      // continue to sign-in even if local signOut rejects
    }
    router.replace(`/auth/sign-in${window.location.search}`);
  }

  const clientHost = safeHost(client?.client_uri);
  const redirectHosts = (client?.redirect_uris ?? [])
    .map((u) => safeHost(u))
    .filter((h): h is string => Boolean(h));

  return (
    <main className="min-h-dvh flex items-center justify-center px-4 py-10 bg-[var(--bg-window)] text-[var(--ink)]">
      <div className="w-full max-w-lg rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-view)] text-[var(--ink)] flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              MCP OAuth ခွင့်ပြုချက်
            </p>
            <h1 className="text-lg font-bold leading-snug mt-0.5">
              {client?.client_name ?? "Gemini Connector"} ကို ခွင့်ပြုမလား?
            </h1>
          </div>
        </div>

        {loading ? (
          <div className="py-6 text-center text-sm text-[var(--ink-muted)]">
            အသေးစိတ်အချက်အလက် ဖတ်နေပါသည်...
          </div>
        ) : missingSignedRequest ? (
          <div
            role="alert"
            className="rounded-lg border border-[var(--border)] bg-[var(--status-warn-bg)] p-4 text-sm text-[var(--status-warn-ink)]"
          >
            တရားဝင် OAuth request မဟုတ်ပါ။ Gemini Custom Connectors စာမျက်နှာကနေ ချိတ်ဆက်ပေးပါ။
          </div>
        ) : (
          <>
            <dl className="rounded-lg border border-[var(--border)] bg-[var(--bg-view)] p-4 text-xs sm:text-sm space-y-2.5 mb-5">
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--ink-muted)]">လက်ရှိ Google အကောင့်</dt>
                <dd className="font-semibold text-right break-all">{userEmail ?? "—"}</dd>
              </div>
              {clientHost ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--ink-muted)]">Client Host</dt>
                  <dd className="font-mono text-xs text-right">{clientHost}</dd>
                </div>
              ) : null}
              {redirectHosts.length > 0 ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--ink-muted)]">Redirect Host</dt>
                  <dd className="font-mono text-xs text-right">{redirectHosts.join(", ")}</dd>
                </div>
              ) : null}
              <div className="flex justify-between gap-3">
                <dt className="text-[var(--ink-muted)]">ခွင့်ပြုချက် (Scopes)</dt>
                <dd className="font-mono text-xs text-right">{scope}</dd>
              </div>
              {resource ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-[var(--ink-muted)]">MCP Resource</dt>
                  <dd className="font-mono text-xs text-right break-all">{resource}</dd>
                </div>
              ) : null}
            </dl>

            {notInvited ? (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--status-warn-bg)] p-4 text-sm text-[var(--status-warn-ink)]"
              >
                <Lock className="w-4 h-4 mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <p className="font-semibold">ဤ Google အကောင့်ကို မဖိတ်ကြားရသေးပါ</p>
                  <p className="text-xs leading-relaxed opacity-90">
                    Super Admin ထံမှ Invite ရရှိပြီးသော Google အကောင့်ဖြင့် ပြောင်းဝင်မှသာ
                    Gemini နှင့် ချိတ်ဆက်နိုင်ပါမည်။
                  </p>
                </div>
              </div>
            ) : null}

            {errorMsg ? (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2 rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-3 text-sm text-[var(--status-danger-ink)]"
              >
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3 mb-3">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleDecision(false)}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border)] px-4 py-2.5 text-sm font-medium text-[var(--ink)] transition-colors duration-150 hover:bg-[var(--bg-view)] disabled:opacity-60"
              >
                <X className="w-4 h-4" />
                <span>ငြင်းမယ်</span>
              </button>
              <button
                type="button"
                disabled={busy || notInvited}
                onClick={() => handleDecision(true)}
                className="flex items-center justify-center gap-1.5 rounded-lg bg-[var(--contrast-bg)] px-4 py-2.5 text-sm font-semibold text-[var(--contrast-fg)] transition-colors duration-150 hover:opacity-90 disabled:opacity-45"
              >
                <Check className="w-4 h-4" />
                <span>{busy ? "ခဏစောင့်ပါ..." : "ခွင့်ပြုမယ်"}</span>
              </button>
            </div>

            <button
              type="button"
              disabled={busy}
              onClick={handleSwitchAccount}
              className="w-full flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--bg-view)] hover:text-[var(--ink)]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>တခြား Google အကောင့် ပြောင်းသုံးမယ်</span>
            </button>
          </>
        )}
      </div>
    </main>
  );
}
