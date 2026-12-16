"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, BookOpen, CheckCircle2, Lock, LogIn, RefreshCw } from "lucide-react";
import { authClient } from "@/lib/auth/client";

const noopSubscribe = () => () => {};

function readIsOAuthVisit(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return (
    params.has("client_id") ||
    (params.has("sig") && params.getAll("ba_param").length > 0)
  );
}

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return "/";
  }
  return raw;
}

function errorMessage(err: unknown, fallback: string): string {
  if (
    err &&
    typeof err === "object" &&
    "message" in err &&
    typeof (err as { message: unknown }).message === "string"
  ) {
    return (err as { message: string }).message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

interface AccessApiPayload {
  status: "authorized" | "not_invited" | "unauthenticated";
  email: string | null;
  isAdmin: boolean;
}

export default function SignInPage() {
  const router = useRouter();
  const isOAuthVisit = useSyncExternalStore(noopSubscribe, readIsOAuthVisit, () => false);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const [notInvitedEmail, setNotInvitedEmail] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextPath = safeNext(params.get("next"));
    const isSignout = params.get("signout") === "1";
    const urlUnauthorized = params.get("unauthorized") === "1";
    const oauthClientId = params.has("client_id");
    const hasSigAndBa = params.has("sig") && params.getAll("ba_param").length > 0;
    const oauthVisit = oauthClientId || hasSigAndBa;

    const promptVal = params.get("prompt") ?? "";
    const mustSignInAgain = oauthVisit && /\b(login|create)\b/.test(promptVal);

    let active = true;

    async function bootstrap() {
      if (isSignout) {
        try {
          await authClient.signOut();
          if (active) {
            setStatusMsg("အကောင့်မှ ထွက်ပြီးပါပြီ။ Google ဖြင့် ပြန်ဝင်နိုင်ပါသည်။");
          }
        } catch (err) {
          if (active) {
            setErrorMsg(
              errorMessage(
                err,
                "အကောင့်ထွက်ရာတွင် အခက်အခဲရှိသော်လည်း ယခုအကောင့်အသစ် ပြန်ဝင်နိုင်ပါသည်။"
              )
            );
          }
        } finally {
          if (active) setChecking(false);
        }
        return;
      }

      try {
        const [res, accessRes] = await Promise.all([
          authClient.getSession(),
          fetch("/api/auth/access", { cache: "no-store" }).catch(() => null),
        ]);

        const sessionUser = res?.data?.user;
        let accessData: AccessApiPayload | null = null;
        if (accessRes && accessRes.ok) {
          accessData = (await accessRes.json()) as AccessApiPayload;
        }

        if (!active) return;

        if (!sessionUser || mustSignInAgain) {
          setChecking(false);
          return;
        }

        const resolvedEmail = accessData?.email ?? sessionUser.email ?? null;
        setSignedInEmail(resolvedEmail);

        if (
          accessData?.status === "not_invited" ||
          (urlUnauthorized && accessData?.status !== "authorized")
        ) {
          setNotInvitedEmail(resolvedEmail ?? "unknown");
          setChecking(false);
          return;
        }

        if (accessData?.status !== "authorized") {
          setChecking(false);
          return;
        }

        if (!oauthVisit) {
          router.replace(nextPath);
          return;
        }

        setStatusMsg("Gemini ချိတ်ဆက်မှုကို ဆက်လက်လုပ်ဆောင်နေပါသည်...");
        const contRes = await authClient.oauth2.continue({ selected: true });
        if (contRes?.error) {
          const status = (contRes.error as { status?: number }).status;
          if (status === 400) {
            if (active) setExpired(true);
          } else if (active) {
            setErrorMsg(
              errorMessage(contRes.error, "OAuth ချိတ်ဆက်မှု မအောင်မြင်ပါ။")
            );
          }
          if (active) setChecking(false);
          return;
        }
        if (contRes?.data?.url) {
          window.location.assign(contRes.data.url);
          return;
        }
        if (active) setChecking(false);
      } catch (err) {
        const status =
          err && typeof err === "object" && "status" in err
            ? Number((err as { status?: unknown }).status)
            : undefined;
        if (oauthVisit && status === 400) {
          if (active) setExpired(true);
        } else if (active) {
          setErrorMsg(
            errorMessage(err, "အကောင့်စစ်ဆေးရာတွင် အခက်အခဲ ဖြစ်ပေါ်နေပါသည်။")
          );
        }
        if (active) setChecking(false);
      }
    }

    void bootstrap();
    return () => {
      active = false;
    };
  }, [router]);

  async function handleGoogleSignIn() {
    setBusy(true);
    setErrorMsg(null);
    setNotInvitedEmail(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("unauthorized");
      url.searchParams.delete("signout");
      const res = await authClient.signIn.social({
        provider: "google",
        callbackURL: url.toString(),
      });
      if (res?.error) {
        setErrorMsg(errorMessage(res.error, "Google ဖြင့် ဝင်မရသေးပါ။ ထပ်မံကြိုးစားပါ။"));
        setBusy(false);
        return;
      }
      if (res?.data?.url) {
        window.location.assign(res.data.url);
        return;
      }
      setBusy(false);
    } catch (err) {
      setErrorMsg(errorMessage(err, "Google ဖြင့် ဝင်မရသေးပါ။ ထပ်မံကြိုးစားပါ။"));
      setBusy(false);
    }
  }

  async function handleSwitchGoogleAccount() {
    setBusy(true);
    setErrorMsg(null);
    setNotInvitedEmail(null);
    try {
      await authClient.signOut();
      setSignedInEmail(null);
      const url = new URL(window.location.href);
      url.searchParams.delete("unauthorized");
      url.searchParams.delete("signout");
      const res = await authClient.signIn.social({
        provider: "google",
        callbackURL: url.toString(),
      });
      if (res?.error) {
        setErrorMsg(
          errorMessage(res.error, "Google အကောင့်ပြောင်းဝင်ရာတွင် အခက်အခဲရှိပါသည်။")
        );
        setBusy(false);
        return;
      }
      if (res?.data?.url) {
        window.location.assign(res.data.url);
        return;
      }
    } catch (err) {
      setErrorMsg(
        errorMessage(err, "Google အကောင့်ပြောင်းဝင်ရာတွင် အခက်အခဲရှိပါသည်။")
      );
    }
    setBusy(false);
  }

  return (
    <main className="min-h-dvh flex items-center justify-center px-4 py-10 bg-[var(--bg-window)] text-[var(--ink)]">
      <div className="w-full max-w-md rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg border border-[var(--border)] bg-[var(--bg-view)] text-[var(--ink)] flex items-center justify-center">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-[var(--ink-muted)]">
              စာအုပ်စင် · Sar Oak Sin
            </p>
            <h1 className="text-lg font-bold leading-snug mt-0.5">
              {isOAuthVisit ? "Gemini ချိတ်ဆက်ရန် ဝင်မယ်" : "စာအုပ်စင်သို့ ဝင်ရောက်ပါ"}
            </h1>
          </div>
        </div>

        <p className="text-sm text-[var(--ink-muted)] leading-relaxed mb-5">
          {isOAuthVisit
            ? "Gemini Web ကနေ သင့်စာအုပ်စင်ကို လုံခြုံစွာ ချိတ်ဆက်အသုံးပြုနိုင်ဖို့ ဖိတ်ကြားခံထားရတဲ့ Google အကောင့်နဲ့ ဝင်ပါ။"
            : "သင့်ရဲ့ EPUB နဲ့ PDF စာအုပ်တွေကို သိမ်းဆည်းဖတ်ရှုဖို့ ဖိတ်ကြားခံထားရတဲ့ Google အကောင့်နဲ့ ဝင်ရောက်ပါ။"}
        </p>

        {signedInEmail ? (
          <div className="mb-4 rounded-lg border border-[var(--border)] bg-[var(--bg-view)] px-3.5 py-2.5 text-xs text-[var(--ink-muted)]">
            လက်ရှိအကောင့်:{" "}
            <strong className="text-[var(--ink)]">{signedInEmail}</strong>
          </div>
        ) : null}

        {notInvitedEmail ? (
          <div
            role="alert"
            className="mb-5 rounded-lg border border-[var(--border)] bg-[var(--status-warn-bg)] p-4 text-sm text-[var(--status-warn-ink)] space-y-2"
          >
            <div className="flex items-start gap-2.5">
              <Lock className="w-4 h-4 mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">
                  ဖိတ်ကြားခံထားသူများအတွက်သာ (Invite-Only Bookshelf)
                </p>
                <p className="text-xs leading-relaxed opacity-90">
                  <strong className="break-all">{notInvitedEmail}</strong> ကို
                  စာအုပ်စင်သုံးခွင့် မထည့်ရသေးပါ။ စာအုပ်စင်ပိုင်ရှင် (Super
                  Admin) ဆီက Invite တောင်းခံပြီးမှ ပြန်ဝင်ပါ — သို့မဟုတ်
                  ဖိတ်ကြားခံထားရတဲ့ တခြား Google အကောင့်နဲ့ ပြောင်းဝင်နိုင်ပါတယ်။
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {statusMsg ? (
          <div className="mb-4 flex items-start gap-2 rounded-lg bg-[var(--accent-soft)] px-3.5 py-3 text-sm text-[var(--accent-ink)]">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{statusMsg}</span>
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

        {checking ? (
          <div className="py-6 text-center text-sm text-[var(--ink-muted)]">
            အကောင့်အခြေအနေ စစ်ဆေးနေပါသည်...
          </div>
        ) : expired ? (
          <div
            role="alert"
            className="rounded-lg border border-[var(--border)] bg-[var(--status-warn-bg)] p-4 text-sm text-[var(--status-warn-ink)]"
          >
            <p className="font-semibold mb-1">ချိတ်ဆက်မှု Link သက်တမ်းကုန်သွားပါပြီ</p>
            <p className="text-xs leading-relaxed">
              Gemini Web ထဲသို့ ပြန်သွားပြီး ချိတ်ဆက်မှုကို အစမှ ပြန်စတင်ပေးပါ။
            </p>
          </div>
        ) : notInvitedEmail ? (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleSwitchGoogleAccount}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-[var(--contrast-bg)] px-4 py-3 text-sm font-semibold text-[var(--contrast-fg)] transition-colors duration-150 hover:opacity-90 disabled:opacity-60"
            >
              <RefreshCw className="w-4 h-4" />
              <span>
                {busy ? "ပြောင်းဝင်နေပါသည်..." : "တခြား Google အကောင့်ဖြင့် ဝင်မယ်"}
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="w-full flex items-center justify-center gap-2 rounded-lg bg-[var(--contrast-bg)] px-4 py-3 text-sm font-semibold text-[var(--contrast-fg)] transition-colors duration-150 hover:opacity-90 disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              <span>{busy ? "ဝင်ရောက်နေပါသည်..." : "Google ဖြင့် ဝင်မယ်"}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleSwitchGoogleAccount}
              className="w-full flex items-center justify-center gap-2 rounded-lg border border-[var(--border)] bg-transparent px-4 py-2.5 text-xs font-medium text-[var(--ink-muted)] transition-colors duration-150 hover:bg-[var(--bg-view)] hover:text-[var(--ink)] disabled:opacity-60"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Google အကောင့်ပြောင်းဝင်မယ်</span>
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
