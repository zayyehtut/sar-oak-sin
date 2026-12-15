"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, BookUp, FileText, Loader2, UploadCloud, X } from "lucide-react";
import type { BookRegister } from "@/db/schema";
import { useUiLang } from "@/lib/i18n";

const MAX_UPLOAD_BYTES = 40 * 1024 * 1024;

export interface UploadBookModalProps {
  open: boolean;
  onClose: () => void;
}

function putFileWithProgress(
  url: string,
  headers: Record<string, string>,
  file: File,
  onProgress: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);

    for (const [k, v] of Object.entries(headers)) {
      xhr.setRequestHeader(k, v);
    }

    xhr.upload.onprogress = (ev) => {
      if (ev.lengthComputable && ev.total > 0) {
        onProgress(Math.round((ev.loaded / ev.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve();
      } else {
        reject(new Error(`Upload rejected (${xhr.status})`));
      }
    };

    xhr.onerror = () => reject(new Error("Upload network error"));
    xhr.send(file);
  });
}

export function UploadBookModal({ open, onClose }: UploadBookModalProps) {
  const router = useRouter();
  const { t } = useUiLang();
  const inputRef = useRef<HTMLInputElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [register, setRegister] = useState<BookRegister>("modern");
  const [dragging, setDragging] = useState(false);
  const [stage, setStage] = useState<"idle" | "uploading" | "processing">("idle");
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  function pickFile(candidate: File | null) {
    setErrorMsg(null);
    if (!candidate) return;
    const lower = candidate.name.toLowerCase();
    if (!lower.endsWith(".epub") && !lower.endsWith(".pdf")) {
      setErrorMsg("DRM-free .epub သို့မဟုတ် .pdf ဖိုင်သာ တင်နိုင်ပါသည်။");
      return;
    }
    if (candidate.size === 0 || candidate.size > MAX_UPLOAD_BYTES) {
      setErrorMsg("ဖိုင်အရွယ်အစား 40 MB ထက် မကျော်ရပါ။");
      return;
    }
    setFile(candidate);
  }

  async function handleStartUpload() {
    if (!file || stage !== "idle") return;
    setErrorMsg(null);
    setStage("uploading");
    setProgressPct(4);

    try {
      const presignRes = await fetch("/api/uploads/presign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          sizeBytes: file.size,
          contentType: file.type || undefined,
        }),
      });
      const presignJson = (await presignRes.json()) as {
        bookId?: string;
        blobKey?: string;
        upload?: { url: string; headers: Record<string, string> };
        detail?: string;
      };

      if (!presignRes.ok || !presignJson.bookId || !presignJson.blobKey || !presignJson.upload) {
        throw new Error(presignJson.detail ?? "Upload presign failed");
      }

      await putFileWithProgress(
        presignJson.upload.url,
        presignJson.upload.headers,
        file,
        (pct) => setProgressPct(pct)
      );

      setStage("processing");
      const completeRes = await fetch("/api/uploads/complete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookId: presignJson.bookId,
          blobKey: presignJson.blobKey,
          filename: file.name,
          register,
        }),
      });
      const completeJson = (await completeRes.json()) as {
        bookUrl?: string;
        detail?: string;
      };

      if (!completeRes.ok || !completeJson.bookUrl) {
        throw new Error(completeJson.detail ?? "Book processing failed");
      }

      onClose();
      router.push(completeJson.bookUrl);
      router.refresh();
    } catch (err) {
      setStage("idle");
      setProgressPct(0);
      setErrorMsg(
        err instanceof Error ? err.message : "စာအုပ်တင်ရာတွင် အခက်အခဲ ဖြစ်ပေါ်နေပါသည်။"
      );
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={() => (stage === "idle" ? onClose() : undefined)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t.uploadTitle}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl border border-[var(--shelf-border)] bg-[var(--card-bg)] p-6 sm:p-7 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent-strong)]">
              <BookUp className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-[var(--ink)]">{t.uploadTitle}</h2>
              <p className="text-xs text-[var(--muted)] mt-0.5">{t.uploadDesc}</p>
            </div>
          </div>
          {stage === "idle" ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close upload modal"
              className="rounded-xl p-1.5 text-[var(--muted)] hover:bg-[var(--paper-muted)] hover:text-[var(--ink)]"
            >
              <X className="h-5 w-5" />
            </button>
          ) : null}
        </div>

        {/* Drop Zone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const dropped = e.dataTransfer.files?.[0] ?? null;
            pickFile(dropped);
          }}
          onClick={() => (stage === "idle" ? inputRef.current?.click() : undefined)}
          className={`mt-5 rounded-2xl border-2 border-dashed p-6 text-center transition ${
            dragging
              ? "border-[var(--accent)] bg-[var(--accent-soft)]/50"
              : "border-[var(--shelf-border)] bg-[var(--paper-muted)]/45 hover:bg-[var(--paper-muted)]"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".epub,.pdf,application/epub+zip,application/pdf"
            className="hidden"
            onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
          />
          {file ? (
            <div className="flex flex-col items-center gap-2">
              <FileText className="h-8 w-8 text-[var(--accent)]" />
              <p className="text-sm font-semibold text-[var(--ink)] break-all">
                {file.name}
              </p>
              <p className="text-xs text-[var(--muted)]">
                {(file.size / (1024 * 1024)).toFixed(2)} MB
              </p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <UploadCloud className="h-8 w-8 text-[var(--accent)]" />
              <p className="text-sm font-semibold text-[var(--ink)]">
                {t.chooseFileBtn}
              </p>
              <p className="text-xs text-[var(--muted)]">EPUB / Digital PDF · Max 40 MB</p>
            </div>
          )}
        </div>

        {/* Register Selector */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <button
            type="button"
            disabled={stage !== "idle"}
            onClick={() => setRegister("modern")}
            className={`rounded-2xl border p-3.5 text-left transition ${
              register === "modern"
                ? "border-[var(--accent)] bg-[var(--accent-soft)]/60"
                : "border-[var(--shelf-border)] bg-[var(--paper-bg)] hover:bg-[var(--paper-muted)]"
            }`}
          >
            <p className="text-xs font-bold text-[var(--ink)]">{t.registerModern}</p>
            <p className="mt-1 text-[11px] text-[var(--muted)] leading-relaxed">
              {t.registerModernHint}
            </p>
          </button>
          <button
            type="button"
            disabled={stage !== "idle"}
            onClick={() => setRegister("literary")}
            className={`rounded-2xl border p-3.5 text-left transition ${
              register === "literary"
                ? "border-[var(--accent)] bg-[var(--accent-soft)]/60"
                : "border-[var(--shelf-border)] bg-[var(--paper-bg)] hover:bg-[var(--paper-muted)]"
            }`}
          >
            <p className="text-xs font-bold text-[var(--ink)]">{t.registerLiterary}</p>
            <p className="mt-1 text-[11px] text-[var(--muted)] leading-relaxed">
              {t.registerLiteraryHint}
            </p>
          </button>
        </div>

        {/* Progress Bar */}
        {stage !== "idle" ? (
          <div className="mt-5 space-y-2 rounded-2xl bg-[var(--paper-muted)] p-4">
            <div className="flex items-center justify-between text-xs font-medium text-[var(--ink)]">
              <span className="flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--accent)]" />
                {stage === "uploading" ? t.uploadingLabel : t.processingLabel}
              </span>
              <span>{stage === "uploading" ? `${progressPct}%` : "..."}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-[var(--shelf-border)]">
              <div
                className="h-full rounded-full bg-[var(--accent)] transition-all duration-200"
                style={{
                  width: `${stage === "uploading" ? progressPct : 100}%`,
                }}
              />
            </div>
          </div>
        ) : null}

        {errorMsg ? (
          <div
            role="alert"
            className="mt-4 flex items-start gap-2 rounded-2xl border border-red-300/60 bg-red-500/10 px-3.5 py-3 text-xs text-red-700 dark:text-red-300"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        ) : null}

        {/* Actions */}
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={stage !== "idle"}
            onClick={onClose}
            className="rounded-xl px-4 py-2.5 text-sm font-medium text-[var(--muted)] hover:bg-[var(--paper-muted)] hover:text-[var(--ink)] disabled:opacity-50"
          >
            {t.cancelBtn}
          </button>
          <button
            type="button"
            disabled={!file || stage !== "idle"}
            onClick={handleStartUpload}
            className="rounded-xl bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-contrast)] shadow-sm transition hover:bg-[var(--accent-strong)] disabled:opacity-50"
          >
            {t.uploadBtn}
          </button>
        </div>
      </div>
    </div>
  );
}
