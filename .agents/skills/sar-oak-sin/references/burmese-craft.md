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
    - Example: `မြေပုံသည် နယ်မြေအစစ် မဟုတ်ပါ (The Map Is Not the Territory)`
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

## 6. Ten Regression Examples (BAD AI Burmese → GOOD Natural Burmese)

1. **Passive & `ခြင်း` nominaliser (Non-fiction)**
   - BAD: `မှားယွင်းသော စိတ်ပိုင်းဆိုင်ရာ ပုံစံများကို အသုံးပြုခြင်းအားဖြင့် ဆုံးဖြတ်ချက်များ ချမှတ်ခြင်း ခံရသည်။`
   - GOOD: `စိတ်ပိုင်းဆိုင်ရာ ပုံစံ (Mental Model) အမှားတွေကို သုံးမိတဲ့အခါ ကျွန်တော်တို့ရဲ့ ဆုံးဖြတ်ချက်တွေပါ မှားသွားတတ်ပါတယ်။`
2. **Mixed register in narration**
   - BAD: `သူသည် အခန်းထဲသို့ ဝင်လာပြီး စားပွဲပေါ်မှာ စာအုပ်ကို ချလိုက်တယ်။`
   - GOOD (modern): `သူက အခန်းထဲ ဝင်လာပြီး စားပွဲပေါ်မှာ စာအုပ်ကို ချလိုက်တယ်။`
3. **Literal "It is important to understand that..."**
   - BAD: `မြေပုံသည် နယ်မြေမဟုတ်ကြောင်း နားလည်ရန် အရေးကြီးပါသည်။`
   - GOOD: `မြေပုံဆိုတာ တကယ့်နယ်မြေအစစ် မဟုတ်ဘူးဆိုတာကို နားလည်ထားဖို့ အရေးကြီးပါတယ်။`
4. **Detached final particle**
   - BAD: `ဒီနည်းလမ်းက အရမ်း အသုံးဝင် ပါတယ် ။`
   - GOOD: `ဒီနည်းလမ်းက အရမ်း အသုံးဝင်ပါတယ်။`
5. **English token touching Burmese postposition**
   - BAD: `ဒီfeedback loopကို သတိထားပါ။`
   - GOOD: `ဒီ feedback loop ကို သတိထားပါ။`
6. **Stiff translation of "In other words"**
   - BAD: `အခြားစကားလုံးများဖြင့် ဆိုရသော်`
   - GOOD: `တစ်နည်းပြောရရင်`
7. **Stiff translation of "For example"**
   - BAD: `ဥပမာအားဖြင့် ကြည့်ရှုမည်ဆိုပါက`
   - GOOD: `ဥပမာပြောရရင်` or `ဥပမာ-`
8. **Western full stop after Burmese**
   - BAD: `ကျွန်တော်တို့ တွေးပုံပြောင်းဖို့ လိုတယ်။ ဒါမှ အဖြေမှန် ရမှာပါ.`
   - GOOD: `ကျွန်တော်တို့ တွေးပုံပြောင်းဖို့ လိုတယ်။ ဒါမှ အဖြေမှန် ရမှာပါ။`
9. **Literal "There is / There are" copula**
   - BAD: `ဤနေရာတွင် အဓိကအချက် ၃ ချက် ရှိသည်ဖြစ်ပါသည်။`
   - GOOD: `ဒီနေရာမှာ အဓိကအချက် ၃ ချက် ရှိပါတယ်။`
10. **First-mention hybrid term in non-fiction**
    - BAD: `ပထမအခြေခံအချက်များနှင့် အတည်ပြုဘက်လိုက်မှုတို့ကို ရှောင်ရှားပါ။`
    - GOOD: `ပထမအခြေခံမူ တွေးခေါ်နည်း (First Principles) နဲ့ ကိုယ်ထင်ရာကိုပဲ အတည်ပြုချင်တဲ့ စိတ်အစွဲ (Confirmation Bias) ကို သတိထားပါ။`
