import { describe, expect, it } from "vitest";
import {
  cleanBurmeseMarkdown,
  extractCandidateTerms,
  filterGlossaryForText,
} from "@/lib/burmese/cleaner";
import { evaluateChunkFluency } from "@/lib/burmese/fluency";
import { countMyanmarAndLatin, firstGraphemeCluster } from "@/lib/burmese/reading-time";
import { rebindChunkImages } from "@/lib/epub/chunker";

describe("Burmese cleaner & reading time", () => {
  it("reattaches split verbal particles and repairs punctuation while protecting image/link URLs", () => {
    const res = cleanBurmeseMarkdown(
      "စနစ်ကို စစ်ဆေး ပါတယ်.\n![Figure](./assets/ch_01_img_01.webp)\n[[IMG:2 | ဥပမာပုံ]]\nအချက်အလက်တွေ များတယ် ။",
      { register: "modern" }
    );
    expect(res.cleanedText).toContain("စနစ်ကို စစ်ဆေးပါတယ်။");
    expect(res.cleanedText).toContain("![Figure](./assets/ch_01_img_01.webp)");
    expect(res.cleanedText).toContain("[[IMG:2 | ဥပမာပုံ]]");
    expect(res.cleanedText).toContain("အချက်အလက်တွေ များတယ်။");
  });

  it("excludes natural lexical မှု nouns and locked glossary မှု terms from nominaliser warnings", () => {
    const res = cleanBurmeseMarkdown(
      "ရှားပါးမှု သဘောတရားက လူမှု ဘဝနဲ့ ယဉ်ကျေးမှု အပေါ် လွှမ်းမိုးပါတယ်။",
      {
        register: "modern",
        glossaryEntries: [
          { en: "scarcity", my: "ရှားပါးမှု", kind: "concept" },
        ],
      }
    );
    expect(res.fluencyMetrics.hmuCount).toBe(0);
  });

  it("extracts full Myanmar stacked grapheme cluster for book covers", () => {
    expect(firstGraphemeCluster("မြန်မာစာ")).toBe("မြ");
    expect(firstGraphemeCluster("သီတဂူ")).toBe("သီ");
    expect(firstGraphemeCluster("Atomic Habits")).toBe("A");
    expect(firstGraphemeCluster("")).toBe("စ");
  });

  it("computes reading minutes across Myanmar characters and Latin words", () => {
    const stats = countMyanmarAndLatin("က".repeat(1800) + " AI system");
    expect(stats.myanmarChars).toBe(1800);
    expect(stats.latinWords).toBe(2);
    expect(stats.readingMinutes).toBeGreaterThanOrEqual(2);
  });

  it("filters active glossary entries including plurals and surname matches cleanly", () => {
    const entries = [
      { en: "neural network", my: "နျူရယ်ကွန်ရက်", kind: "concept" as const },
      { en: "Daniel Kahneman", my: "ဒန်နီရယ် ကန်နီမန်", kind: "person" as const },
      { en: "gradient descent", my: "ဂရေဒီယန့် ဆင်းသက်နည်း", kind: "concept" as const },
    ];
    const active = filterGlossaryForText(
      entries,
      "This chapter discusses Neural Networks and Kahneman's experiments."
    );
    expect(active.map((e) => e.en)).toEqual([
      "neural network",
      "Daniel Kahneman",
    ]);
  });

  it("extracts recurring capitalized candidate terms excluding locked glossary entries", () => {
    const sample =
      "The Scarcity Loop drives human behavior. In Daniel Sahl experiments, Scarcity Loop triggers reward cycles. Daniel Sahl studied labs in Bolivia. Bolivia offered clear comparisons.";
    const candidates = extractCandidateTerms(sample, [
      { en: "Bolivia", my: "ဘိုလီးဗီးယား", kind: "place" },
    ]);
    expect(candidates.map((c) => c.term)).toContain("Scarcity Loop");
    expect(candidates.map((c) => c.term)).toContain("Daniel Sahl");
    expect(candidates.map((c) => c.term)).not.toContain("Bolivia");
  });
});

describe("Burmese fluency gate & [[IMG:N]] rebinding", () => {
  const richBurmese =
    "ဒီစနစ်က စာဖတ်သူတိုင်း နည်းပညာပိုင်းဆိုင်ရာ အယူအဆတွေကို ရှင်းရှင်းလင်းလင်း နားလည်စေဖို့ ရည်ရွယ်ထားပါတယ်။ " +
    "အချက်အလက်တွေကို စနစ်တကျ ခွဲခြမ်းစိတ်ဖြာပြီး တိကျတဲ့ နမူနာတွေနဲ့ ရှင်းပြထားပါတယ်။ " +
    "နေ့စဉ်လုပ်ငန်းခွင်မှာ တကယ်အသုံးချနိုင်ဖို့ အခြေခံသဘောတရားတွေကို အဆင့်ဆင့် လေ့လာကြည့်ကြရအောင်။ ";

  it("rejects untranslated English paragraphs with V8.untranslated_block", () => {
    const englishLeak =
      "This entire paragraph was accidentally left in plain English prose without translating any part of the sentences into natural Burmese for readers to understand properly across chapters.";
    const evalRes = evaluateChunkFluency({
      burmeseMd: englishLeak + "\n\n" + richBurmese,
      sourceMd: englishLeak,
      register: "modern",
      glossaryEntries: [],
    });
    expect(evalRes.passedGate).toBe(false);
    expect(evalRes.hardFails.some((f) => f.rule === "V8.untranslated_block")).toBe(true);
  });

  it("rejects dropped required diagram links with IMG.missing and rebinds [[IMG:N]] cleanly", () => {
    const sourceWithImg =
      "Look at this diagram.\n\n![System Architecture](assets/ch_01_img_01.webp)\n\nIt explains the pipeline.";
    const failRes = evaluateChunkFluency({
      burmeseMd: richBurmese.repeat(2),
      sourceMd: sourceWithImg,
      register: "modern",
      glossaryEntries: [],
    });
    expect(failRes.passedGate).toBe(false);
    expect(failRes.hardFails.some((f) => f.rule === "IMG.missing")).toBe(true);

    const rebound = rebindChunkImages("ရှေ့ပိုင်းစာသား\n\n[[IMG:1 | စနစ်ပုံ]]", sourceWithImg);
    expect(rebound).toContain("![စနစ်ပုံ](assets/ch_01_img_01.webp)");
  });

  it("rejects two-sentence truncation of a >= 120 word English chunk with COMPLETENESS.too_short", () => {
    const longSource = Array.from(
      { length: 140 },
      (_, i) => `word${i}`
    ).join(" ");
    const shortBurmese = "အကျဉ်းချုပ်အနေနဲ့ ဒီအခန်းမှာ စနစ်အကြောင်း ရှင်းပြထားပါတယ်။";
    const evalRes = evaluateChunkFluency({
      burmeseMd: shortBurmese,
      sourceMd: longSource,
      register: "modern",
      glossaryEntries: [],
    });
    expect(evalRes.passedGate).toBe(false);
    expect(evalRes.hardFails.some((f) => f.rule === "COMPLETENESS.too_short")).toBe(true);
  });

  it("hard-fails missing concept terms while treating person/place terms as gentle hints", () => {
    const sourceMd = "The Attention Mechanism lets Kahneman test models cleanly.";
    const conceptMiss = evaluateChunkFluency({
      burmeseMd: richBurmese,
      sourceMd,
      register: "modern",
      glossaryEntries: [
        { en: "Attention Mechanism", my: "အာရုံစိုက်ယန္တရား", kind: "concept" },
      ],
    });
    expect(conceptMiss.passedGate).toBe(false);
    expect(conceptMiss.hardFails.some((f) => f.rule === "GLOSSARY.missing")).toBe(true);

    const personHintOnly = evaluateChunkFluency({
      burmeseMd: richBurmese,
      sourceMd: "Kahneman studied human judgment closely.",
      register: "modern",
      glossaryEntries: [
        { en: "Daniel Kahneman", my: "ဒန်နီရယ် ကန်နီမန်", kind: "person" },
      ],
    });
    expect(personHintOnly.hardFails.some((f) => f.rule === "GLOSSARY.missing")).toBe(false);
    expect(personHintOnly.report.activeGlossaryHints).toContain("Daniel Kahneman -> ဒန်နီရယ် ကန်နီမန်");
  });

  it("passes natural modern Burmese prose with [[IMG:1]] marker, fenced code, and concept glossary term", () => {
    const sourceMd =
      "The Attention Mechanism routes signal clearly.\n\n![Pipeline](assets/ch_01_img_01.webp)\n\n" +
      Array.from({ length: 130 }, (_, i) => `concept${i}`).join(" ");
    const fullBurmese =
      "အာရုံစိုက်ယန္တရား က မော်ဒယ်တွေကို အချက်အလက်တွေ ချိတ်ဆက်ဖတ်ရှုနိုင်စေပါတယ်။\n\n" +
      "[[IMG:1 | စနစ်ပုံ]]\n\n" +
      richBurmese.repeat(5);

    const evalRes = evaluateChunkFluency({
      burmeseMd: fullBurmese,
      sourceMd,
      register: "modern",
      glossaryEntries: [
        { en: "Attention Mechanism", my: "အာရုံစိုက်ယန္တရား", kind: "concept" },
      ],
    });

    expect(evalRes.hardFails).toEqual([]);
    expect(evalRes.cleanedText).toContain("![စနစ်ပုံ](assets/ch_01_img_01.webp)");
    expect(evalRes.fluencyScore).toBeGreaterThanOrEqual(90);
    expect(evalRes.passedGate).toBe(true);
  });
});
