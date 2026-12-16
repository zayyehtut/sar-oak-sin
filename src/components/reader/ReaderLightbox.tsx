"use client";

import { RotateCcw, X } from "lucide-react";
import type { UiLang } from "@/lib/i18n";

export interface LightboxState {
  src: string;
  assetPath: string;
  alt: string;
  revoke?: () => void;
  error?: boolean;
  retryCount: number;
}

export interface ReaderLightboxProps {
  lightbox: LightboxState | null;
  lang: UiLang;
  onClose: () => void;
  onRetry: () => void;
  onError: () => void;
}

export function ReaderLightbox({
  lightbox,
  lang,
  onClose,
  onRetry,
  onError,
}: ReaderLightboxProps) {
  if (!lightbox) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={lightbox.alt}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Close diagram preview"
        className="absolute right-4 top-4 flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-white transition-colors duration-150 hover:bg-white/25"
      >
        <X className="h-5 w-5" />
      </button>

      {lightbox.error ? (
        <div
          onClick={(e) => e.stopPropagation()}
          className="max-w-sm rounded-xl border border-[var(--border)] bg-[var(--bg-card)] p-6 text-center space-y-3 shadow-xl"
        >
          <p className="text-sm font-semibold text-[var(--ink)]">
            {lang === "my"
              ? "ပုံကို ဖွင့်မရသေးပါ။"
              : "Could not load diagram preview."}
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={onRetry}
              className="btn-contrast inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>{lang === "my" ? "ပြန်ဖွင့်မယ်" : "Retry"}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-view)]"
            >
              {lang === "my" ? "ပိတ်မယ်" : "Close"}
            </button>
          </div>
        </div>
      ) : (
        <div
          onClick={(e) => e.stopPropagation()}
          className="rounded-xl bg-[var(--figure-bg)] p-2 sm:p-3 shadow-xl"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightbox.src}
            alt={lightbox.alt}
            onError={onError}
            className="max-h-[86dvh] max-w-[90vw] rounded-lg object-contain"
          />
        </div>
      )}
    </div>
  );
}
