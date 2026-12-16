"use client";

import { useState } from "react";
import { Check, Copy, ExternalLink } from "lucide-react";
import { copyToClipboard } from "@/lib/clipboard";
import { useUiLang } from "@/lib/i18n";

export interface GeminiPromptActionProps {
  prompt: string | null;
  label?: string;
  compact?: boolean;
  variant?: "primary" | "secondary";
  showOpenGemini?: boolean;
  className?: string;
  onCopied?: () => void;
}

export function GeminiPromptAction({
  prompt,
  label,
  compact = false,
  variant = "secondary",
  showOpenGemini = true,
  className = "",
  onCopied,
}: GeminiPromptActionProps) {
  const { t } = useUiLang();
  const [copied, setCopied] = useState(false);

  if (!prompt) return null;

  async function handleCopy() {
    if (!prompt) return;
    const ok = await copyToClipboard(prompt);
    if (ok) {
      setCopied(true);
      onCopied?.();
      window.setTimeout(() => setCopied(false), 2400);
    }
  }

  const buttonClasses =
    variant === "primary"
      ? "btn-contrast"
      : "border border-[var(--border)] bg-[var(--bg-card)] text-[var(--ink)] hover:bg-[var(--bg-view)] transition-colors duration-150";

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-2 ${
        compact ? "text-xs" : "text-sm"
      } ${className}`}
    >
      <button
        type="button"
        onClick={handleCopy}
        className={`inline-flex items-center gap-1.5 rounded-lg font-medium ${
          compact ? "px-2.5 py-1.5 text-xs" : "px-3.5 py-2 text-sm"
        } ${buttonClasses}`}
      >
        {copied ? (
          <Check className="h-3.5 w-3.5 text-[var(--status-ok-ink)]" />
        ) : (
          <Copy className="h-3.5 w-3.5 opacity-75" />
        )}
        <span>{copied ? t.copiedPrompt : label ?? t.copyGeminiPrompt}</span>
      </button>

      {showOpenGemini ? (
        <a
          href="https://gemini.google.com/app"
          target="_blank"
          rel="noopener noreferrer"
          className={`inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--bg-view)] font-medium text-[var(--ink-secondary)] transition-colors duration-150 hover:text-[var(--ink)] ${
            compact ? "px-2.5 py-1.5 text-xs" : "px-3 py-2 text-sm"
          }`}
        >
          <span>{t.openGemini}</span>
          <ExternalLink className="h-3 w-3 opacity-70" />
        </a>
      ) : null}
    </div>
  );
}
