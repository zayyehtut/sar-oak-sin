"use client";

import { useState } from "react";
import type { CoverPalette } from "@/db/schema";

const ALLOWED_PALETTES = new Set<string>([
  "jade",
  "lacquer",
  "indigo",
  "ochre",
  "plum",
  "teak",
]);

function paletteClass(palette: string): string {
  const safe = ALLOWED_PALETTES.has(palette)
    ? (palette as CoverPalette)
    : "jade";
  return `cover-palette-${safe}`;
}

export interface BookCoverProps {
  title: string;
  titleMy?: string | null;
  author?: string;
  format: "epub" | "pdf";
  coverUrl: string | null;
  coverLetter: string;
  coverPalette: string;
  hasRibbon?: boolean;
  progressPct?: number;
  size?: "sm" | "md" | "lg";
}

export function BookCover({
  title,
  titleMy,
  author,
  format,
  coverUrl,
  coverLetter,
  coverPalette,
  hasRibbon = false,
  progressPct = 0,
  size = "md",
}: BookCoverProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const displayTitle = titleMy?.trim() || title;
  const showRealCover = Boolean(coverUrl) && failedUrl !== coverUrl;

  const sizeClasses =
    size === "lg"
      ? "w-36 sm:w-44"
      : size === "sm"
        ? "w-24 sm:w-28"
        : "w-full";

  return (
    <div
      className={`book-cover-frame ${sizeClasses} ${
        showRealCover ? "bg-[var(--paper-muted)]" : `cloth-texture ${paletteClass(coverPalette)}`
      }`}
    >
      {showRealCover ? (
        /* eslint-disable-next-line @next/next/no-img-element */
        <img
          src={coverUrl ?? ""}
          alt={displayTitle}
          loading={size === "lg" ? "eager" : "lazy"}
          decoding="async"
          onError={() => setFailedUrl(coverUrl ?? null)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="relative flex h-full w-full flex-col justify-between p-3.5 sm:p-4">
          {/* Inner brass/ivory editorial frame */}
          <div className="pointer-events-none absolute inset-2.5 rounded border border-white/20" />

          <div className="relative z-10 pt-4 text-center">
            <span className="inline-flex h-12 w-12 sm:h-14 sm:w-14 items-center justify-center rounded-full border border-white/25 bg-black/15 text-2xl sm:text-3xl font-bold tracking-normal shadow-inner">
              {coverLetter}
            </span>
          </div>

          <div className="relative z-10 space-y-1.5 pb-1">
            <p className="line-clamp-3 text-xs sm:text-sm font-bold leading-snug text-white drop-shadow-sm">
              {displayTitle}
            </p>
            {author ? (
              <p className="line-clamp-1 text-[10px] sm:text-[11px] font-medium text-white/80">
                {author}
              </p>
            ) : null}
          </div>
        </div>
      )}

      {/* Vertical book spine crease & fore-edge sheen */}
      <div className="book-cover-spine-overlay" />

      {/* Top-left format badge */}
      <span className="absolute left-2.5 top-2.5 z-10 rounded-md bg-black/45 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-white uppercase backdrop-blur-sm">
        {format}
      </span>

      {/* Top-right folded bookmark ribbon when reading or translated */}
      {hasRibbon ? (
        <div
          aria-hidden="true"
          className="absolute right-3 top-0 z-10 h-6 w-3 bg-[var(--lacquer)] shadow-sm"
          style={{
            clipPath: "polygon(0 0, 100% 0, 100% 100%, 50% 78%, 0 100%)",
          }}
        />
      ) : null}

      {/* Subtle reading progress bar along bottom edge */}
      {progressPct > 0 ? (
        <div className="absolute inset-x-0 bottom-0 z-10 h-1 bg-black/25">
          <div
            className="h-full bg-[#e6c173] transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(4, progressPct))}%` }}
          />
        </div>
      ) : null}
    </div>
  );
}
