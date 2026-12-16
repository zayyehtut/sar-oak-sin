import { extractAssetFilename, rebindChunkImages } from "../epub/chunker";
import {
  cleanBurmeseMarkdown,
  type BookRegisterMode,
  type BurmeseCleanResult,
  type GlossaryEntry,
  type QaIssue,
} from "./cleaner";

export interface FluencyGateEvaluation {
  cleanedText: string;
  passedGate: boolean;
  fluencyScore: number;
  hardFails: QaIssue[];
  warnings: QaIssue[];
  fixes: Record<string, number>;
  report: BurmeseCleanResult;
}

export function extractProseOnlyText(markdown: string): string {
  const lines = markdown.split(/\r?\n/);
  const kept: string[] = [];
  let inFence = false;

  for (const line of lines) {
    const s = line.trim();
    if (s.startsWith("```")) {
      inFence = !inFence;
      continue;
    }
    if (
      inFence ||
      !s ||
      s.startsWith("#") ||
      s.startsWith("![") ||
      /^\[\[IMG:/i.test(s) ||
      s.startsWith("|") ||
      s.startsWith("<!--")
    ) {
      continue;
    }
    kept.push(
      s
        .replace(/\[\[\s*IMG\s*:\s*\d+(?:\s*\|\s*[^\]]*)?\s*\]\]/gi, "")
        .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    );
  }
  return kept.join(" ");
}

export function extractRequiredImageFilenames(markdown: string): string[] {
  const found = new Set<string>();
  const linkRe = /!\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
  for (const m of markdown.matchAll(linkRe)) {
    const target = m[1]?.trim() ?? "";
    const fname = extractAssetFilename(target);
    if (fname) found.add(fname);
  }
  return [...found];
}

export function evaluateChunkFluency(input: {
  burmeseMd: string;
  sourceMd: string;
  register: BookRegisterMode;
  glossaryEntries: GlossaryEntry[];
  minMyanmarCharsPerSourceWord?: number;
  passScoreThreshold?: number;
}): FluencyGateEvaluation {
  const minRatio = input.minMyanmarCharsPerSourceWord ?? 6.0;
  const passThreshold = input.passScoreThreshold ?? 90;

  // Automatically rebind [[IMG:N]] tokens & normalize asset paths before checking
  const reboundMd = rebindChunkImages(input.burmeseMd, input.sourceMd);

  const base = cleanBurmeseMarkdown(reboundMd, {
    register: input.register,
    glossaryEntries: input.glossaryEntries,
    sourceText: input.sourceMd,
  });

  const hardFails: QaIssue[] = [...base.hardFails];
  const warnings: QaIssue[] = [...base.warnings];
  let score = base.fluencyScore;

  // 1. Close V8.untranslated_block bypass (English-only text must NEVER pass)
  for (const issue of base.untranslatedLines) {
    hardFails.push(issue);
  }

  // 2. Close dropped diagram link bypass (every real source image must survive in burmeseMd)
  const expectedImages = extractRequiredImageFilenames(input.sourceMd);
  const actualImages = new Set(extractRequiredImageFilenames(base.cleanedText));
  const missingImages = expectedImages.filter((fname) => !actualImages.has(fname));
  if (missingImages.length > 0) {
    hardFails.push({
      rule: "IMG.missing",
      line: 0,
      detail: `Missing required diagram marker(s)/link(s): ${missingImages
        .map((f) => `assets/${f}`)
        .join(", ")}`,
    });
  }

  // 3. Close anti-summarization completeness bypass
  const sourceProse = extractProseOnlyText(input.sourceMd);
  const sourceProseWords = sourceProse.split(/\s+/).filter(Boolean).length;
  if (sourceProseWords >= 120) {
    const targetProse = extractProseOnlyText(base.cleanedText);
    const myChars = targetProse.match(/[\u1000-\u104F]/g)?.length ?? 0;
    const ratio = myChars / sourceProseWords;
    if (ratio < minRatio) {
      hardFails.push({
        rule: "COMPLETENESS.too_short",
        line: 0,
        detail: `Translation appears truncated/summarized (${myChars} Myanmar chars for ${sourceProseWords} source words, ratio ${ratio.toFixed(1)} < ${minRatio}). Translate every paragraph completely.`,
      });
    }
  }

  // 4. Close glossary omission bypass (strictly enforced for 'concept' terms; 'person'/'place'/'other' remain soft warnings)
  if (base.activeGlossaryMissing.length > 0) {
    const penalty = Math.min(30, base.activeGlossaryMissing.length * 10);
    score = Math.max(0, score - penalty);
    hardFails.push({
      rule: "GLOSSARY.missing",
      line: 0,
      detail: `Missing locked glossary terms: ${base.activeGlossaryMissing.join(", ")}`,
    });
  }

  if (hardFails.length > 0) {
    score = Math.min(score, Math.max(0, 100 - hardFails.length * 20));
  }

  const passedGate = hardFails.length === 0 && score >= passThreshold;

  return {
    cleanedText: base.cleanedText,
    passedGate,
    fluencyScore: score,
    hardFails,
    warnings,
    fixes: base.fixes,
    report: {
      ...base,
      fluencyScore: score,
      hardFails,
      warnings,
      status: passedGate ? (Object.keys(base.fixes).length > 0 ? "repaired" : "ok") : "fail",
    },
  };
}
