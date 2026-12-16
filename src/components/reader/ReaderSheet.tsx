"use client";

import { X } from "lucide-react";

export interface ReaderSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}

export function ReaderSheet({
  open,
  onClose,
  title,
  subtitle,
  children,
}: ReaderSheetProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/45"
      onClick={onClose}
    >
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[82dvh] sm:max-h-none w-full sm:max-w-sm flex-col rounded-t-2xl sm:rounded-none border-t sm:border-t-0 sm:border-l border-[var(--border)] bg-[var(--bg-window)] text-[var(--ink)] shadow-xl"
      >
        {/* Mobile bottom-sheet drag indicator */}
        <div className="flex justify-center pt-2.5 pb-1 sm:hidden">
          <span
            aria-hidden="true"
            className="h-1 w-9 rounded-full bg-[var(--border-strong)]"
          />
        </div>

        <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate text-base font-semibold text-[var(--ink)]">
              {title}
            </h2>
            {subtitle ? (
              <p className="truncate text-[11px] text-[var(--ink-muted)] mt-0.5">
                {subtitle}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={`Close ${title}`}
            className="btn-ghost flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--ink-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {children}
        </div>
      </aside>
    </div>
  );
}
