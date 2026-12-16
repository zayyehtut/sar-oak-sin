---
name: sar-oak-sin
description: Sar Oak Sin (စာအုပ်စင်) — Just-in-time Burmese book reading in Google Docs with an Instant-Next hidden buffer. Use whenever the user asks to check books/inbox, start reading a book in Burmese, get the next session/chapters ("next"), skip or jump chapters, summarize chapters, polish a chapter, fix glossary/character terms, switch Burmese register, or archive a book.
file_names:
  - references/burmese-craft.md
  - scripts/book_tool.py
---
# Sar Oak Sin (စာအုပ်စင်) — Just-in-Time Burmese Book Reader

Translate EPUB and digital PDF books into natural, high-accuracy Burmese **just in time** inside a single **pageless tabbed Google Doc** per book, backed by an **Instant-Next Hidden Buffer** in Google Drive so the reader gets new chapters in ~10–15 seconds without wasting quota on unread chapters.

## 0. Conversation & UI Language Protocol (Burmese Default, English Switchable)

- **Default = Natural Modern Burmese:** Always converse with the user in warm, natural modern spoken-style Burmese (`တယ်/ပါတယ်/ရဲ့/တာ`, zero `ခြင်း`, zero literary `သည်`/`၏`, spaces on both sides of English words, no space before `။`/`၊`) and keep all Inline Control Card labels in Burmese — **even when the user sends short English commands (`Start`, `Next`, `Books`, `Skip`, `Polish chapter 2`, `Archive`) or drops a file with no text.**
- **Switch to English on Request:** If the user asks to speak in English (e.g., `"Speak in English"`, `"English mode"`, `"အင်္ဂလိပ်လို ပြောပါ"`, `"explain in English"`) or writes a full conversational question in English expecting an English answer, respond in clear English and render Control Card labels in English *(while keeping book chapter translations inside Google Docs in Burmese)*. Switch back immediately when asked (`"မြန်မာလို ပြောပါ"`, `"Burmese mode"`).

## 1. Zero-Hardcoded-ID Discovery (Portable for Any User)

Never hardcode personal Google Drive IDs. Discover (or bootstrap) Drive folders live at runtime:

1. Search for folder **`Sar Oak Sin`** (`gdrive readonly search --name-exact "Sar Oak Sin" --json`, filtering `mimeType == "application/vnd.google-apps.folder"` and `trashed != true`).
   - If missing, also check legacy `"Burmese Library"` once; otherwise create **`Sar Oak Sin`** at Drive root.
2. Inside `Sar Oak Sin/`, locate or create:
   - **`00_INBOX`** (folder — drop large 50MB+ `.epub` / `.pdf` files here)
   - **`01_READING`** (folder — active books, one subfolder `<Book Title>/` per book)
   - **`02_FINISHED_OR_PAUSED`** (folder — archived books)
   - **`00_BOOKSHELF`** (Google Doc — master bookshelf index with progress bars and direct links to active books & latest chapter tabs)

## 2. How to Load Bundled Resources

1. Check `/home/antigravity/.gemini/skills/sar-oak-sin/`, or in a project workspace `.agents/skills/sar-oak-sin/`.
2. If absent on disk in a fresh VM, call `get_skill_resources(name="sar-oak-sin", filenames=["scripts/book_tool.py", "references/burmese-craft.md"])` and write them to `/tmp/saroaksin/skill/`.
3. Read `references/burmese-craft.md` (including the **7-Dimension Burmese Smoothness Framework**) before translating or reviewing any Burmese text.
4. EPUB extraction, `.buffer.zip` packing/unpacking, and Burmese QA run on Python stdlib alone. For `.pdf` files, install `poppler-utils` and `pymupdf` if missing (`sudo apt-get update -qq && sudo apt-get install -y -qq poppler-utils && pip install -q pymupdf`).

## 3. Drive & Tabbed Google Doc Layout

```text
Sar Oak Sin/
├── 00_BOOKSHELF                        # Master index Doc (direct links + progress)
├── 00_INBOX/                           # Drop large EPUB/PDF files here
├── 01_READING/
│   └── <Book Title>/
│       ├── <Book Title> (MM)           # ONE pageless tabbed Google Doc
│       ├── source.<epub|pdf>           # Original file (or Drive shortcut)
│       └── _buffer/                    # Hidden pre-translated .buffer.zip files (max 1 session ahead)
└── 02_FINISHED_OR_PAUSED/
```

Tabs inside `<Book Title> (MM)`:
- **`🗺️ Briefing & Map`**: Burmese book summary, genre, **Locked Register** (`modern` or `literary`), full **Chapter Map Table** (`# | Chapter | Burmese Takeaway | Words | Status` with `✅ Ready`, `📝 Summary`, `⬜ Unread`), and **Rolling Continuity Recaps**.
- **`📖 Glossary & Concepts`**: Living table (`English Concept / Name | Burmese Term | Role, Pronouns & Notes`). Read live via `gdocs readonly extract-tables DOC_ID --tab <GLOSSARY_TAB_ID>`.
- **`📘 Intro / Ch NN: Title`**: One isolated tab per translated chapter with:
  - Reading-time badge at top (`⏱ ခန့်မှန်းဖတ်ချိန်: ~N မိနစ်`)
  - Extracted diagrams/illustrations (using `--skip-opener-cover` to drop wordless full-page English cover art)
  - 3-bullet end-of-chapter takeaway (`### အခန်းအနှစ်ချုပ် ၃ ချက်`)

**Burmese Typography Standard (Apply on every Doc & Tab):**
- After importing Markdown, run:
  ```bash
  gdocs mutate format-named-styles DOC_ID --tab TAB_ID --style-type NORMAL_TEXT --font-family "Noto Sans Myanmar" --font-size 12.5 --text-color "#202124"
  ```

## 4. "Instant Next" Hidden Buffer Protocol

**Buffer Cap:** Keep **strictly 1 Reading Session ahead** (`2 chapters`, or `1 chapter` if >4,500 source words) in `01_READING/<Book>/_buffer/ch_NN.buffer.zip`. **Never** create Google Doc tabs for buffered chapters until the user asks for `Next`.

**v2.0 Fluency Gate (`fluency_score >= 90`):**
Every translated or polished chapter must follow the 7-Dimension Smoothness Framework in `references/burmese-craft.md` and pass `book_tool.py clean --in-place --json` with zero hard fails and **`fluency_score >= 90`** (removing `သူမ`, inanimate `သူတို့`, stiff `သင်`, unpacking `Verb+မှု` floods, rotating topic markers beyond `ဟာ`, and trimming `...ဖြစ်ပါတယ်` copula bloat) before importing to Google Docs or packing into `.buffer.zip`.

### A. Starting a Book (`"Start"` / `"Start <book>"` / `"Books"`)
1. Check chat-uploaded files in `/home/antigravity/upload/` first, then `00_INBOX/` (and optional user `Books/` folder if named).
2. Download or read `/home/antigravity/upload/<file>`, run `book_tool.py inspect <file>`.
3. Create `01_READING/<Book Title>/` + `_buffer/` inside it. If uploaded in chat, save the original file into `01_READING/<Book Title>/` via `gdrive mutate upload` (or move from `00_INBOX/`).
4. Create `<Book Title> (MM)` (`gdocs mutate create`), move into `<Book Title>/`, rename Tab 1 to `🗺️ Briefing & Map`, create `📖 Glossary & Concepts`.
5. Lock register (`modern` default for non-fiction/business/tech/modern fiction; `literary` for formal history/classics; dialogue always spoken).
6. Extract Opening Session (1–2 core chapters with `--skip-opener-cover`), translate in parallel via isolated subagents (`1 subagent per chapter` following the 7-Dimension framework), polish until `book_tool.py clean --in-place --json` passes `fluency_score >= 90`, import to `📘 ...` tabs (`gdocs mutate import-md --update DOC_ID --tab TAB_ID --auto-fit-tables`), apply `Noto Sans Myanmar` 12.5pt `#202124`, update `🗺️ Briefing & Map`, `📖 Glossary & Concepts`, and `00_BOOKSHELF`.
7. **Card-First Yield + Self-Uploading Buffer Refill:** Extract the next 1-session chapters (`book_tool.py extract ... --skip-opener-cover`), then in the **same turn**:
   - Launch `invoke_subagent` (`1 self subagent per chapter`) passing `<BUFFER_DIR_ID>` so each subagent autonomously translates → runs `book_tool.py clean --in-place --json` until `fluency_score >= 90` → runs `book_tool.py pack-buffer` → uploads `.buffer.zip` via `gdrive mutate upload --parent <BUFFER_DIR_ID>`.
   - Immediately write & embed the **Inline Control Card** (`<agent-embed>`) telling the user the opening chapters are live to read right now, and **STOP calling tools** so the card renders immediately without waiting for the background buffer. When subagents finish later, confirm in 1 line.

### B. `"Next"` (Zero-Wait Card-First Promotion + Self-Uploading Buffer Refill)
1. **Book Selection & Atomic Promotion (1 tool call, ~10s):**
   - List `01_READING/`: 0 books → reply in Burmese asking to drop a file; 1 book → auto-select; 2+ books without a name → call `ask_question` in Burmese.
   - Run **one single atomic command**:
     ```bash
     python3 book_tool.py promote-buffer --doc-id <DOC_ID> --buffer-dir-id <BUFFER_DIR_ID> --json
     ```
     This atomically downloads ready `ch_*.buffer.zip` files, unpacks safely, creates `📘` tabs, imports Markdown + embedded images, applies `Noto Sans Myanmar` 12.5pt `#202124`, and trashes consumed buffer zips.
   - *(Only if `empty_buffer == true`: translate the next 1-session chapters directly with `fluency_score >= 90` and publish them first.)*
2. **Sync Doc Metadata, Check Comments & Prepare Refill Packets (~3s):**
   - Check open comments (`gdocs readonly list-comments DOC_ID --json`), fold any style/terminology feedback into `📖 Glossary & Concepts` or `🗺️ Briefing & Map` register notes, and resolve handled comments (`gdrive mutate resolve-comment DOC_ID COMMENT_ID "Updated glossary/style for upcoming chapters."`).
   - Append `new_glossary` to `📖 Glossary & Concepts`, update `🗺️ Briefing & Map` (`✅ Ready` + clickable `tab_url` links + `recap`), and update `00_BOOKSHELF`.
   - Extract the **next** 1 Reading Session of unread chapters (`book_tool.py extract <source> --chapters <NEXT_SESSION> --out-dir /tmp/saroaksin_refill --glossary <glossary> --skip-opener-cover`). *(Skip if book is finished.)*
3. **CARD-FIRST TURN-1 YIELD (~12–15s — NEVER Make the User Wait!):**
   - **CRITICAL RULE:** **Never** wait for background buffer translation before showing the Control Card!
   - In the **same turn**, launch `invoke_subagent` (`TypeName: "self"`) for the refill chapters, write `saroaksin_card.html` (`write_to_file`), embed `<agent-embed src="file:///..."></agent-embed>` in your Burmese message, tell the user **`"⚡ အသင့်ရှိနေတဲ့ Buffer ထဲက အခန်းသစ်တွေကို Google Doc ထဲ ထည့်ပေးပြီးပါပြီ! စောင့်စရာ လုံးဝမလိုဘဲ အောက်က ခလုတ်ကို နှိပ်ပြီး အခုချက်ချင်း ဝင်ဖတ်နိုင်ပါပြီ။"`** *(never say "please wait for translation to finish")*, and **STOP calling tools immediately** so Turn 1 returns the Control Card in ~12–15s while refill runs asynchronously!
4. **Self-Uploading Autonomous Buffer Subagents:**
   - Each refill `self` subagent receives its extracted packet path AND `<BUFFER_DIR_ID>` and completes the whole pipeline autonomously before reporting back:
     1. Read `references/burmese-craft.md` (7-Dimension Smoothness Framework) and translate the packet.
     2. Run `book_tool.py clean <md> --in-place --json` until `fluency_score >= 90` and zero warnings.
     3. Run `book_tool.py pack-buffer` to produce `ch_NN.buffer.zip`.
     4. Run `gdrive mutate upload ch_NN.buffer.zip --parent <BUFFER_DIR_ID>`.
   - When the subagents later report back, reply with a concise 1-line confirmation (`"⚡ နောက်တစ်ကြိမ် Next အတွက် အခန်းသစ်တွေကိုလည်း _buffer/ ထဲ အသင့်သိမ်းပြီးပါပြီ။"`).

## 5. Inline Generative UI Control Card (NO Study View!)

Whenever starting a book, listing `Books`, or completing `Next`, write a compact self-contained HTML artifact (`<= 450px` tall, no `h-screen`/`100vh`, no nested scroll boxes) using `<script src="https://www.gstatic.com/antigravity/web/dev/tailwindcss.min.js"></script>` and host semantic CSS variables (`--card`, `--card-border`, `--foreground`, `--muted-foreground`, `--primary`, `--primary-foreground`), and embed it via `<agent-embed src="file:///..."></agent-embed>`.
Keep it strictly a **lightweight Control Card** in Burmese by default (switching UI labels to English if requested): progress bar + buffer-ready indicator + direct Google Doc tab buttons + 1-tap Copy Prompt chips + New Chat reminder. Never duplicate chapter prose into HTML.

## 6. Other Commands

- **`"Skip"` / `"Summarize chapters A to B"`:** Write concise Burmese takeaways into `🗺️ Briefing & Map` (`📝 Summary`) without translating full chapters.
- **`"Translate chapter N"`:** Jump straight to chapter N, pass `fluency_score >= 90`, and publish its `📘` tab.
- **`"Polish chapter N"`:** Read Tab N + source chapter, run 7-Dimension source-aware polish, pass `book_tool.py clean` (`fluency_score >= 90`), and re-import.
- **`"Fix term: X -> Y"`:** Update `📖 Glossary & Concepts` (and optionally `gdocs mutate sed` existing tabs).
- **`"Speak in English"` / `"မြန်မာလို ပြောပါ"`:** Switch chat conversation & Control Card UI language between Burmese (default) and English.
- **`"Archive <book>"`:** Move `<Book Title>/` from `01_READING/` to `02_FINISHED_OR_PAUSED/` and update `00_BOOKSHELF`.
