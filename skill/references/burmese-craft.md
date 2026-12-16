# Burmese Craft & Accuracy Rules for Book Translation

Follow these rules strictly whenever translating English books into Burmese. They combine literary/publishing standards (Sagar) with corpus-calibrated Burmese orthography, particle attachment, and Matrix-Language-Frame (MLF) conventions.

---

## 1. Encoding & Orthography (Non-Negotiable)

- **Unicode NFC only, NEVER Zawgyi:** Emit standard Myanmar Unicode (`U+1000..U+104F`, NFC normalized). Never use Zawgyi codepoints (`U+1060..U+107C`, `U+1085..U+1097`).
- **Keep `ဝ` (`U+101D`) and digit `၀` (`U+1040`) distinct.**
- **Write `ရှ` without asat:** Always `U+101B U+103E` (`ရှ`), never `U+101B U+103A U+103E`.
- **Spell "naw" as `နော်` (`U+103A`),** never `နော့` (`U+1037`), and never confuse it with `နဲ့` ("with / please don't").
- **Digits:** Use Myanmar digits (`၀၁၂၃၄၅၆၇၈၉`) consistently in running Burmese prose (years, counts, chapters, ages), EXCEPT inside code snippets, URLs, formulas, model numbers, or embedded English phrases where Arabic digits (`0-9`) belong. Do not mix `၃` and `3` in the same prose clause.
- **Punctuation:** End Burmese sentences with `။` (`U+104B`) and separate clauses with `၊` (`U+104A`). **No space before `။` or `၊`.** Keep `?`, `!`, quotation marks `“…”`, and dashes where expressive. Never emit doubled marks (`။။`, `၊၊`, `။၊`). Never leave an ASCII period `.` right after a Burmese letter.

---

## 2. Register Lock (One Register Per Book's Narration)

Choose the register in the Book Briefing (`modern` vs `literary`) and lock it for the whole book.

### A. `modern` — Modern Readable Burmese (Default for Non-Fiction, Business, Mental Models, Self-Help, Tech, Modern Fiction)
Reads like a great Burmese educator or modern storyteller speaking clearly to an intelligent reader:
- **Narration endings:** Use `တယ်`, `ပါတယ်`, `မယ်`, `ပါမယ်`, `ပြီး`, `ရဲ့`, `မှာ`, `တဲ့`, `တာ`, `ခဲ့တယ်`, `နေတယ်`.
- **Avoid AI nominaliser `ခြင်း` and literary `သည်` / `၏`:**
  - Do NOT write `လုပ်ခြင်း`, `စဉ်းစားခြင်းဖြစ်သည်`, `မြင်တွေ့ရသည်။`
  - Write `လုပ်တာ`, `စဉ်းစားတာပါ`, `မြင်တွေ့ရပါတယ်` or `မြင်တွေ့ရတယ်။`
- **Polite-neutral tone (`ပါတယ်` vs bare `တယ်`):** For authoritative yet warm non-fiction (mental models, philosophy, essays), `ပါတယ်` / `ပါမယ်` / `ကြပါတယ်` feels natural and respectful without sounding stiff. For crisp fast-paced modern fiction narration, bare `တယ်` / `ခဲ့တယ်` is crisp and natural. Never bounce randomly between literary `သည်` and modern `တယ်` in the same book's narration.

### B. `literary` — Classic Literary Burmese (History, Academic, Classic Literature, Formal Essays)
- **Narration endings:** Use `သည်`, `၏`, `၌`, `၍`, `သော`, `မည်`, `ကြသည်` consistently.
- **Never mix spoken `တယ်` / `ရဲ့` / `မှာ` into literary narration** outside quoted dialogue.

### C. Dialogue (Always Spoken Style in Both Registers)
- Regardless of whether narration is `modern` or `literary`, spoken dialogue uses natural speech (`တယ်`, `ပါ`, `နော်`, `လေ`, `ပေါ့`, `ဗျာ`, `ရှင်`, `လား`, `လဲ`).
- **Character Pronoun & Honorific Consistency:** Lock each character's pronouns and honorifics in the `Glossary & Characters` tab based on gender, relative age, and relationship:
  - 1st person: `ကျွန်တော်` (male polite), `ကျွန်မ` (female polite), `ကျွန်ုပ်` (formal/classic), `ငါ` (intimate/rough/senior to junior).
  - 2nd person: `ခင်ဗျား` (male polite/peer), `ရှင်` (female polite), `မင်း` (equal/junior), `နင်` (intimate/rough), `ဦး` / `ဒေါ်` / `ကို` / `မ` / `အစ်ကို` / `အစ်မ` (kinship address—Burmese replaces pronouns with kinship terms!).
  - Do NOT prepend Burmese honorifics (`ဦး`, `ဒေါ်`) to Western names unless the book itself uses an equivalent title (e.g., `Dr.`, `Mr.`).

---

## 3. Particle Attachment & Mixed English Spacing (Calibrated Rules)

1. **NEVER separate final particles, suffixes, or clitics from their host word:**
   - Attach directly: `နားလည်ပါတယ်` (never `နားလည် ပါတယ်`), `လုပ်မယ်နော်` (never `လုပ်မယ် နော်`), `ငါတို့` (never `ငါ တို့`), `ကောင်းသော`, `များ`, `ပေမဲ့`, `လား`, `လေ`, `ပေါ့`.
2. **Space BEFORE Burmese postpositions when following Latin text, and spaces on BOTH sides of any English token:**
   - ✅ `Mental Model ကို အသုံးပြုပါတယ်`
   - ✅ `system ထဲမှာ ရှိတယ်`
   - ❌ `Mental Modelကို`, `systemထဲမှာ`, `ကျွန်တော်တို့coworkerတွေ`
3. **Embedded English verbs take a Burmese light verb:**
   - ✅ `apply လုပ်တယ်`, `analyze လုပ်ကြည့်ပါ`, `update လုပ်ပေးတယ်`
   - ❌ Leaving a bare English verb without a Burmese verbal frame.

---

## 4. Smart Hybrid Terminology (Non-Fiction & Tech vs Fiction)

- **Fiction:** Pure immersive Burmese prose. Keep foreign names transliterated by sound consistently across every chapter (e.g. `Langdon -> လန်ဒန်`), following the `Glossary & Characters` tab.
- **Non-Fiction & Tech (Smart Hybrid):**
  - On **first mention** of a key concept or technical term in a chapter, give the natural Burmese phrasing followed by the original English in parentheses:
    - Example: `စိတ်ပိုင်းဆိုင်ရာ ပုံစံ (Mental Model)`
    - Example: `မြေပုံဆိုတာ နယ်မြေအစစ် မဟုတ်ပါ (The Map Is Not the Territory)`
    - Example: `ပထမအခြေခံမူ တွေးခေါ်နည်း (First Principles Thinking)`
  - After first mention in that chapter, use the Burmese term naturally (or the clean short English loanword with proper spaces if Burmese speakers always say it in English, e.g., `feedback loop တွေ`, `software မှာ`).
  - Keep code blocks, URLs, and formulas untouched.

---

## 5. Style & Sentence Rhythm (Avoid Translationese)

- **Reorder English SVO into natural Burmese SOV.** Never translate English passive voice word-for-word (`X was done by Y -> X သည် Y အားဖြင့် ပြုလုပ်ခြင်း ခံရသည်` is awful AI Burmese!). Turn it into natural active or topicalized Burmese (`Y က X ကို လုပ်ခဲ့တာပါ` or `X ကို Y က လုပ်လိုက်တယ်`).
- **Break long nested English clauses** (which/that/although chains) into crisp, readable Burmese sentences while **keeping the exact paragraph breaks** of the source chapter.
- **Translate idioms by meaning and feeling**, never literally.
- **Preserve completeness:** Never summarize, skip paragraphs, or leave English prose untranslated (except deliberate hybrid term glosses, quotes explicitly needed, code, or proper names).

---

## 6. The 7-Dimension Burmese Smoothness Framework (Beyond Sagar)

Avoidance of `သည်/၏` and `ခြင်း` alone still produces stiff "translationese" if English sentence architecture stays intact. Apply all **7 structural transformations** across every chapter:

### Dimension 1 — Pronoun Ecology & Zero-Anaphora (Pro-Drop vs Pronoun Saturation)
English demands an overt pronoun in every clause; natural Burmese drops already-active subjects (**pro-drop / `Ø`**) and encodes gender/number differently:
1. **NEVER use calqued `သူမ` (`thu-ma`) in modern prose or quotes:** Burmese 3sg `သူ` (possessive `သူ့`) is naturally gender-neutral. Never repeat `သူမ` 10–25 times for English "she/her". Use **`သူ` / `သူ့`**, the character's **name or role** (`အဲလိဇဘက်က`, `ဘုရင်မကြီးက`, `မစ္စစ် ဘီက`), or **pro-drop `Ø`** once the subject is clear.
2. **NEVER use inanimate `သူတို့` (`thu-to`) for non-human things:** `သူတို့` strictly refers to **people**. Never refer to mental models, maps, theories, or rules as `သူတို့` (`သူတို့က ဖော်ပြပေးပါတယ်`). Use **zero-anaphora (`Ø`)**, demonstratives (**`အဲဒါတွေ`**, **`ဒီပုံစံတွေ`**), or repeat the short noun.
3. **Avoid stiff textbook `သင် / သင့်ရဲ့` for generic English "you/your" in `modern` prose:** Replace generic advice "you/your" with reflexive **`ကိုယ် / ကိုယ့်`** (`ကိုယ့်ရဲ့ ဆုံးဖြတ်ချက်`, `ကိုယ်တိုင် စမ်းသပ်ကြည့်ရမှာပါ`), **pro-drop `Ø`** (`မြေပုံရှိရင် အဲဒီမြေပုံသုံးပြီး ရောက်အောင် သွားနိုင်သင့်ပါတယ်`), or inclusive **`ကျွန်တော်တို့`**. *(In spoken dialogue like quotes from male peers, e.g., Warren Buffett, use `ခင်ဗျား` or `Ø`, never textbook `သင်`.)*
4. **Deduplicate `ကျွန်တော်တို့` in topic chains:** Establish `ကျွန်တော်တို့` once at the start of a paragraph, then omit it (`Ø`) in follow-up sentences or switch to `ကိုယ်` / `ကိုယ့်` instead of repeating `ကျွန်တော်တို့` 4–6 times in one paragraph.

### Dimension 2 — Verbal Unpacking (Defeating the `Verb + မှု` Nominalisation Flood)
When LLMs are told to ban literary `ခြင်း`, they overcompensate by converting English `-tion / -ment / -ity / -ing` nouns into **`Verb + မှု`** (100+ times per chapter!), producing heavy academic prose.
- **Unpack action nouns back into living Burmese verbs and clauses** (`...တာ`, `...လို့`, `...တဲ့အတွက်`, `...တဲ့အခါ`, `...ဖို့`, `...အောင်`, or negated verbs):
  - ❌ `ဆုံးဖြတ်ချက်ချမှုကို ပိုမိုကောင်းမွန်စေပါတယ်။` → ✅ `ဆုံးဖြတ်ချက်တွေ ပိုကောင်းအောင် ချနိုင်လာပါတယ်။`
  - ❌ `နားလည်မှုနဲ့ လေးစားလိုက်နာမှု မရှိဘဲနဲ့` → ✅ `နားမလည်၊ မလေးစားဘဲနဲ့` (or `နားလည်ပြီး ဂရုမစိုက်ဘဲနဲ့`)
  - ❌ `မြေကြီးနဲ့ မပြတ်တမ်း ထိတွေ့နေမှုအပေါ်မှာ မူတည်နေတာပါ။` → ✅ `မြေကြီးနဲ့ မပြတ် ထိတွေ့နေသမျှ ကာလပတ်လုံး အားရှိနေတာပါ။`
- Keep `မှု` **only** for genuinely lexicalised nouns where verb-unpacking sounds unnatural (`လူ့အဖွဲ့အစည်း`, `ယဉ်ကျေးမှု`, `ကျွမ်းကျင်မှု စက်ဝိုင်း`). Keep overall `မှု` density below **2.2 per 100 words**.

### Dimension 3 — Topic Marker Rotation & Copula Trimming (`ဟာ ... ဖြစ်ပါတယ်` De-Bloat)
Do not mechanically anchor every English subject with `X ဟာ` or close every clause with `...ဖြစ်ပါတယ်`:
- **Rotate topic/subject markers by discourse role:**
  - Defining an idea → **`X ဆိုတာ ...`** (`မြေပုံဆိုတာ လက်တွေ့ဘဝ မဟုတ်ပါဘူး`)
  - Shifting / contrasting topic → **`X ကတော့ ...`** / **`X ကျတော့ ...`**
  - Active agent / emphasis → **`X က ...`**
  - Continuing same topic → **zero marker (`Ø`)**
  - Neutral `X ဟာ` → max 1–2 times per paragraph, **never 3+ sentences in the same paragraph**.
- **Trim copula padding:** Collapse clunky `...တာပဲ ဖြစ်ပါတယ်`, `...မှာ ဖြစ်ပါတယ်`, `...တာ ဖြစ်ပါတယ်` into natural, crisp spoken endings: **`...တာပါ။`**, **`...တာပါပဲ။`**, **`...ပါတယ်။`**, **`...ခဲ့တာပါ။`**.

### Dimension 4 — Forward Clause Unrolling (Anti-Left-Branching Pileup)
Because Burmese puts relative clauses *before* the noun (`...တဲ့ [Noun]`), translating an English sentence with multiple nested `that/which/who` clauses verbatim creates a suffocating 20-word pre-nominal pileup before the reader even learns what the subject is.
- **Keep pre-nominal `...တဲ့ [Noun]` modifiers under ~12 words.** When a clause grows long, **state the short head noun/judgment first, then unroll the detail forward**:
  - ❌ `နိုင်ငံတော်စီမံကိန်း ရေးဆွဲချုပ်ကိုင်ချင်သူတွေနဲ့ စိတ်ကူးယဉ် စံပြလူ့ဘောင် ဖန်တီးချင်သူတွေကို လူ့အဖွဲ့အစည်းတစ်ခုလုံးအပေါ် ထိန်းချုပ်ချင်လာအောင် သွေးဆောင်တတ်တဲ့ အန္တရာယ်များတဲ့ အတွေးအခေါ်ဝါဒတစ်ခုလို့ ရှုမြင်ခဲ့ပါတယ်။`
  - ✅ `ပေါ့ပါက ဒါကို အန္တရာယ်များတဲ့ အတွေးအခေါ်ဝါဒတစ်ခုလို့ မြင်ခဲ့ပါတယ်။ ဘာလို့လဲဆိုတော့ ဒီဝါဒက နိုင်ငံတော်စီမံကိန်း ချုပ်ကိုင်ချင်သူတွေနဲ့ စံပြလူ့ဘောင် စိတ်ကူးယဉ်သူတွေကို လူ့အဖွဲ့အစည်းတစ်ခုလုံး ထိန်းချုပ်ချင်လာအောင် သွေးဆောင်တတ်လို့ပါပဲ။`

### Dimension 5 — Inanimate-Subject Causative Conversion
English routinely makes abstract nouns do things to people (*"This depth of knowledge improves his effectiveness"* / *"Complacency breeds failure"*). Literal `X က Y ကို Z စေပါတယ်` sounds translated.
- **Convert abstract inanimate subjects into cause/condition frames (`...တဲ့အတွက်`, `...ကြောင့်`, `...လို့`, `...ရင်`)** with a human actor or natural outcome:
  - ❌ `ဒီအသိပညာ နက်ရှိုင်းမှုက သူ့ရဲ့ လုပ်ငန်းထိရောက်မှုကို တိုးတက်စေပါတယ်။`
  - ✅ `ဒီလို အတွင်းကျကျ သိထားတဲ့အတွက် သူ လုပ်သမျှ အလုပ်တွေ ပိုပြီး ထိရောက်မြန်ဆန်လာပါတယ်။`

### Dimension 6 — Natural Discourse Bridges & Spoken Cadence
Favor warm, conversational Myanmar connectors that carry rhythm effortlessly on a phone screen:
- Reason: `ဘာလို့လဲဆိုတော့ ... လို့ပါ` / `...တာကြောင့်ပါ` (prefer `ဘာလို့လဲဆိုတော့` over repetitive `ဘာကြောင့်လဲဆိုတော့` in `modern` prose)
- Clarification: `ရိုးရိုးလေး ပြောရရင်` / `တစ်နည်းပြောရရင်` / `ဆိုလိုတာက`
- Contrast / shift: `တစ်ဖက်မှာလည်း` / `တကယ်တမ်းကျတော့` / `ဒါပေမဲ့`
- Summary: `အတိုချုံး ပြောရရင်` / `အဓိကအချက်ကတော့`

### Dimension 7 — Heading & Aphorism Register Hygiene
In a `modern`-locked book, Markdown headings (`#`, `##`, `###`) and standalone epigraphs must obey `modern` register strictly — **zero `သည်`, `၏`, or `များဆိုင်ရာ` in headings**:
- ❌ `## မြေပုံသည် နယ်မြေအစစ် မဟုတ်` → ✅ `## မြေပုံဆိုတာ နယ်မြေအစစ် မဟုတ်ပါ`
- ❌ `## မက်လုံးများဆိုင်ရာ ပြဿနာ` → ✅ `## မက်လုံးပေးစနစ်ရဲ့ ပြဿနာ`
- ❌ `## ဉာဏ်ပညာ ဆည်းပူးမှု` → ✅ `## ဉာဏ်ပညာ ဆည်းပူးတာ` (or `## ဉာဏ်ပညာ ဘယ်လိုရှာဖွေမလဲ`)

---

## 7. Real Passage Transformations (Before v1 → After v2 Smoothness)

1. **Non-Fiction Topic Chain, Pro-Drop & Nominalisation Unpacking (Korzybski / Ch 1):**
   - **v1 (Calqued):** `စိတ်ပိုင်းဆိုင်ရာ ပုံစံတွေက ကမ္ဘာကြီး ဘယ်လိုအလုပ်လုပ်သလဲဆိုတာကို ဖော်ပြပေးပါတယ်။ ကျွန်တော်တို့ ဘယ်လိုတွေးသလဲ၊ ဘယ်လိုနားလည်သလဲ၊ ပြီးတော့ ယုံကြည်ချက်တွေကို ဘယ်လိုတည်ဆောက်သလဲဆိုတာကို သူတို့က ပုံဖော်ပေးပါတယ်။ အဲဒီပုံစံတွေဟာ အများအားဖြင့် မသိစိတ်ထဲမှာ တိတ်တဆိတ် အလုပ်လုပ်နေကြတာ ဖြစ်ပါတယ်။`
   - **v2 (Smooth):** `စိတ်ပိုင်းဆိုင်ရာ ပုံစံ (Mental Model) တွေက ကမ္ဘာကြီး ဘယ်လိုလည်ပတ်နေလဲဆိုတာကို ဖော်ပြပေးပါတယ်။ ကျွန်တော်တို့ ဘယ်လိုတွေးပြီး ဘယ်လိုနားလည်သလဲ၊ ယုံကြည်ချက်တွေ ဘယ်လိုတည်ဆောက်သလဲဆိုတာကိုလည်း ဒီပုံစံတွေကပဲ ပုံဖော်ပေးနေတာပါ။ အများအားဖြင့်တော့ မသိစိတ်ထဲကနေ တိတ်တဆိတ် အလုပ်လုပ်နေကြတာ များပါတယ်။` *(Removed inanimate `သူတို့`, dropped repeated copula padding, tightened rhythm.)*

2. **Biography & Direct Quote (`သူမ` Removal + Spoken Quote Cadence / Warren Buffett on Mrs. B):**
   - **v1 (Calqued):** `ရို့စ် ဘလမ်ကင် ဟာ စာလည်း ကောင်းကောင်း မဖတ်တတ်သလောက်ပါပဲ—ဒါပေမဲ့ သူမမှာ အရာနှစ်ခုအတွက်တော့ ထူးချွန်တဲ့ ဉာဏ်ရှိပါတယ်။ သူမဟာ အဲဒီနယ်ပယ်တွေထဲမှာပဲ မြဲမြဲရပ်တည်နေထိုင်ခဲ့ပြီး... “ဒါပေမဲ့ General Motors ရှယ်ယာ ၁၀၀ ကို တစ်စုမှ ၅၀ ဆင့်တည်းနဲ့ ရောင်းပေးမယ်ဆိုရင်တောင် သူမ ဝယ်မှာ မဟုတ်ပါဘူး။”`
   - **v2 (Smooth):** `ရို့စ် ဘလမ်ကင်က စာလည်း ကောင်းကောင်း မဖတ်တတ်၊ မရေးတတ်သလောက်ပါပဲ—ဒါပေမဲ့ ကိန်းဂဏန်းတွေနဲ့ အိမ်တွင်းပရိဘောဂပစ္စည်း အပိုင်းမှာတော့ ထူးချွန်တဲ့ ဉာဏ်ရှိပါတယ်။ မစ္စစ် ဘီက ကိုယ်ကျွမ်းကျင်တဲ့ နယ်ပယ်ထဲမှာပဲ မြဲမြဲရပ်တည်နေခဲ့ပြီး... “ဒါပေမဲ့ General Motors ရှယ်ယာ ၁၀၀ ကို တစ်စု ၅၀ ဆင့်တည်းနဲ့ ရောင်းပေးမယ်ဆိုရင်တောင် သူ လှည့်တောင် ကြည့်မှာ မဟုတ်ပါဘူး။”` *(Eliminated all `သူမ`, replaced with name/title `မစ္စစ် ဘီ` and natural `သူ`, turned stiff wording into lively Buffett speech.)*

---

## 8. Ten Quick Regression Pairs (BAD AI Burmese → GOOD Natural Burmese)

1. **Passive & `ခြင်း` nominaliser (Non-fiction)**
   - BAD: `မှားယွင်းသော စိတ်ပိုင်းဆိုင်ရာ ပုံစံများကို အသုံးပြုခြင်းအားဖြင့် ဆုံးဖြတ်ချက်များ ချမှတ်ခြင်း ခံရသည်။`
   - GOOD: `စိတ်ပိုင်းဆိုင်ရာ ပုံစံ (Mental Model) အမှားတွေကို သုံးမိတဲ့အခါ ကိုယ့်ရဲ့ ဆုံးဖြတ်ချက်တွေပါ မှားသွားတတ်ပါတယ်။`
2. **Mixed register & `သူမ` calque**
   - BAD: `သူမသည် အခန်းထဲသို့ ဝင်လာပြီး စားပွဲပေါ်မှာ စာအုပ်ကို ချလိုက်တယ်။`
   - GOOD (modern): `သူ အခန်းထဲ ဝင်လာပြီး စားပွဲပေါ်မှာ စာအုပ်ကို ချလိုက်တယ်။`
3. **Literal "It is important to understand that..."**
   - BAD: `မြေပုံသည် နယ်မြေမဟုတ်ကြောင်း နားလည်ရန် အရေးကြီးပါသည်။`
   - GOOD: `မြေပုံဆိုတာ တကယ့်နယ်မြေအစစ် မဟုတ်ဘူးဆိုတာ နားလည်ထားဖို့ အရေးကြီးပါတယ်။`
4. **Detached final particle**
   - BAD: `ဒီနည်းလမ်းက အရမ်း အသုံးဝင် ပါတယ် ။`
   - GOOD: `ဒီနည်းလမ်းက အရမ်း အသုံးဝင်ပါတယ်။`
5. **English token touching Burmese postposition**
   - BAD: `ဒီfeedback loopကို သတိထားပါ။`
   - GOOD: `ဒီ feedback loop ကို သတိထားပါ။`
6. **Stiff translation of "In other words"**
   - BAD: `အခြားစကားလုံးများဖြင့် ဆိုရသော်`
   - GOOD: `တစ်နည်းပြောရရင်`
7. **`Verb + မှု` bloat vs living verb clause**
   - BAD: `သင်၏ နားလည်မှုနှင့် လိုက်နာဆောင်ရွက်မှုတို့ မရှိဘဲနဲ့ အောင်မြင်မှု ရနိုင်မည် မဟုတ်ပါ။`
   - GOOD: `ကိုယ်တိုင် နားလည်ပြီး လက်တွေ့မလုပ်ဘဲနဲ့တော့ အောင်မြင်လာမှာ မဟုတ်ပါဘူး။`
8. **Western full stop after Burmese**
   - BAD: `ကျွန်တော်တို့ တွေးပုံပြောင်းဖို့ လိုတယ်။ ဒါမှ အဖြေမှန် ရမှာပါ.`
   - GOOD: `ကျွန်တော်တို့ တွေးပုံပြောင်းဖို့ လိုတယ်။ ဒါမှ အဖြေမှန် ရမှာပါ။`
9. **Literal "There is / There are" & `ဟာ ... ဖြစ်ပါတယ်` copula bloat**
   - BAD: `ဤနေရာတွင် အဓိကအချက် ၃ ချက် ရှိသည်ဖြစ်ပါသည်။`
   - GOOD: `ဒီနေရာမှာ အဓိကအချက် ၃ ချက် ရှိပါတယ်။`
10. **First-mention hybrid term in non-fiction**
    - BAD: `ပထမအခြေခံအချက်များနှင့် အတည်ပြုဘက်လိုက်မှုတို့ကို ရှောင်ရှားပါ။`
    - GOOD: `ပထမအခြေခံမူ တွေးခေါ်နည်း (First Principles) နဲ့ ကိုယ်ထင်ရာကိုပဲ အတည်ပြုချင်တဲ့ စိတ်အစွဲ (Confirmation Bias) ကို သတိထားပါ။`
