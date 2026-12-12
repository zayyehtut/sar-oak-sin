# Sar Oak Sin (စာအုပ်စင်)

**Just-in-time English → Burmese book reading in Google Docs, powered by Antigravity.**

Read any DRM-free `.epub` or digital `.pdf` in natural, high-accuracy Burmese on your phone—without paying token costs for chapters you never read, and without waiting minutes when you tap **Next**.

> **Who this is for:**
> - **Everyday readers & family members** who just want to drop a book, open Google Docs on their phone, and read cleanly in Burmese.
> - **Builders & AI translators** looking for an architecture that solves Burmese token expansion (~4.5–5×), register mixing (`သည်/၏` vs `တယ်/ရဲ့`), Zawgyi contamination, and slow chapter waits.

---

## How It Works ("Zero-Wait Instant Next" Hidden Buffer, v2.1)

Instead of translating an entire 300-page book upfront (which wastes tokens if you stop at Chapter 3) or making you wait minutes while the next buffer translates, **Sar Oak Sin v2.1** keeps **one reading session ahead** in a hidden Drive folder (`_buffer/`) and uses **atomic promotion + Card-First Yield**:

```mermaid
flowchart LR
  Drop["Drop EPUB or PDF (Chat or 00_INBOX/)"] --> Inspect["book_tool.py: Parse TOC, Filter Glossary & Extract Diagrams (0 tokens)"]
  Inspect --> Translate["Isolated Subagent(s): 7-Dimension Burmese + Self-Clean + Pack + Drive Upload"]
  Translate --> Clean["book_tool.py clean: Fluency Score >= 90, NFC, Particles, Spacing QA"]
  Clean --> Publish["Tabbed Google Doc (🗺️ Briefing | 📖 Glossary | 📘 Chapters) + Noto Sans Myanmar"]
  Clean -. "Self-Uploading Buffer (_buffer/)" .-> Buffer["Hidden .buffer.zip in Drive"]
  Buffer -. "Next (New Chat) -> promote-buffer (~10-15s) -> Instant Control Card FIRST!" .-> Publish
```

### Why the Burmese Output Reads Like Native Prose (v2.0) & Delivers Zero-Wait UX (v2.1)
Inspired originally by saturngod's [Sagar](https://github.com/saturngod/Sagar) and corpus-calibrated Burmese NLP validation, **Sar Oak Sin v2.0–v2.1** goes much further by solving the deeper syntactic translationese patterns that still make typical AI Burmese sound stiff, while delivering instant Control Cards on `Next`:

| Translationese Pattern (Typical AI Burmese) | Sar Oak Sin Transformation |
|---|---|
| **Calqued `သူမ` (`thu-ma`)** repeated 15–25× for *she/her* | Uses gender-neutral **`သူ` / `သူ့`**, the person's name/role, or pro-drop |
| **Inanimate `သူတို့`** referring to concepts, maps, or rules | Reserves `သူတို့` strictly for humans; uses **zero-anaphora (`Ø`)** or `အဲဒါတွေ` |
| **Textbook `သင် / သင့်ရဲ့`** for generic advice *you/your* | Uses reflexive **`ကိုယ် / ကိုယ့်`**, pro-drop `Ø`, or inclusive `ကျွန်တော်တို့` |
| **`Verb + မှု` nominalisation flood** (3–4+ per 100 words) | Unpacks abstract nouns (`-tion/-ment/-ity`) into living verb clauses (`...တာ`, `...လို့`, `...တဲ့အတွက်`) |
| **Topic marker monotony (`X ဟာ ... ဖြစ်ပါတယ်`)** | Rotates by role (`ဆိုတာ`, `ကတော့`, `က`, `Ø`) and trims copula padding into crisp `...တာပါ` |
| **Left-branching 20-word `...တဲ့ [Noun]` pileups** | States the head judgment first, then unrolls clauses forward (`ဘာလို့လဲဆိုတော့ ...`) |
| **Literary leaks inside headings** (`သည်` / `၏` / `များဆိုင်ရာ`) | Enforces clean modern spoken register across headings, epigraphs, and prose |

Plus:
- **Zero-Wait Card-First `Next` (`book_tool.py promote-buffer`):** One atomic ~10s command promotes all ready `.buffer.zip` files into tabbed Google Docs, updates `🗺️ Briefing & Map` & `📖 Glossary`, renders your **Inline Control Card FIRST at ~12–15s** so you read immediately—and only launches **self-uploading background buffer subagents** asynchronously behind it.
- **Zero-Token Deterministic Fluency Scorecard (`book_tool.py clean`):** Computes a live `fluency_score` (0–100, requiring `>= 90` before publishing), enforces Unicode NFC, rejects Zawgyi (`V1`/`V11`), repairs split particles, fixes spacing around English loanwords (`systemကို` → `system ကို`), and prevents `ကျွန်တော်တို့` / `ဟာ` monotony.
- **Burmese-Default Chat & UI (Switchable to English Anytime):** Responds in natural modern spoken Burmese by default—even after short commands like `Start` or `Next`—and switches smoothly to English whenever you ask (`"Speak in English"` / `"မြန်မာလို ပြောပါ"`).
- **Google Docs Comment Auto-Improve Loop:** Highlight any awkward sentence in Google Docs on your phone and leave a comment. Sar Oak Sin folds your feedback into `📖 Glossary & Concepts` and upcoming buffers automatically.

---

## Quick Setup in Antigravity (4 Steps)

1. **Connect Plugins:** In Antigravity → **Customizations → Plugins**, connect **Google Drive** and **Google Docs**.
2. **Create a Project:** Create an Antigravity Project (e.g. `Sar Oak Sin`) and attach this GitHub repository (`zayyehtut/sar-oak-sin`). Antigravity automatically discovers `.agents/skills/sar-oak-sin/`—no manual installation or API keys needed.
3. **Add a Book:** Drag an `.epub` or `.pdf` directly into a chat *(for files over ~50 MB, drop them into `Google Drive → Sar Oak Sin → 00_INBOX/`)* and type **`Start`**.
4. **Read on Your Phone:** Open the clickable **`00_BOOKSHELF`** or book link in the Google Docs app. When you want the next 2 chapters, open a **New Chat** in your Project and type **`Next`**.

---

## Daily Commands

| Command | What it does |
|---|---|
| **`Start`** *(with file or after dropping in `00_INBOX/`)* | Inspects book, creates `🗺️ Briefing & Map` + `📖 Glossary` + opening 2 chapters (`fluency_score >= 90`), shows Control Card immediately while background subagents fill `_buffer/` |
| **`Next`** *(always in a New Chat!)* | Runs atomic `promote-buffer` (~10s), renders Control Card FIRST at ~12–15s so you start reading with zero wait, while self-uploading subagents refill `_buffer/` asynchronously |
| **`Books`** | Shows active books, progress, and 1-tap links via an inline Control Card |
| **`Skip`** / **`Summarize chapters 5 to 8`** | Adds short Burmese takeaways to `🗺️ Briefing & Map` so you can skip slow chapters |
| **`Translate chapter 7`** | Jumps straight to any chapter |
| **`Polish chapter N`** | Runs 7-Dimension Burmese smoothness upgrade + `fluency_score >= 90` check on an existing tab |
| **`Fix term: X -> Y`** | Locks a name or concept spelling across `📖 Glossary` and future chapters |
| **`Speak in English`** / **`မြန်မာလို ပြောပါ`** | Switches assistant & Control Card UI language between Burmese (default) and English |
| **`Archive <book>`** | Moves finished/paused books to `02_FINISHED_OR_PAUSED/` without losing progress |

---

## Repository Structure

```text
sar-oak-sin/
├── README.md
├── LICENSE
└── .agents/skills/sar-oak-sin/
    ├── SKILL.md                   # Portable workflow, language mode & Instant-Next buffer protocol
    ├── references/
    │   └── burmese-craft.md       # 7-Dimension smoothness framework, orthography, register & MLF rules
    └── scripts/
        └── book_tool.py           # Pure-stdlib EPUB parser, PyMuPDF PDF extractor, buffer packer & Burmese fluency scorer
```

Run the built-in unit tests locally:
```bash
python3 .agents/skills/sar-oak-sin/scripts/book_tool.py test
```

---

## မြန်မာလို အလွယ်တကူ အသုံးပြုနည်း (Burmese Quick-Start)

Antigravity နဲ့ Coding မသိတဲ့သူတောင် ဒီ ၃ ချက်တည်းနဲ့ ဖုန်းထဲက Google Docs မှာ မြန်မာလို စာအုပ်ဖတ်နိုင်ပါတယ်-

### ၁။ တစ်ခါတည်း Setup (၂ မိနစ်)
1. Antigravity → **Customizations → Plugins** ထဲမှာ **Google Drive** နဲ့ **Google Docs** ကို ချိတ်လိုက်ပါ။
2. Antigravity ထဲမှာ Project အသစ်တစ်ခု (`Sar Oak Sin` လို့ နာမည်ပေး) ဖွင့်ပြီး ဒီ GitHub repo ကို Attach လုပ်လိုက်ပါ။

### ၂။ နေ့စဉ် စာဖတ်နည်း (မြန်မာဘာသာ Default + English ပြောင်းလို့ရ)
- **Chat ထဲမှာ မြန်မာလို Default ပြောပေးပါတယ်-** `Start`၊ `Next` လို အင်္ဂလိပ်စာလုံးတိုလေး ရိုက်ရင်တောင် စာအုပ်စင်က နားလည်ရလွယ်တဲ့ မြန်မာစကားပြောနဲ့ ပြန်ဖြေပေးမှာပါ။ *(English လို ပြောစေချင်ရင် `"Speak in English"` လို့ ပြောလိုက်ရုံနဲ့ ချက်ချင်း ပြောင်းပေးပါတယ်။)*
1. **စာအုပ်အသစ် စဖတ်ဖို့ — `Start`**
   - New Chat ဖွင့်ပြီး ဖတ်ချင်တဲ့ `.epub` သို့မဟုတ် `.pdf` ကို chat ထဲ ဆွဲထည့် (ဖိုင် 50MB ကျော်ရင် Google Drive `Sar Oak Sin → 00_INBOX` ထဲ ထည့်) ပြီး **`Start`** လို့ ရိုက်လိုက်ပါ။
   - ခဏနေရင် Chat ထဲမှာ Card လေး ပေါ်လာပါမယ် — **`စာအုပ်ဖွင့်ဖတ်မယ်`** ခလုတ်ကို နှိပ်ပြီး ဖုန်း Google Docs မှာ ဖတ်ရုံပါပဲ။
2. **ဖုန်းမှာ ဖတ်ရင်း ပြင်ချင်တာရှိရင် — Comment ထားခဲ့ပါ**
   - ဘာသာပြန်ထောက်နေတဲ့ စာကြောင်းကို Google Docs မှာ ဖိပြီး Comment လေး ရေးထားလိုက်ပါ (ဥပမာ- `"စကားပြောပိုပေါ့ပါးချင်တယ်"` သို့မဟုတ် `"ဒီနာမည်ကို X လို့သုံး"`)။ နောက်အခန်းတွေမှာ စနစ်က အလိုအလျောက် ပြင်သွားပါမယ်။
3. **နောက်အခန်း ဆက်ဖတ်ချင်ရင် — New Chat ဖွင့်ပြီး `Next`**
   - ဖတ်နေတဲ့ အခန်းပြီးခါနီး ဒါမှမဟုတ် ပြီးသွားတဲ့အခါ **Chat အသစ် (New Chat)** ဖွင့်ပြီး **`Next`** လို့ တစ်လုံးတည်း ရိုက်လိုက်ပါ။
   - ကြိုတင်ဘာသာပြန်ထားတဲ့ Buffer ထဲက အခန်းသစ်တွေကို စက္ကန့်ပိုင်းအတွင်း Google Doc ထဲ တန်းထည့်ပေးပြီး ချက်ချင်း ဖတ်လို့ရပါပြီ။ *(Chat အဟောင်းထဲ ဆက်မရိုက်ဘဲ New Chat ဖွင့်မှ Antigravity Quota မကုန်ဘဲ အမြဲပေါ့ပါးနေမှာပါ။)*
