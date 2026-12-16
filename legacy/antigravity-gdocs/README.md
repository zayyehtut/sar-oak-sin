# Legacy Prototype: Antigravity + Google Docs (`v2.1`)

This directory archives the original local skill prototype of **Sar Oak Sin (စာအုပ်စင်)** before the v3 Next.js web reader rewrite.

- **Exact snapshot on GitHub:** branch `legacy/antigravity-gdocs` and annotated tag `v2.1-antigravity-legacy` (commit `1d8c20b`).
- **Original workflow:** ran locally inside Antigravity using [`scripts/book_tool.py`](scripts/book_tool.py) (`ebooklib`, `gdocs`, `gdrive`, SQLite progress tracking) to slice EPUBs and append Burmese translations into Google Docs.
- **Preserved craft guide:** [`references/burmese-craft.md`](references/burmese-craft.md) remains byte-identical to [`skill/references/burmese-craft.md`](../../skill/references/burmese-craft.md), which is checked in CI.

For the active web bookshelf, EPUB/PDF reader, Neon database, and Gemini Web MCP server, see the root [`README.md`](../../README.md).
