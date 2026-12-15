"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink, Sparkles } from "lucide-react";
import { useUiLang } from "@/lib/i18n";

export interface GeminiPromptActionProps {
  prompt: string | null;
  label?: string;
  compact?: boolean;
  variant?: "primary" | "secondary";
  className?: string;
}

function fallbackCopyText(text: string): boolean {
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function GeminiPromptAction({
  prompt,
  label,
  compact = false,
  variant = "secondary",
  className = "",
}: GeminiPromptActionProps) {
  const { t } = useUiLang();
  const [copied, setCopied] = useState(false);

  if (!prompt) return null;

  async function handleCopy() {
    if (!prompt) return;
    let success = false;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(prompt);
        success = true;
      }
    } catch {
      success = false;
    }
    if (!success) {
      success = fallbackCopyText(prompt);
    }
    if (success) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    }
  }

  const buttonClasses =
    variant === "primary"
      ? "bg-[var(--accent)] text-[var(--accent-contrast)] hover:bg-[var(--accent-strong)] shadow-sm"
      : "border border-[var(--shelf-border)] bg-[var(--card-bg)] text-[var(--ink)] hover:bg-[var(--paper-muted)]";

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-2 ${
        compact ? "text-xs" : "text-sm"
      } ${className}`}
    >
      <button
        type="button"
        onClick={handleCopy}
        className={`inline-flex items-center gap-1.5 rounded-xl font-medium transition ${
          compact ? "px-2.5 py-1.5" : "px-3.5 py-2.5"
        } ${buttonClasses}`}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-300" />
        ) : (
          <Sparkles className="h-3.5 w-3.5 text-[var(--gold)]" />
        )}
        <span>{copied ? t.copiedPrompt : label ?? t.copyGeminiPrompt}</span>
        {!copied ? <Copy className="h-3 w-3 opacity-60" /> : null}
      </button>

      <a
        href="https://gemini.google.com/app"
        target="_blank"
        rel="noopener noreferrer"
        className={`inline-flex items-center gap-1 rounded-xl border border-[var(--shelf-border)] bg-[var(--paper-muted)]/60 font-medium text-[var(--muted)] transition hover:text-[var(--ink)] hover:bg-[var(--paper-muted)] ${
          compact ? "px-2.5 py-1.5" : "px-3 py-2.5"
        }`}
      >
        <span>{t.openGemini}</span>
        <ExternalLink className="h-3 w-3" />
      </a>
    </div>
  );
}
