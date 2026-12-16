export type BookRegisterMode = "modern" | "literary";
export type GlossaryKind = "concept" | "person" | "place" | "other";

export interface GlossaryEntry {
  en: string;
  my: string;
  kind?: GlossaryKind;
  notes?: string;
}

export interface QaIssue {
  rule: string;
  line: number;
  detail: string;
}

export interface FluencyMetrics {
  proseWords: number;
  thumaCount: number;
  thinCount: number;
  hmuCount: number;
  hmuPer100w: number;
  haaCount: number;
  haaPer100w: number;
  haaMonotonyParagraphs: number;
  copulaBloatHits: number;
  copulaPer100w: number;
  pronounSaturatedParagraphs: number;
  headingLiteraryLeaks: number;
  literaryLeaks: number;
  nominaliserLeaks: number;
}

export interface BurmeseCleanResult {
  cleanedText: string;
  status: "ok" | "repaired" | "fail";
  fluencyScore: number;
  fluencyMetrics: FluencyMetrics;
  fixes: Record<string, number>;
  hardFails: QaIssue[];
  warnings: QaIssue[];
  activeGlossaryMissing: string[];
  activeGlossaryHints: string[];
  untranslatedLines: QaIssue[];
}

const MY_LETTER = "\\u1000-\\u103F";
const MY_PUNCT = "\\u104A\\u104B\\u104C\\u104D\\u104E\\u104F";

const ZAWGYI_ONLY_RE = /[\u1060-\u107C\u1085-\u1097]/;
const ZAWGYI_ZERO_RE = /[\u1040-\u1049\u101D]{2,}/g;

const MY_LETTER_CHAR_RE = /^[\u1000-\u103F]$/;
const MY_DEPENDENT_CHAR_RE = /^[\u102B-\u103E]$/;

const THUMA_RE = /(?<![\u1000-\u103F])သူမ(?![\u102B-\u103E]|တူ)/g;
const THIN_RE =
  /(?<![\u1000-\u103F])သင်(?:ဟာ|က|တို့|လည်း)?(?=[\s။၊]|$)|(?<![\u1000-\u103F])သင့်(?:ရဲ့|ကို|ဆီ|အတွက်|မှာ|အနေနဲ့)/g;
const HMU_WORD_RE = /[^\s။၊“”"()]+မှု[^\s။၊“”"()]*/g;
const LEXICAL_HMU_RE =
  /(?:\u1019\u103E\u102F[\u1000-\u1021]\u103A|လူမှု|ယဉ်ကျေးမှု|အမှု|ပြစ်မှု|ဥပဒေမှု)/;
const HAA_TOPIC_RE = /ဟာ(?=\s)/g;
const COPULA_BLOAT_RE = /(?:တာပဲ|မှာ|တာ)\s*ဖြစ်ပါတယ်/g;

// Longest first so "ပါတယ်" precedes "ပါ" / "တယ်"
const SPLIT_PARTICLES = [
  "ပါတယ်",
  "ပေမဲ့",
  "ဟုတ်",
  "တယ်",
  "နော်",
  "ပေါ့",
  "လား",
  "ပါ",
  "လေ",
  "လဲ",
];

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function isAsciiOnly(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    if (value.charCodeAt(i) >= 128) return false;
  }
  return true;
}

export function filterGlossaryForText(
  entries: GlossaryEntry[],
  text: string
): GlossaryEntry[] {
  if (!entries.length || !text) return [];
  const active: GlossaryEntry[] = [];
  for (const item of entries) {
    const term = item.en.trim();
    if (!term) continue;
    if (isAsciiOnly(term)) {
      const pattern = new RegExp(
        `(?<![A-Za-z0-9])${escapeRegex(term)}(?:s|es|'s|’s)?(?![A-Za-z0-9])`,
        "i"
      );
      if (pattern.test(text)) {
        active.push(item);
        continue;
      }
      if (item.kind === "person" && term.includes(" ")) {
        const parts = term.split(/\s+/).filter(Boolean);
        const surname = parts[parts.length - 1] ?? "";
        if (surname.length >= 4 && /^[A-Za-z-]+$/.test(surname)) {
          const surnameRe = new RegExp(
            `(?<![A-Za-z0-9])${escapeRegex(surname)}(?:'s|’s)?(?![A-Za-z0-9])`,
            "i"
          );
          if (surnameRe.test(text)) {
            active.push(item);
          }
        }
      }
    } else if (text.includes(term)) {
      active.push(item);
    }
  }
  return active;
}

export function repairSplitParticlesLine(line: string): {
  text: string;
  fixes: string[];
} {
  const fixes: string[] = [];
  let text = line;
  let changed = true;

  while (changed) {
    changed = false;
    let bestIdx = -1;
    let bestParticle = "";

    for (const particle of SPLIT_PARTICLES) {
      let start = 0;
      while (true) {
        const i = text.indexOf(particle, start);
        if (i < 0) break;
        start = i + 1;

        const afterPos = i + particle.length;
        const afterChar = afterPos < text.length ? text.charAt(afterPos) : "";
        if (afterChar && MY_DEPENDENT_CHAR_RE.test(afterChar)) {
          continue;
        }
        if (i < 2 || text.charAt(i - 1) !== " ") {
          continue;
        }
        if (!MY_LETTER_CHAR_RE.test(text.charAt(i - 2))) {
          continue;
        }
        if (
          afterChar &&
          (MY_LETTER_CHAR_RE.test(afterChar) || MY_DEPENDENT_CHAR_RE.test(afterChar))
        ) {
          continue;
        }
        if (bestIdx < 0 || i < bestIdx) {
          bestIdx = i;
          bestParticle = particle;
        }
        break;
      }
    }

    if (bestIdx >= 0) {
      fixes.push(bestParticle);
      text = text.slice(0, bestIdx - 1) + text.slice(bestIdx);
      changed = true;
    }
  }

  return { text, fixes };
}

function cleanProseLine(line: string): {
  text: string;
  stats: Record<string, number>;
} {
  const stats: Record<string, number> = {};

  // Protect code spans, markdown links/images, [[IMG:...]] tags, and URLs BEFORE punctuation/spacing edits
  const protectedTokens: string[] = [];
  let s = line.replace(
    /`[^`]+`|!?\[[^\]]*\]\([^)]+\)|\[\[IMG:[^\]]+\]\]|https?:\/\/\S+/gi,
    (match) => {
      const idx = protectedTokens.length;
      protectedTokens.push(match);
      return `\x00P${idx}\x00`;
    }
  );

  // V2b: ရှ without stray asat & နော့ -> နော်
  let sNew = s.replace(/\u101b\u103a\u103e/g, "\u101b\u103e");
  if (sNew !== s) {
    stats.orthography_sha_fixed = (stats.orthography_sha_fixed ?? 0) + 1;
    s = sNew;
  }

  const nawRe = new RegExp(
    `\\u1014\\u1031\\u102c\\u1037(?=$|\\s|[${MY_PUNCT}.?!,)\\"”’])`,
    "g"
  );
  sNew = s.replace(nawRe, "နော်");
  if (sNew !== s) {
    stats.orthography_naw_fixed = (stats.orthography_naw_fixed ?? 0) + 1;
    s = sNew;
  }

  // V3: remove space before ။ or ၊
  sNew = s.replace(/[ \t]+([။၊])/g, "$1");
  if (sNew !== s) {
    stats.space_before_punct_fixed = (stats.space_before_punct_fixed ?? 0) + 1;
    s = sNew;
  }

  // V3: ASCII period right after Myanmar char -> ။
  sNew = s.replace(/(?<=[\u1000-\u1049\u104C-\u104F])\.(?!\.)/g, "။");
  if (sNew !== s) {
    stats.ascii_period_fixed = (stats.ascii_period_fixed ?? 0) + 1;
    s = sNew;
  }

  // V3: doubled or mixed Burmese punctuation -> ။
  sNew = s.replace(/[။၊]{2,}/g, "။");
  if (sNew !== s) {
    stats.doubled_punct_fixed = (stats.doubled_punct_fixed ?? 0) + 1;
    s = sNew;
  }

  // V7: calibrated split-particle repair
  const sp = repairSplitParticlesLine(s);
  if (sp.fixes.length > 0) {
    stats.split_particles_fixed = (stats.split_particles_fixed ?? 0) + sp.fixes.length;
    s = sp.text;
  }

  // MLF spacing: ensure space between ASCII alphanumeric/closing-paren and Myanmar letters
  const latinMy1 = new RegExp(`([A-Za-z0-9)])([${MY_LETTER}])`, "g");
  const latinMy2 = new RegExp(`([${MY_LETTER}])([A-Za-z0-9(])`, "g");
  const sSpaced = s.replace(latinMy1, "$1 $2").replace(latinMy2, "$1 $2");
  if (sSpaced !== s) {
    stats.latin_my_spacing_fixed = (stats.latin_my_spacing_fixed ?? 0) + 1;
    s = sSpaced;
  }

  // V6: collapse extra horizontal spaces while keeping indentation
  const mIndent = /^(\s*)(.*)$/.exec(s);
  if (mIndent) {
    const indent = mIndent[1] ?? "";
    const body = mIndent[2] ?? "";
    const bodyCollapsed = body.replace(/ {2,}/g, " ");
    if (bodyCollapsed !== body) {
      stats.double_spaces_fixed = (stats.double_spaces_fixed ?? 0) + 1;
      s = indent + bodyCollapsed;
    }
  }

  for (let idx = 0; idx < protectedTokens.length; idx += 1) {
    const token = protectedTokens[idx] ?? "";
    s = s.replace(`\x00P${idx}\x00`, token);
  }

  return { text: s, stats };
}

export function cleanBurmeseMarkdown(
  rawText: string,
  options: {
    register?: BookRegisterMode;
    glossaryEntries?: GlossaryEntry[];
    sourceText?: string | null;
  } = {}
): BurmeseCleanResult {
  const register: BookRegisterMode = options.register ?? "modern";
  const glossaryEntries = options.glossaryEntries ?? [];
  const sourceText = options.sourceText ?? null;

  // V2: NFC normalize entire document
  const textNfc = rawText.normalize("NFC");
  const fixesSummary: Record<string, number> = {};
  if (textNfc !== rawText) {
    fixesSummary.nfc_normalized = 1;
  }

  const lines = textNfc.split(/\r?\n/);
  // Keep trailing newline behavior matching rawText
  if (rawText.endsWith("\n") && lines.length > 0 && lines[lines.length - 1] === "") {
    lines.pop();
  }

  const outLines: string[] = [];
  let inFence = false;

  for (const line of lines) {
    const stripped = line.trim();
    if (stripped.startsWith("```")) {
      inFence = !inFence;
      outLines.push(line);
      continue;
    }
    if (
      inFence ||
      stripped.startsWith("<!--") ||
      stripped.startsWith("![") ||
      /^\[\[IMG:/i.test(stripped)
    ) {
      outLines.push(line);
      continue;
    }
    const { text: cleanedLine, stats: lineStats } = cleanProseLine(line);
    for (const [k, v] of Object.entries(lineStats)) {
      fixesSummary[k] = (fixesSummary[k] ?? 0) + v;
    }
    outLines.push(cleanedLine);
  }

  const cleaned = outLines.join("\n") + (rawText.endsWith("\n") ? "\n" : "");
  const cleanedLines = cleaned.split("\n");
  if (cleaned.endsWith("\n") && cleanedLines.length > 0 && cleanedLines[cleanedLines.length - 1] === "") {
    cleanedLines.pop();
  }

  const hardFails: QaIssue[] = [];
  const warnings: QaIssue[] = [];

  // V1 / V11: Zawgyi detection
  cleanedLines.forEach((ln, zeroIdx) => {
    const lineNo = zeroIdx + 1;
    const zgMatch = ZAWGYI_ONLY_RE.exec(ln);
    if (zgMatch) {
      const code = zgMatch[0].charCodeAt(0).toString(16).toUpperCase().padStart(4, "0");
      hardFails.push({
        rule: "V1.zawgyi",
        line: lineNo,
        detail: `Zawgyi-only codepoint U+${code} found`,
      });
    }
    for (const zm of ln.matchAll(ZAWGYI_ZERO_RE)) {
      if (zm[0].includes("\u101d")) {
        hardFails.push({
          rule: "V11.zawgyi_zero",
          line: lineNo,
          detail: `Letter ဝ (U+101D) used inside digit sequence '${zm[0]}'`,
        });
      }
    }
  });

  // Register consistency & 7-Dimension fluency audit
  inFence = false;
  let proseWords = 0;
  let headingLeakCount = 0;
  let literaryLeakCount = 0;
  let nominaliserCount = 0;
  let spokenLeakCount = 0;
  let thumaCount = 0;
  const thumaLines: number[] = [];
  let thinCount = 0;
  const thinLines: number[] = [];
  const hmuWords: string[] = [];
  let haaCount = 0;
  let copBloatHits = 0;
  const copBloatLines: number[] = [];
  let copulaEndingCount = 0;
  let calqueCount = 0;

  const lockedHmuTerms = glossaryEntries
    .map((g) => g.my.trim())
    .filter((my) => my.includes("မှု"));

  const paragraphs: Array<{ startLine: number; text: string }> = [];
  let curParaLines: string[] = [];
  let curParaStart = 0;

  const flushPara = () => {
    if (curParaLines.length > 0) {
      paragraphs.push({
        startLine: curParaStart,
        text: curParaLines.join(" "),
      });
      curParaLines = [];
      curParaStart = 0;
    }
  };

  cleanedLines.forEach((ln, zeroIdx) => {
    const lineNo = zeroIdx + 1;
    const s = ln.trim();
    if (s.startsWith("```")) {
      flushPara();
      inFence = !inFence;
      return;
    }
    if (
      inFence ||
      !s ||
      s.startsWith("![") ||
      /^\[\[IMG:/i.test(s) ||
      s.startsWith("|") ||
      s.startsWith("<!--") ||
      /^[-*_]{3,}$/.test(s)
    ) {
      flushPara();
      return;
    }

    if (s.startsWith("#")) {
      flushPara();
      if (register === "modern") {
        const headingBody = s.replace(/^#+\s*/, "");
        const hNoQuotes = headingBody.replace(/“[^”]*”|"[^"]*"/g, "");
        if (
          /သည်(?:[။၊\s()]|$)/.test(hNoQuotes) ||
          /၏(?:[။၊\s()]|$)/.test(hNoQuotes) ||
          hNoQuotes.includes("များဆိုင်ရာ")
        ) {
          headingLeakCount += 1;
          warnings.push({
            rule: "REG.heading_literary_leak",
            line: lineNo,
            detail: "Literary marker ('သည်'/'၏'/'များဆိုင်ရာ') found in modern heading",
          });
        }
        if (hNoQuotes.includes("ခြင်း")) {
          nominaliserCount += 1;
          warnings.push({
            rule: "REG.nominaliser",
            line: lineNo,
            detail: "Literary AI nominaliser 'ခြင်း' found in heading (prefer 'တာ')",
          });
        }
        const tHits = headingBody.match(THUMA_RE);
        if (tHits) {
          thumaCount += tHits.length;
          thumaLines.push(lineNo);
        }
      }
      return;
    }

    if (curParaLines.length === 0) {
      curParaStart = lineNo;
    }
    curParaLines.push(s);

    proseWords += s.split(/\s+/).filter(Boolean).length;
    const noQuotes = s.replace(/“[^”]*”|"[^"]*"/g, "");

    if (register === "modern") {
      if (noQuotes.includes("ခြင်း")) {
        nominaliserCount += 1;
        warnings.push({
          rule: "REG.nominaliser",
          line: lineNo,
          detail: "Literary AI nominaliser 'ခြင်း' found in modern register narration (prefer 'တာ')",
        });
      }
      if (/သည်(?:[။\s]|$)/.test(noQuotes) || /၏(?:[။\s]|$)/.test(noQuotes)) {
        literaryLeakCount += 1;
        warnings.push({
          rule: "REG.literary_leak",
          line: lineNo,
          detail: "Literary final 'သည်'/'၏' found outside quotes in modern narration",
        });
      }
      if (
        /ခြင်း\s*ခံရ/.test(noQuotes) ||
        /အခြားစကားလုံးများဖြင့်\s*ဆိုရသော်|(?<![\u1000-\u103F])၎င်း၏/.test(noQuotes)
      ) {
        calqueCount += 1;
        warnings.push({
          rule: "STYLE.translationese_calque",
          line: lineNo,
          detail: "Translationese calque phrasing detected (e.g. 'ခြင်း ခံရ', '၎င်း၏') — rephrase into natural active Burmese",
        });
      }
      const tHits = s.match(THUMA_RE);
      if (tHits) {
        thumaCount += tHits.length;
        thumaLines.push(lineNo);
      }
      const thinHits = noQuotes.match(THIN_RE);
      if (thinHits) {
        thinCount += thinHits.length;
        thinLines.push(lineNo);
      }
      const hmuMatches = s.match(HMU_WORD_RE);
      if (hmuMatches) {
        for (const w of hmuMatches) {
          if (LEXICAL_HMU_RE.test(w)) continue;
          if (lockedHmuTerms.some((term) => w.includes(term))) continue;
          hmuWords.push(w);
        }
      }
      const haaMatches = s.match(HAA_TOPIC_RE);
      if (haaMatches) haaCount += haaMatches.length;

      const cHits = noQuotes.match(COPULA_BLOAT_RE);
      if (cHits) {
        copBloatHits += cHits.length;
        copBloatLines.push(lineNo);
      }
      const copEndings = noQuotes.match(/ဖြစ်(?:ပါ)?တယ်/g);
      if (copEndings) copulaEndingCount += copEndings.length;
    } else if (register === "literary") {
      if (/(?:ပါ)?တယ်(?:[။\s]|$)/.test(noQuotes)) {
        spokenLeakCount += 1;
        warnings.push({
          rule: "REG.spoken_leak",
          line: lineNo,
          detail: "Spoken 'တယ်' ending found outside quotes in literary narration",
        });
      }
    }
  });
  flushPara();

  const hmuCount = hmuWords.length;
  const denom = Math.max(1, proseWords);
  const hmuPer100w = Number(((hmuCount / denom) * 100).toFixed(2));
  const haaPer100w = Number(((haaCount / denom) * 100).toFixed(2));
  const copulaPer100w = Number(((copulaEndingCount / denom) * 100).toFixed(2));

  const paraHaaLines: number[] = [];
  const satParas: Array<{ line: number; we: number; thuto: number }> = [];

  if (register === "modern") {
    for (const para of paragraphs) {
      const haaInPara = para.text.match(HAA_TOPIC_RE)?.length ?? 0;
      if (haaInPara >= 3) {
        paraHaaLines.push(para.startLine);
      }
      const weCnt = para.text.match(/ကျွန်တော်တို့/g)?.length ?? 0;
      const thutoCnt = para.text.match(/သူတို့/g)?.length ?? 0;
      if (weCnt >= 4 || thutoCnt >= 3) {
        satParas.push({ line: para.startLine, we: weCnt, thuto: thutoCnt });
      }
    }

    if (thumaCount > 0 && thumaLines[0] !== undefined) {
      const linePreview = thumaLines.slice(0, 12).join(", ");
      warnings.push({
        rule: "REG.calqued_pronoun_thuma",
        line: thumaLines[0],
        detail: `Calqued pronoun 'သူမ' used ${thumaCount}x (lines ${linePreview}) — prefer 'သူ'/'သူ့', name/role, or pro-drop`,
      });
    }
    if (thinCount > 0 && thinLines[0] !== undefined) {
      const linePreview = thinLines.slice(0, 12).join(", ");
      warnings.push({
        rule: "REG.stiff_pronoun_thin",
        line: thinLines[0],
        detail: `Stiff 'သင်/သင့်' used ${thinCount}x outside quotes (lines ${linePreview}) — prefer 'ကိုယ်'/'ကိုယ့်', pro-drop, or 'ကျွန်တော်တို့'`,
      });
    }
    if (proseWords >= 150 && hmuPer100w > 2.5) {
      const counts = new Map<string, number>();
      for (const w of hmuWords) counts.set(w, (counts.get(w) ?? 0) + 1);
      const topHmu = [...counts.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([w, c]) => `${w} (${c})`)
        .join(", ");
      warnings.push({
        rule: "STYLE.hmu_density",
        line: 0,
        detail: `High 'မှု' nominalisation density: ${hmuCount}x (${hmuPer100w}/100w > 2.5); unpack into living verbs (${topHmu})`,
      });
    }
    if ((proseWords >= 150 && haaPer100w > 2.2) || paraHaaLines.length > 0) {
      const paraNote =
        paraHaaLines.length > 0
          ? `; >=3 'ဟာ ' in paragraph line(s) ${paraHaaLines.slice(0, 8).join(", ")}`
          : "";
      warnings.push({
        rule: "STYLE.haa_monotony",
        line: paraHaaLines[0] ?? 0,
        detail: `Topic marker 'ဟာ' overuse (${haaCount}x, ${haaPer100w}/100w${paraNote}) — rotate with 'ဆိုတာ', 'ကတော့', 'က', or Ø`,
      });
    }
    if (copBloatHits > 0 || (proseWords >= 150 && copulaPer100w > 1.5)) {
      warnings.push({
        rule: "STYLE.copula_bloat",
        line: copBloatLines[0] ?? 0,
        detail: `Heavy copula padding (${copBloatHits} padded 'တာ/မှာ ဖြစ်ပါတယ်'; ${copulaEndingCount}x 'ဖြစ်(ပါ)တယ်', ${copulaPer100w}/100w) — trim to '...တာပါ' / '...ပါတယ်'`,
      });
    }
    if (satParas.length > 0 && satParas[0]) {
      const satDesc = satParas
        .slice(0, 6)
        .map((p) => `L${p.line}(ကျွန်တော်တို့:${p.we},သူတို့:${p.thuto})`)
        .join(", ");
      warnings.push({
        rule: "STYLE.pronoun_saturation",
        line: satParas[0].line,
        detail: `Pronoun saturation in paragraph(s) ${satDesc} — apply pro-drop or demonstratives ('အဲဒါတွေ')`,
      });
    }
  }

  let score = 100.0;
  score -= hardFails.length * 20.0;
  if (register === "modern") {
    score -= thumaCount * 3.0;
    score -= thinCount * 2.0;
    score -= calqueCount * 3.0;
    score -= (literaryLeakCount + nominaliserCount + headingLeakCount) * 5.0;
    if (proseWords >= 150 && hmuPer100w > 2.2) {
      score -= Math.min(15.0, (hmuPer100w - 2.2) * 5.0);
    }
    if (proseWords >= 150 && haaPer100w > 2.0) {
      score -= Math.min(15.0, (haaPer100w - 2.0) * 5.0);
    }
    score -= paraHaaLines.length * 3.0;
    score -= satParas.length * 3.0;
    const copDensityPen =
      proseWords >= 150 ? Math.max(0.0, copulaPer100w - 1.5) * 4.0 : 0.0;
    score -= Math.min(12.0, copBloatHits * 2.0 + copDensityPen);
  } else if (register === "literary") {
    score -= spokenLeakCount * 5.0;
  }

  // Glossary compliance check
  const activeGlossaryMissing: string[] = [];
  const activeGlossaryHints: string[] = [];
  if (glossaryEntries.length > 0) {
    const checkScope = sourceText
      ? filterGlossaryForText(glossaryEntries, sourceText)
      : glossaryEntries;
    for (const g of checkScope) {
      const isFlexibleKind =
        g.kind === "person" || g.kind === "place" || g.kind === "other";
      if (cleaned.includes(g.my)) {
        continue;
      }
      if (isFlexibleKind) {
        const myTokens = g.my
          .split(/[\s()[\]“”"',။၊]+/)
          .filter((tok) => (tok.match(/[\u1000-\u103F]/g)?.length ?? 0) >= 2);
        const tokenMatched = myTokens.some((tok) => cleaned.includes(tok));
        if (!tokenMatched) {
          activeGlossaryHints.push(`${g.en} -> ${g.my}`);
        }
      } else {
        activeGlossaryMissing.push(`${g.en} -> ${g.my}`);
      }
    }
    if (activeGlossaryMissing.length > 0) {
      warnings.push({
        rule: "GLOSSARY.missing",
        line: 0,
        detail: `Expected glossary concept(s) missing from prose: ${activeGlossaryMissing.slice(0, 8).join(", ")}`,
      });
    }
    if (activeGlossaryHints.length > 0) {
      warnings.push({
        rule: "GLOSSARY.hint",
        line: 0,
        detail: `Optional person/place spelling reminder: ${activeGlossaryHints.slice(0, 6).join(", ")}`,
      });
    }
  }

  // Untranslated English prose leak check
  const untranslatedLines: QaIssue[] = [];
  inFence = false;
  cleanedLines.forEach((ln, zeroIdx) => {
    const lineNo = zeroIdx + 1;
    const s = ln.trim();
    if (s.startsWith("```")) {
      inFence = !inFence;
      return;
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
      return;
    }
    const sPlain = s.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1");
    const latinWords = sPlain.match(/\b[A-Za-z]{2,}\b/g) ?? [];
    const myChars = sPlain.match(/[\u1000-\u104F]/g)?.length ?? 0;
    if (latinWords.length >= 20 && myChars < 10) {
      const issue: QaIssue = {
        rule: "V8.untranslated_block",
        line: lineNo,
        detail: `Line appears untranslated (${latinWords.length} English words, ${myChars} Myanmar chars)`,
      };
      warnings.push(issue);
      untranslatedLines.push(issue);
    }
  });

  const fluencyScore = Math.max(0, Math.min(100, Math.round(score)));

  return {
    cleanedText: cleaned,
    status:
      hardFails.length > 0
        ? "fail"
        : Object.keys(fixesSummary).length > 0
          ? "repaired"
          : "ok",
    fluencyScore,
    fluencyMetrics: {
      proseWords,
      thumaCount,
      thinCount,
      hmuCount,
      hmuPer100w,
      haaCount,
      haaPer100w,
      haaMonotonyParagraphs: paraHaaLines.length,
      copulaBloatHits: copBloatHits,
      copulaPer100w,
      pronounSaturatedParagraphs: satParas.length,
      headingLiteraryLeaks: headingLeakCount,
      literaryLeaks: literaryLeakCount,
      nominaliserLeaks: nominaliserCount,
    },
    fixes: fixesSummary,
    hardFails,
    warnings,
    activeGlossaryMissing,
    activeGlossaryHints,
    untranslatedLines,
  };
}

const CANDIDATE_STOPWORDS = new Set([
  "The", "This", "That", "These", "Those", "What", "When", "Where", "Why", "How",
  "While", "After", "Before", "During", "Because", "However", "Although", "Though",
  "Since", "Until", "Unless", "Meanwhile", "Furthermore", "Moreover", "Instead",
  "Chapter", "Section", "Part", "Book", "Introduction", "Conclusion", "Epilogue",
  "Preface", "Foreword", "Acknowledgments", "Contents", "Index", "About", "Author",
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  "January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December", "First", "Second", "Third",
  "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten",
  "Some", "Many", "Most", "Every", "Each", "Here", "There", "Then", "They",
  "Their", "Them", "Your", "Yours", "Our", "Ours", "With", "From", "Into",
  "Over", "Under", "Like", "Just", "Only", "Even", "Still", "Also", "Well",
  "Now", "But", "And", "For", "Nor", "Yet", "Not", "Yes", "All", "Any",
  "She", "His", "Her", "Him", "Its", "You", "Who", "Whom", "Whose", "Which",
  "Such", "More", "Much", "Very", "Other", "Another", "Back", "Once", "Soon",
]);

export function extractCandidateTerms(
  text: string,
  existingEntries: GlossaryEntry[] = [],
  limit = 24
): Array<{ term: string; count: number }> {
  if (!text) return [];
  const existingSet = new Set(
    existingEntries.map((g) => g.en.trim().toLowerCase()).filter(Boolean)
  );

  // Remove code blocks, URLs, markdown image tags, and comments
  const cleaned = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/https?:\/\/\S+/g, " ");

  const counts = new Map<string, number>();

  // 1. Multi-word capitalized phrases / proper names (e.g. "Daniel Sahl", "B. F. Skinner", "Scarcity Loop")
  const multiRe =
    /\b([A-Z][a-zA-Z’'-]+(?:\s+(?:of|the|and|for|de|von|van|[A-Z]\.?|[A-Z][a-zA-Z’'-]+)){1,3})\b/g;
  for (const m of cleaned.matchAll(multiRe)) {
    const raw = (m[1] ?? "").replace(/[’']s$/i, "").trim();
    const parts = raw.split(/\s+/);
    if (parts.length < 2) continue;
    if (parts[0] && CANDIDATE_STOPWORDS.has(parts[0])) continue;
    if (parts[parts.length - 1] && ["of", "the", "and", "for"].includes(parts[parts.length - 1]!.toLowerCase())) {
      continue;
    }
    counts.set(raw, (counts.get(raw) ?? 0) + 1);
  }

  // 2. Recurring standalone capitalized proper names (skip obvious sentence starts)
  const singleRe = /(?:^|[^.!?\n]\s+)\b([A-Z][a-z]{2,}(?:[’']s)?)\b/g;
  for (const m of cleaned.matchAll(singleRe)) {
    const raw = (m[1] ?? "").replace(/[’']s$/i, "").trim();
    if (!raw || CANDIDATE_STOPWORDS.has(raw)) continue;
    counts.set(raw, (counts.get(raw) ?? 0) + 1);
  }

  const results: Array<{ term: string; count: number; score: number }> = [];
  for (const [term, count] of counts.entries()) {
    const lower = term.toLowerCase();
    if (existingSet.has(lower)) continue;
    const isMulti = term.includes(" ");
    if (!isMulti && count < 2) continue;
    // Skip single-word duplicate of a stronger multi-word phrase if count <= multi count
    let shadowedByMulti = false;
    if (!isMulti) {
      for (const [other, otherCnt] of counts.entries()) {
        if (
          other.includes(" ") &&
          other.toLowerCase().split(/\s+/).includes(lower) &&
          otherCnt >= Math.max(1, Math.floor(count / 2))
        ) {
          shadowedByMulti = true;
          break;
        }
      }
    }
    if (shadowedByMulti) continue;
    results.push({
      term,
      count,
      score: count * (isMulti ? 2.5 : 1),
    });
  }

  results.sort((a, b) => b.score - a.score || b.count - a.count || a.term.localeCompare(b.term));
  return results.slice(0, limit).map(({ term, count }) => ({ term, count }));
}
