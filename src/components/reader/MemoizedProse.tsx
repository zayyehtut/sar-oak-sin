"use client";

import { memo } from "react";

export interface MemoizedProseProps {
  proseRef: React.RefObject<HTMLElement | null>;
  html: string;
  fontSize: number;
  lineHeight: number;
  annotateMode: boolean;
}

export const MemoizedProse = memo(function MemoizedProse({
  proseRef,
  html,
  fontSize,
  lineHeight,
  annotateMode,
}: MemoizedProseProps) {
  return (
    <article
      ref={proseRef}
      className={`reader-prose ${annotateMode ? "annotate-mode" : ""}`}
      style={
        {
          "--reader-font-size": `${fontSize}px`,
          "--reader-line-height": `${lineHeight}`,
        } as React.CSSProperties
      }
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});
