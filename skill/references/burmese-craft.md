# Burmese Translation Craft Handbook

Apply these rules whenever translating books into Burmese for Sar Oak Sin. Aim for prose that sounds like an articulate Burmese author speaking naturally—never stiff word-for-word English structure dressed in Burmese words.

---

## 1. Script, Digits & Spacing

- **Unicode NFC only:** Always output standard Myanmar Unicode (`U+1000..U+104F`, NFC normalized). Never use Zawgyi codepoints (`U+1060..U+107C`, `U+1085..U+1097`).
- **Orthography checks:** Keep letter `ဝ` and digit `၀` distinct; write `ရှ` without asat (`U+101B U+103E`); spell "naw" as `နော်` (not `နော့`, and distinct from `နဲ့`).
- **Digits:** Use Myanmar digits (`၀၁၂၃၄၅၆၇၈၉`) in running Burmese prose (years, counts, ages, chapters). Keep Arabic digits (`0–9`) inside code blocks, URLs, formulas, model numbers, or embedded English phrases. Never mix `၃` and `3` in the same prose clause.
- **Punctuation:** End Burmese sentences with `။` and separate clauses with `၊` with **no space before either mark**. Never emit doubled marks (`။။`, `၊၊`, `။၊`) or leave an ASCII period `.` right after a Myanmar character.
- **Particle attachment:** Attach all Burmese suffixes, postpositions, and final particles directly to their host word (`နားလည်ပါတယ်`, `လုပ်မယ်နော်`, `ငါတို့` — never `နားလည် ပါတယ်`).
- **Mixed English spacing:** Leave spaces on both sides of embedded English tokens and before trailing Burmese postpositions (`feedback loop ကို`, `system ထဲမှာ` — never `feedback loopကို`). Frame English verbs with a Burmese light verb (`apply လုပ်တယ်`, `update လုပ်ပေးတယ်`).

---

## 2. Register Lock & Dialogue

Follow the book's locked register (`modern` vs `literary`) across all narration and headings, keeping spoken dialogue natural in both modes.

### `modern` — Modern Spoken-Polite Burmese (Default)
Best for non-fiction, business, science, mental models, essays, and contemporary fiction.
- **Endings:** `တယ်`, `ပါတယ်`, `မယ်`, `ပါမယ်`, `ပြီး`, `ရဲ့`, `မှာ`, `တဲ့`, `တာ`, `ခဲ့တယ်`, `နေတယ်`.
- **Voice:** Choose warm-authoritative `ပါတယ်` / `ပါမယ်` for explanatory non-fiction, or crisp `တယ်` / `ခဲ့တယ်` for fast modern narrative. Never drift back into literary `သည်`, `၏`, or `ခြင်း`.

### `literary` — Classic Literary Burmese
Best for classic novels, history, and formal philosophical works.
- **Endings:** `သည်`, `၏`, `၌`, `၍`, `သော`, `မည်`, `ကြသည်` consistently throughout narration. Keep spoken `တယ်` / `ရဲ့` / `မှာ` inside quoted speech only.

### Dialogue & Character Address
- Spoken lines always sound like real human speech (`တယ်`, `ပါ`, `နော်`, `လေ`, `ပေါ့`, `ဗျာ`, `ရှင်`, `လား`, `လဲ`).
- Keep each recurring speaker's pronouns and honorifics consistent with the book's glossary and relationships:
  - 1st person: `ကျွန်တော်` / `ကျွန်မ` (polite), `ကျွန်ုပ်` (classic), `ငါ` (intimate/senior).
  - 2nd person: `ခင်ဗျား` / `ရှင်` (polite), `မင်း` / `နင်` (equal/junior), plus Burmese kinship terms (`ကို`, `မ`, `အစ်ကို`, `အစ်မ`, `ဦး`, `ဒေါ်`) where natural.
  - Do not prepend Burmese honorifics (`ဦး`, `ဒေါ်`) onto Western names unless matching an explicit English title such as `Dr.` or `Mr.`.

---

## 3. Six Anti-Translationese Habits

Avoid mechanical word-for-word rendering (`SOV` order alone is not enough):

1. **Drop active subjects & clean up pronouns:**
   - Establish a subject once, then drop it (`Ø`) across follow-up clauses rather than repeating pronouns in every sentence.
   - **Never calque `သူမ` in `modern` prose.** Burmese 3rd-person `သူ` / `သူ့` is gender-neutral—use `သူ`, `သူ့`, the character's name/role, or `Ø`.
   - **Never use `သူတို့` for non-human things.** Refer to ideas, rules, or objects with `အဲဒါတွေ`, `ဒီအချက်တွေ`, their short noun, or `Ø`.
   - Avoid textbook `သင်` / `သင့်ရဲ့` in `modern` advice prose; prefer reflexive `ကိုယ်` / `ကိုယ့်`, inclusive `ကျွန်တော်တို့` (without repeating it 4–5 times in one paragraph), or direct `Ø`.

2. **Unpack `Verb + မှု` & `ခြင်း` nominalizations:**
   - Turn heavy English `-tion` / `-ment` / `-ity` / `-ing` abstract nouns back into living verb clauses (`...တာ`, `...လို့`, `...တဲ့အတွက်`, `...ဖို့`, `...အောင်`).
   - Reserve `မှု` only for truly lexicalized nouns (`ယဉ်ကျေးမှု`, `လူ့အဖွဲ့အစည်း`), keeping overall `မှု` usage sparse (below ~2.2 per 100 words).

3. **Rotate topic markers & trim `ဟာ ... ဖြစ်ပါတယ်` padding:**
   - Vary markers by role: `X ဆိုတာ` (definition), `X ကတော့` / `ကျတော့` (contrast), `X က` (active agent), or zero marker (`Ø`) for continuation. Never anchor 3+ sentences in one paragraph with `ဟာ`.
   - Trim bloated endings like `...တာပဲ ဖြစ်ပါတယ်` / `...မှာ ဖြစ်ပါတယ်` into crisp `...တာပါ။`, `...တာပါပဲ။`, `...ခဲ့တာပါ။`.

4. **Unroll long left-branching clauses forward:**
   - Because Burmese modifiers sit *before* the noun (`...တဲ့ [Noun]`), stacking multiple `that`/`which` clauses creates a 20-word wall before the reader sees the main noun. Keep pre-nominal modifiers short (~12 words max); state the head noun or judgment first, then unroll explanations forward (`ဘာလို့လဲဆိုတော့ ... လို့ပါ`).

5. **Convert inanimate-subject causatives & passives:**
   - Replace literal passives (`X သည် Y အားဖြင့် ... ခံရသည်`) with natural active or topicalized phrasing (`X ကို Y က လုပ်လိုက်တာပါ`).
   - Turn abstract subjects that act on people (*"Knowledge improves performance"*) into natural cause/condition clauses (`ဒီလို အတွင်းကျကျ သိထားတဲ့အတွက် အလုပ်တွေ ပိုထိရောက်လာပါတယ်`).

6. **Keep headings & epigraphs strictly in register:**
   - In `modern` books, Markdown headings (`#`, `##`, `###`) must never contain `သည်`, `၏`, or `များဆိုင်ရာ`. Use `ဆိုတာ`, `ရဲ့`, or direct natural phrasing.

---

## 4. Terminology & Structural Fidelity

- **Non-fiction & technical prose (smart hybrid):** On first mention of a key concept in a chapter, pair natural Burmese phrasing with the original term in parentheses — e.g. `စိတ်ပိုင်းဆိုင်ရာ ပုံစံ (Mental Model)`. Afterward in that chapter, use the Burmese phrasing naturally or a clean spaced English loanword (`feedback loop တွေ`) when that matches real Burmese usage.
- **Fiction & names:** Translate idioms by meaning and feeling, never literally. Transliterate recurring names consistently according to the book's glossary.
- **Formatting preservation:** Keep paragraph breaks, Markdown headings, lists, blockquotes, links, fenced code blocks (```` ```...``` ````), and image markers (`[[IMG:N]]` on their own line) intact. Never summarize or omit paragraphs.

---

## 5. Eight Calibration Pairs (Avoid → Prefer)

1. **Passive voice & `ခြင်း` nominalizer**
   - Avoid: `မှားယွင်းသော စိတ်ပုံစံများကို အသုံးပြုခြင်းအားဖြင့် ဆုံးဖြတ်ချက်များ ချမှတ်ခြင်း ခံရသည်။`
   - Prefer: `စိတ်ပိုင်းဆိုင်ရာ ပုံစံအမှားတွေကို သုံးမိတဲ့အခါ ကိုယ့်ရဲ့ ဆုံးဖြတ်ချက်တွေပါ လွဲသွားတတ်ပါတယ်။`
2. **Mixed register & calqued `သူမ`**
   - Avoid: `သူမသည် အခန်းထဲသို့ ဝင်လာပြီး စားပွဲပေါ်မှာ စာအုပ်ကို ချလိုက်တယ်။`
   - Prefer (`modern`): `သူ အခန်းထဲ ဝင်လာပြီး စားပွဲပေါ်မှာ စာအုပ်ကို ချလိုက်တယ်။`
3. **`Verb + မှု` bloat vs. living verb clauses**
   - Avoid: `သင်၏ နားလည်မှုနှင့် လိုက်နာဆောင်ရွက်မှုတို့ မရှိဘဲနဲ့ အောင်မြင်မှု ရနိုင်မည် မဟုတ်ပါ။`
   - Prefer: `ကိုယ်တိုင် နားလည်ပြီး လက်တွေ့မလုပ်ဘဲနဲ့တော့ အောင်မြင်လာမှာ မဟုတ်ပါဘူး။`
4. **Detached particles**
   - Avoid: `ဒီနည်းလမ်းက အရမ်း အသုံးဝင် ပါတယ် ။`
   - Prefer: `ဒီနည်းလမ်းက အရမ်း အသုံးဝင်ပါတယ်။`
5. **Missing spaces around embedded English**
   - Avoid: `ဒီfeedback loopကို သတိထားပါ။`
   - Prefer: `ဒီ feedback loop ကို သတိထားပါ။`
6. **`ဟာ ... ဖြစ်ပါတယ်` copula padding**
   - Avoid: `ဤနေရာတွင် အဓိကအချက် ၃ ချက် ရှိသည်ဖြစ်ပါသည်။`
   - Prefer: `ဒီနေရာမှာ အဓိကအချက် ၃ ချက် ရှိပါတယ်။`
7. **Overstuffed pre-nominal relative clause**
   - Avoid: `စည်းကမ်းတကျ ပြန်လည်စစ်ဆေးပြီး မှားယွင်းနေသည့် အချက်အလက်များကို ပြုပြင်ပေးနိုင်သည့် စနစ်တစ်ခု ဖြစ်ပါတယ်။`
   - Prefer: `ဒါက အမှားတွေကို ပြန်ပြင်ပေးတဲ့ စနစ်တစ်ခုပါ။ အချက်အလက်တွေကို စည်းကမ်းတကျ ပြန်စစ်ဆေးပေးနိုင်လို့ပါပဲ။`
8. **Literal vs. natural hybrid first-mention**
   - Avoid: `ပထမအခြေခံအချက်များနှင့် အတည်ပြုဘက်လိုက်မှုတို့ကို ရှောင်ရှားပါ။`
   - Prefer: `ပထမအခြေခံမူ တွေးခေါ်နည်း (First Principles) နဲ့ ကိုယ်ထင်ရာကိုပဲ အတည်ပြုချင်တဲ့ စိတ်အစွဲ (Confirmation Bias) ကို သတိထားပါ။`
