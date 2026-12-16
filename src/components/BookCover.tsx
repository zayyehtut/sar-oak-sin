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
  coverLetter?: string;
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
  coverPalette,
  size = "md",
}: BookCoverProps) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const displayTitle = titleMy?.trim() || title;
  const showRealCover = Boolean(coverUrl) && failedUrl !== coverUrl;

  const sizeClasses =
    size === "lg"
      ? "w-32 sm:w-40"
      : size === "sm"
        ? "w-20 sm:w-24"
        : "w-full";

  return (
    <div
      className={`book-cover ${sizeClasses} ${
        showRealCover ? "bg-[var(--bg-view)]" : paletteClass(coverPalette)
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
        <div className="relative flex h-full w-full flex-col justify-between px-4 py-4 pl-5">
          {/* Classic cloth spine rule */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-2.5 w-px bg-white/25"
          />

          <div className="pt-2">
            <p className="line-clamp-4 text-xs sm:text-sm font-bold leading-snug text-white">
              {displayTitle}
            </p>
          </div>

          <div className="space-y-1">
            {author ? (
              <p className="line-clamp-2 text-[11px] leading-snug text-white/80">
                {author}
              </p>
            ) : null}
            <p className="text-[10px] font-medium uppercase tracking-wider text-white/60">
              {format}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
