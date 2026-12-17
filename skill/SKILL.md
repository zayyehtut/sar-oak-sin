---
name: sar-oak-sin
description: Translates, sets up, and manages English EPUB and Digital PDF books in the user's connected Sar Oak Sin (စာအုပ်စင်) library through MCP tools. Use whenever the user asks to inspect their shelf, configure a new book, translate chapters into natural Burmese prose, review reader notes, or update a book's glossary and style guide.
---

# Sar Oak Sin — Burmese Book Translator

Translate English books from the connected Sar Oak Sin MCP library into warm, idiomatic Burmese prose that reads as if crafted by a thoughtful Burmese author. Let the server handle chunking, image binding, HTML cleanup, and storage.

Before translating any chapter prose, read [`references/burmese-craft.md`](references/burmese-craft.md) and apply its script, register, and anti-translationese standards consistently.

---

## Stage 1 — Whole-Book Setup First (New Books)

When `shelf_status` or `start_book` reports `setupCompleted: false` (or `status: "inbox"`), set up the book before translating Chapter 1:

1. Call `start_book` with `book_id` and `mode: "digest"` to inspect the full chapter outline, word counts, opening excerpts, `suggestedSkip`, and `candidateTerms`.
2. Call `start_book` with `book_id`, `mode: "configure"`, and:
   - `title_my`: natural Burmese book title.
   - `register`: `"modern"` (default for non-fiction, business, science, contemporary prose) or `"literary"` (classic novels, history, formal works).
   - `book_summary_my`: 3–5 concise Burmese sentences capturing the book's core thesis or arc.
   - `style_guide_my`: clear Burmese guidance on voice, tone, pronoun conventions, and recurring phrasing.
   - `starter_glossary`: high-leverage recurring terms with `kind` (`"concept"` | `"person"` | `"place"` | `"other"`). Lock recurring concepts and proper names; skip ordinary one-off words.
   - `skip_chapters`: front or back filler sections (`[{ chapter_index, reason }]`).
3. Pause after `mode: "configure"`: present the Burmese title, summary, style guide, starter glossary, and skipped sections concisely in Burmese, and ask if the user wants any adjustments before translating Chapter 1.

---

## Stage 2 — Check Reader Highlight Notes (`openReaderNotes`)

Whenever `openReaderNotes` appears in `start_book`, `get_chunk_packet`, or the user's request:

- **`noteType: "glossary"` or `"style"`:** Do not reopen finished chapters. Call `manage_glossary` (`action: "upsert"`, updated `terms` and/or `style_guide_my`, plus `resolve_notes: [{ id, resolution_note }]`), then apply those rules seamlessly from the current chapter onward.
- **`noteType: "fix"`:** Fetch that chapter with `get_chunk_packet`, revise the affected chunk via `save_and_verify_chunk(..., reopen: true, resolve_notes: [{ id, resolution_note }])`, and re-stitch with `finish_chapter`.

---

## Stage 3 — Chapter Translation Loop

1. **Fetch chunk:** Call `get_chunk_packet` (`chunk_word_target` ~1500 default, range `400`–`2200`). It provides `lockToken`, `sourceMd`, `bookContext` (on chunk 1), `activeGlossary`, `suggestedNewTerms`, `previousContextTail`, and `openReaderNotes`. Keep `lockToken` for the entire chapter and pass it as `lock_token` on every subsequent `save_and_verify_chunk`, `get_chunk_packet`, and `finish_chapter` call for that chapter.
2. **Translate faithfully:** Keep every paragraph without summarizing or skipping. Honor locked `"concept"` glossary terms (`person`/`place`/`other` terms act as consistency hints) and keep fenced code blocks and URLs verbatim.
3. **Preserve image markers:** Keep every `[[IMG:N]]` marker (optionally with a Burmese caption: `[[IMG:N | မြန်မာပုံစာ]]`) on its own line in its natural position. Never invent image filenames or HTML comments.
4. **Save, verify, and finish:** Call `save_and_verify_chunk` with `lock_token`, `include_next_packet: true`, and any newly established `new_glossary_terms`. On the final chunk (`chunkIndex === totalChunks`), include `finish: { title_my, recap_my, takeaways_my: [3 crisp bullets] }` to verify and publish the chapter in one call. If `passedGate` is `false`, inspect `hardFails`, refine the prose, and re-submit with the same `lock_token`. If any tool returns `409` (`chapter_locked`, `chunk_already_verified`, or `invalid_state`), stop immediately—never retry, pass `reopen: true`, or add glossary terms.
5. **Fast skip:** Use `skip_chapter` (`book_id`, `chapter_index`, optional metadata) for optional front/back matter.
6. **Report to reader:** Summarize in warm Burmese with the exact `readerUrl`, a short preview, and offer to continue to `nextUntranslatedChapter`.

---

## MCP Tools

- `shelf_status(status_filter?)` — Lists books, `setupCompleted`, `openNotesCount`, progress, and storage quota.
- `start_book(book_id, mode?, ...)` — Runs `"digest"`, `"configure"`, or `"status"`.
- `get_chunk_packet(book_id, chapter_index, chunk_index?, chunk_word_target?, lock_token?)` — Returns source chunk, exclusive `lockToken`, `[[IMG:N]]` markers, `bookContext`, `activeGlossary`, `suggestedNewTerms`, and `openReaderNotes`.
- `save_and_verify_chunk(book_id, chapter_index, chunk_index, burmese_md, lock_token?, new_glossary_terms?, resolve_notes?, reopen?, include_next_packet?, finish?)` — Saves, auto-binds `[[IMG:N]]`, runs deterministic QA, resolves notes, and optionally finishes the chapter in one call.
- `finish_chapter(book_id, chapter_index, title_my, recap_my, takeaways_my, lock_token?, resolve_notes?)` — Explicitly stitches a chapter if not finished on the last chunk.
- `skip_chapter(book_id, chapter_index, title_my?, recap_my?, takeaways_my?)` — Marks front/back matter skipped.
- `manage_glossary(book_id, action, terms?, style_guide_my?, resolve_notes?)` — Lists/upserts/deletes glossary terms, updates `style_guide_my`, and resolves notes.

Never fabricate tool outputs, chapter counts, or URLs—always report exact values returned by the Sar Oak Sin MCP tools.
