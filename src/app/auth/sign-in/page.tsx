"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, LogIn, RefreshCw, AlertCircle, CheckCircle2 } from "lucide-react";
import { authClient } from "@/lib/auth/client";

const noopSubscribe = () => () => {};

function readIsOAuthVisit(): boolean {
  if (typeof window === "undefined") return false;
  const params = new URLSearchParams(window.location.search);
  return params.has("client_id") || (params.has("sig") && params.getAll("ba_param").length > 0);
}

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) {
    return "/";
  }
  return raw;
}

function errorMessage(err: unknown, fallback: string): string {
  if (err && typeof err === "object" && "message" in err && typeof (err as { message: unknown }).message === "string") {
    return (err as { message: string }).message;
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

export default function SignInPage() {
  const router = useRouter();
  const isOAuthVisit = useSyncExternalStore(noopSubscribe, readIsOAuthVisit, () => false);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [expired, setExpired] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const nextPath = safeNext(params.get("next"));
    const isSignout = params.get("signout") === "1";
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
              errorMessage(err, "အကောင့်ထွက်ရာတွင် အခက်အခဲရှိသော်လည်း ယခုအကောင့်အသစ် ပြန်ဝင်နိုင်ပါသည်။")
            );
          }
        } finally {
          if (active) setChecking(false);
        }
        return;
      }

      try {
        const res = await authClient.getSession();
        const sessionUser = res?.data?.user;
        if (!sessionUser || mustSignInAgain) {
          if (active) setChecking(false);
          return;
        }

        if (active) {
          setSignedInEmail(sessionUser.email ?? null);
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
            setErrorMsg(errorMessage(contRes.error, "OAuth ချိတ်ဆက်မှု မအောင်မြင်ပါ။"));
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
          setErrorMsg(errorMessage(err, "အကောင့်စစ်ဆေးရာတွင် အခက်အခဲ ဖြစ်ပေါ်နေပါသည်။"));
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
    try {
      const res = await authClient.signIn.social({
        provider: "google",
        callbackURL: window.location.href,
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
    try {
      await authClient.signOut();
      setSignedInEmail(null);
      const res = await authClient.signIn.social({
        provider: "google",
        callbackURL: window.location.href,
      });
      if (res?.error) {
        setErrorMsg(errorMessage(res.error, "Google အကောင့်ပြောင်းဝင်ရာတွင် အခက်အခဲရှိပါသည်။"));
        setBusy(false);
        return;
      }
      if (res?.data?.url) {
        window.location.assign(res.data.url);
        return;
      }
    } catch (err) {
      setErrorMsg(errorMessage(err, "Google အကောင့်ပြောင်းဝင်ရာတွင် အခက်အခဲရှိပါသည်။"));
    }
    setBusy(false);
  }

  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-10 bg-[var(--paper-bg)] text-[var(--ink)]">
      <div className="w-full max-w-md rounded-3xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-7 sm:p-9 shadow-[0_20px_50px_rgba(40,28,15,0.08)]">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-11 h-11 rounded-2xl bg-[var(--accent)] text-[var(--accent-contrast)] flex items-center justify-center shadow-sm">
            <BookOpen className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-semibold tracking-wider uppercase text-[var(--accent)]">
              စာအုပ်စင် · Sar Oak Sin
            </p>
            <h1 className="text-xl font-bold tracking-tight mt-0.5">
              {isOAuthVisit ? "Gemini ချိတ်ဆက်ရန် ဝင်မယ်" : "စာအုပ်စင်သို့ ဝင်ရောက်ပါ"}
            </h1>
          </div>
        </div>

        <p className="text-sm text-[var(--muted)] leading-relaxed mb-6">
          {isOAuthVisit
            ? "Gemini Web ကနေ သင့်စာအုပ်စင်ကို လုံခြုံစွာ ချိတ်ဆက်အသုံးပြုနိုင်ဖို့ ခွင့်ပြုထားတဲ့ Google အကောင့်နဲ့ ဝင်ပါ။"
            : "သင့်ရဲ့ EPUB နဲ့ PDF စာအုပ်တွေကို သိမ်းဆည်းဖတ်ရှုဖို့ Google အကောင့်နဲ့ ဝင်ရောက်ပါ။"}
        </p>

        {signedInEmail && (
          <div className="mb-4 rounded-xl bg-[var(--paper-muted)] px-3.5 py-2.5 text-xs text-[var(--muted)]">
            လက်ရှိအကောင့်: <strong className="text-[var(--ink)]">{signedInEmail}</strong>
          </div>
        )}

        {statusMsg && (
          <div className="mb-4 flex items-start gap-2 rounded-xl bg-[var(--accent-soft)] px-3.5 py-3 text-sm text-[var(--accent-strong)]">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{statusMsg}</span>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-800 dark:border-red-900/50 dark:bg-red-950/40 dark:text-red-200"
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {checking ? (
          <div className="py-6 text-center text-sm text-[var(--muted)]">
            အကောင့်အခြေအနေ စစ်ဆေးနေပါသည်...
          </div>
        ) : expired ? (
          <div role="alert" className="rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="font-semibold mb-1">ချိတ်ဆက်မှု Link သက်တမ်းကုန်သွားပါပြီ</p>
            <p>Gemini Web ထဲသို့ ပြန်သွားပြီး ချိတ်ဆက်မှုကို အစမှ ပြန်စတင်ပေးပါ။</p>
          </div>
        ) : (
          <div className="space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={handleGoogleSignIn}
              className="w-full flex items-center justify-center gap-2.5 rounded-2xl bg-[var(--accent)] px-5 py-3.5 text-sm font-semibold text-[var(--accent-contrast)] shadow-sm transition hover:opacity-95 disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              <span>{busy ? "ဝင်ရောက်နေပါသည်..." : "Google ဖြင့် ဝင်မယ်"}</span>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={handleSwitchGoogleAccount}
              className="w-full flex items-center justify-center gap-2 rounded-2xl border border-[var(--shelf-border)] bg-transparent px-4 py-3 text-xs font-medium text-[var(--muted)] transition hover:bg-[var(--paper-muted)] hover:text-[var(--ink)] disabled:opacity-60"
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
