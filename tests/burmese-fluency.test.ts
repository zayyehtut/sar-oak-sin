import { describe, expect, it } from "vitest";
import { cleanBurmeseMarkdown, filterGlossaryForText } from "@/lib/burmese/cleaner";
import { evaluateChunkFluency } from "@/lib/burmese/fluency";
import { countMyanmarAndLatin, firstGraphemeCluster } from "@/lib/burmese/reading-time";

describe("Burmese cleaner & reading time", () => {
  it("reattaches split verbal particles and repairs punctuation", () => {
    const res = cleanBurmeseMarkdown(
      "စနစ်ကို စစ်ဆေး ပါတယ်.\nအချက်အလက်တွေ များတယ် ။",
      { register: "modern" }
    );
    expect(res.cleanedText).toContain("စနစ်ကို စစ်ဆေးပါတယ်။");
    expect(res.cleanedText).toContain("အချက်အလက်တွေ များတယ်။");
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

  it("filters active glossary entries against English source text cleanly", () => {
    const entries = [
      { en: "neural network", my: "နျူရယ်ကွန်ရက်" },
      { en: "gradient descent", my: "ဂရေဒီယန့် ဆင်းသက်နည်း" },
    ];
    const active = filterGlossaryForText(
      entries,
      "This chapter introduces the Neural Network training loop."
    );
    expect(active).toHaveLength(1);
    expect(active[0]?.en).toBe("neural network");
  });
});

describe("Burmese fluency gate closes all 4 bypasses", () => {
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

  it("rejects dropped required diagram links with IMG.missing", () => {
    const sourceWithImg =
      "Look at this diagram.\n\n![System Architecture](assets/ch_01_img_01.webp)\n\nIt explains the pipeline.";
    const evalRes = evaluateChunkFluency({
      burmeseMd: richBurmese.repeat(2),
      sourceMd: sourceWithImg,
      register: "modern",
      glossaryEntries: [],
    });
    expect(evalRes.passedGate).toBe(false);
    expect(evalRes.hardFails.some((f) => f.rule === "IMG.missing")).toBe(true);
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

  it("rejects missing locked glossary term with GLOSSARY.missing", () => {
    const sourceMd = "The Attention Mechanism lets models weigh context across tokens.";
    const evalRes = evaluateChunkFluency({
      burmeseMd: richBurmese,
      sourceMd,
      register: "modern",
      glossaryEntries: [
        { en: "Attention Mechanism", my: "အာရုံစိုက်ယန္တရား" },
      ],
    });
    expect(evalRes.passedGate).toBe(false);
    expect(evalRes.hardFails.some((f) => f.rule === "GLOSSARY.missing")).toBe(true);
  });

  it("passes natural modern Burmese prose preserving diagram link, fenced code, and glossary term", () => {
    const sourceMd =
      "The Attention Mechanism routes signal clearly.\n\n![Pipeline](assets/ch_01_img_01.webp)\n\n" +
      Array.from({ length: 130 }, (_, i) => `concept${i}`).join(" ");
    const fullBurmese =
      "အာရုံစိုက်ယန္တရား က မော်ဒယ်တွေကို အချက်အလက်တွေ ချိတ်ဆက်ဖတ်ရှုနိုင်စေပါတယ်။\n\n" +
      "![စနစ်ပုံ](assets/ch_01_img_01.webp)\n\n" +
      richBurmese.repeat(5);

    const evalRes = evaluateChunkFluency({
      burmeseMd: fullBurmese,
      sourceMd,
      register: "modern",
      glossaryEntries: [
        { en: "Attention Mechanism", my: "အာရုံစိုက်ယန္တရား" },
      ],
    });

    expect(evalRes.hardFails).toEqual([]);
    expect(evalRes.fluencyScore).toBeGreaterThanOrEqual(90);
    expect(evalRes.passedGate).toBe(true);
  });
});
