# Sar Oak Sin (စာအုပ်စင်)

Personal English-to-Burmese EPUB and Digital PDF bookshelf, mobile-first web reader, and Gemini Web MCP server.

Upload an `.epub` or digital `.pdf` in the web app, connect Gemini Web via OAuth-protected MCP (`/mcp`), import the downloadable Gemini skill ZIP, and read finished Burmese chapters in a warm serif layout with offline IndexedDB caching.

---

## Quick Start for Readers

1. Sign in at **[sar-oak-sin.vercel.app](https://sar-oak-sin.vercel.app)** with an allowlisted Google account (`ALLOWED_EMAILS`).
2. Upload an `.epub` or text-based `.pdf` file on the shelf (up to 40 MB).
3. Click **Download Gemini Skill (.zip)** in the app header (`GET /api/skill/download`). It packages [`skill/SKILL.md`](skill/SKILL.md) (with your live server URL filled in) and [`skill/references/burmese-craft.md`](skill/references/burmese-craft.md). Import that `.zip` as a Custom Skill in Gemini Web.
4. Add `https://sar-oak-sin.vercel.app/mcp` as an MCP Connector in Gemini Web and authorize via OAuth (`/auth/consent`).
5. For new books, ask Gemini to set up the book first (`start_book` `digest` -> `configure`) so it builds your Burmese summary, style guide, and starter glossary before translating Chapter 1. While reading, highlight any phrase to leave `glossary`, `style`, or `fix` notes for Gemini.

### မြန်မာလို အတိုချုံး (Usage in Burmese)

1. [sar-oak-sin.vercel.app](https://sar-oak-sin.vercel.app) မှာ Allowlist ဝင်ထားတဲ့ Google Account နဲ့ Sign in ဝင်ပြီး EPUB သို့မဟုတ် PDF စာအုပ် တင်ပါ (40 MB အထိ)။
2. ညာဘက်အပေါ်နားက **Download Gemini Skill (.zip)** ကို နှိပ်ဒေါင်းပြီး Gemini Web ထဲ Custom Skill အဖြစ် ထည့်ပါ (MCP Connector URL ကိုလည်း ချိတ်ထားပါ)။
3. စာအုပ်အသစ်စရင် Gemini က စာအုပ်တစ်အုပ်လုံးကို အရင်လေ့လာပြီး Glossary နဲ့ Style ညှိပေးပါမယ်။ ဖတ်နေရင်း စိတ်ကြိုက်ပြင်ချင်တဲ့ စာကြောင်းကို Highlight ဆွဲပြီး မှတ်ချက်ပေးနိုင်ပါတယ်။

---

## Local Development

**Requirements:** Node.js 22+, `pnpm`.

```bash
cp .env.example .env.local
pnpm install
pnpm db:migrate
pnpm dev
```

With `.env.example` defaults, the app runs against an embedded local database (`pglite://./var/pglite`), stores uploaded files under `./var/blobs`, and enables `DEV_AUTH_BYPASS=true` so you can test the UI without OAuth.

> **Security guard:** [`src/lib/config.ts`](src/lib/config.ts) throws at startup if `DEV_AUTH_BYPASS=true` is ever combined with `VERCEL=1`, `VERCEL_ENV`, or an `https://` `PUBLIC_BASE_URL`.

---

## Environment Variables

| Variable | Required In | Purpose |
| --- | --- | --- |
| `PUBLIC_BASE_URL` | All | Canonical origin without trailing slash (e.g. `https://sar-oak-sin.vercel.app`) |
| `DATABASE_URL` | All | `pglite://./var/pglite` locally, or pooled Neon Postgres URL in prod |
| `DATABASE_URL_UNPOOLED` | Migrations | Direct unpooled Neon Postgres URL used by `pnpm db:migrate` |
| `NEON_AUTH_BASE_URL` | Prod / Auth | Managed Neon Auth base URL (`.../neondb/auth`) |
| `NEON_AUTH_COOKIE_SECRET` | Prod / Auth | >=32-char cookie signing secret (`SESSION_SECRET` alias supported) |
| `ALLOWED_EMAILS` | Prod / Auth | Comma-separated Google emails permitted in web UI, API, and `/mcp` |
| `MCP_CONNECTOR_NAME` | Optional | Connector label injected into skill exports (default `SarOakSin`) |
| `MCP_ALLOWED_ORIGINS` | Optional | Comma-separated CORS origins (defaults to `https://gemini.google.com`) |
| `DEV_AUTH_BYPASS` | Local dev only | `true` skips Neon Auth locally using `DEV_OWNER_EMAIL` |
| `AWS_ENDPOINT_URL_S3` | Prod storage | S3-compatible / Neon Object Storage endpoint (omit locally to use `./var/blobs`) |
| `AWS_ACCESS_KEY_ID` | Prod storage | S3 access key ID |
| `AWS_SECRET_ACCESS_KEY` | Prod storage | S3 secret access key |
| `AWS_REGION` | Prod storage | Signing region (`auto` by default) |
| `S3_UPLOADS_BUCKET` | Prod storage | Raw EPUB/PDF upload bucket (`UPLOADS_BUCKET` alias supported) |
| `S3_MEDIA_BUCKET` | Prod storage | Extracted chapter image bucket (`MEDIA_BUCKET` alias supported) |
| `LOCAL_BLOB_DIR` | Optional | Custom local disk blob folder when S3 is unconfigured (default `./var/blobs`) |
| `OPS_CHECK_URL` | Optional | Neon Function opscheck endpoint (or `NEON_BRANCH_ID` + `NEON_FUNCTION_HOST_SUFFIX`) |
| `OPS_CHECK_TOKEN` | Optional | Bearer token sent to the opscheck endpoint |

---

## Architecture & Repository Map

For developers and AI coding agents navigating the codebase:

```text
.
├── src/
│   ├── app/
│   │   ├── page.tsx                              # Bookshelf home (BookshelfGrid + Upload + Storage drawer)
│   │   ├── book/[bookId]/page.tsx                # Book overview, setup blueprint, chapters, glossary & notes
│   │   ├── read/[bookId]/[chapter]/page.tsx      # Burmese chapter reader + highlight comments, lightbox & font prefs
│   │   ├── auth/{sign-in,consent}/page.tsx       # Neon Auth login & OAuth MCP consent screen
│   │   ├── mcp/route.ts                          # Streamable HTTP MCP endpoint + CORS & Bearer auth
│   │   ├── .well-known/oauth-protected-resource/ # OAuth 2.0 Protected Resource metadata for Gemini Web
│   │   └── api/
│   │       ├── auth/[...path]/route.ts           # Neon Auth handler
│   │       ├── books/**                          # Book CRUD, setup PATCH, notes, chapters, glossary & archive
│   │       ├── uploads/{presign,complete,local}/ # Direct/presigned EPUB & PDF upload pipeline
│   │       ├── assets/[bookId]/[filename]/       # Authorized chapter diagram/image streaming
│   │       ├── skill/download/route.ts           # Builds authenticated user's sar-oak-sin-skill.zip
│   │       └── health/functions/route.ts         # Neon Function health proxy
│   ├── components/                               # React client UI (Shelf, Reader, Highlight Notes, Upload modal)
│   ├── db/                                       # Drizzle schema, PGlite/Neon driver, repository & migrate.ts
│   ├── lib/
│   │   ├── auth/                                 # Neon Auth session + JWKS MCP JWT verifier + owner allowlist
│   │   ├── burmese/                              # Cleaner, deterministic fluency QA gates, reading time
│   │   ├── epub/                                 # EPUB XML/HTML parser, image extractor & [[IMG:N]] chunker
│   │   ├── pdf/                                  # unpdf digital PDF extractor, diagram extractor & heading detector
│   │   ├── markdown.ts                           # remark + rehype-sanitize HTML renderer
│   │   ├── storage/                              # S3 presign/put/get, local blob store & quota accounting
│   │   ├── skill/archive.ts                      # Builds sar-oak-sin-skill.zip from skill/ + PUBLIC_BASE_URL
│   │   └── services/books.ts                     # Shared business logic used by both REST API and MCP tools
│   ├── mcp/tools.ts                              # 7 MCP tools registered via mcp-handler
│   └── proxy.ts                                  # Next.js 16 request proxy guarding /, /book/*, /read/*
├── skill/                                        # Gemini Web skill source & Burmese translation craft guide
├── infra/functions/opscheck.ts                   # Neon edge/function health & DB probe
├── drizzle/                                      # SQL migrations generated by drizzle-kit
├── public/                                       # Self-hosted Noto Sans Myanmar fonts, icons, manifest & sw.js
├── tests/                                        # Vitest unit/integration suite + node:test opscheck suite
└── legacy/antigravity-gdocs/                     # Archived v2.1 Antigravity + Google Docs local prototype
```

### Database Schema (`src/db/schema.ts`)

1. `books` — metadata, `format` (`epub` | `pdf`), `register` (`modern` | `literary`), `book_summary_my`, `style_guide_my`, `setup_completed`, `status` (`inbox` | `reading` | `archived`), chapter counts, source size, owner email.
2. `chapters` — per-chapter English & Burmese titles, EPUB locator or PDF `start_page`/`end_page`, chunk count, stitched `source_md` / `translated_md`, `recap_my`, `takeaways_json` (`jsonb`), `last_read_scroll_pct`.
3. `chunks` — ordered translation packets with `source_md`, `translated_md`, `fluency_score`, `qa_report_json` (`jsonb`), and `status` (`pending` | `needs_polish` | `verified`).
4. `glossary_terms` — per-book unique `(book_id, lower(en_term))` -> `my_term`, tagged by `kind` (`concept` | `person` | `place` | `other`).
5. `assets` — extracted chapter diagrams/images mapped to `assets/<filename>` in chapter Markdown.
6. `pending_uploads` — short-lived upload tokens binding owner email, format, and expected size before ingestion.
7. `reader_notes` — reader highlight feedback notes (`glossary` | `style` | `fix`) surfaced to Gemini until marked `applied`.

---

## MCP Server Contract (`/mcp`)

All MCP requests require a valid OAuth Bearer token verified via Neon Auth JWKS ([`src/lib/auth/mcp-verifier.ts`](src/lib/auth/mcp-verifier.ts)), whose email claim must appear in `ALLOWED_EMAILS`.

| Tool | Key Inputs | Purpose |
| --- | --- | --- |
| `shelf_status` | `status_filter?` | Lists books on shelf, setup readiness, open reader note counts, and storage quota |
| `start_book` | `book_id`, `mode?`, `register?`, `title_my?`, `book_summary_my?`, `style_guide_my?`, `starter_glossary?`, `skip_chapters?` | Digests full book outline (`digest`), configures blueprint (`configure`), or inspects status |
| `get_chunk_packet` | `book_id`, `chapter_index`, `chunk_index?`, `chunk_word_target?` | Returns ~1500w chunk with `[[IMG:N]]` markers, `bookContext`, `activeGlossary`, `suggestedNewTerms` & `openReaderNotes` |
| `save_and_verify_chunk` | `book_id`, `chapter_index`, `chunk_index`, `burmese_md`, `new_glossary_terms?`, `resolve_notes?`, `reopen?`, `include_next_packet?`, `finish?` | Rebinds `[[IMG:N]]`, runs deterministic QA gates, resolves notes, optionally finishes chapter in 1 step |
| `finish_chapter` | `book_id`, `chapter_index`, `title_my`, `recap_my`, `takeaways_my`, `resolve_notes?` | Ensures all chunks are verified, stitches chapter Markdown, returns `readerUrl` |
| `skip_chapter` | `book_id`, `chapter_index`, `title_my?`, `recap_my?`, `takeaways_my?` | Marks front matter or optional chapters `skipped` with crisp defaults |
| `manage_glossary` | `book_id`, `action`, `terms?`, `style_guide_my?`, `resolve_notes?` | Edits per-book `English -> Burmese` glossary terms (`kind`), `style_guide_my`, and resolves reader notes |

---

## Verification & Key Invariants

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) and pre-merge checks run all six gates:

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm test:opscheck
pnpm build
cmp -s skill/references/burmese-craft.md legacy/antigravity-gdocs/references/burmese-craft.md
```

Architectural invariants to preserve when modifying code:

- **Proxy auth boundary:** Route protection lives in [`src/proxy.ts`](src/proxy.ts) (Next.js 16 convention) backed by `@neon/auth`. API routes, `/api/skill/download`, and `/mcp` independently enforce session/JWT auth and `ALLOWED_EMAILS`.
- **Skill ZIP tracing:** `/api/skill/download` reads `./skill/` via [`src/lib/skill/archive.ts`](src/lib/skill/archive.ts) and depends on `outputFileTracingIncludes` in [`next.config.ts`](next.config.ts).
- **Burmese craft guide sync:** [`skill/references/burmese-craft.md`](skill/references/burmese-craft.md) and [`legacy/antigravity-gdocs/references/burmese-craft.md`](legacy/antigravity-gdocs/references/burmese-craft.md) must remain byte-identical.
- **Deterministic translation QA:** [`src/lib/burmese/fluency.ts`](src/lib/burmese/fluency.ts) validates register particles, spacing, completeness ratio, untranslated English blocks (`V8`), glossary matches, fenced code preservation, and `./assets/...` image links before marking chunks `verified`.
- **Safe Markdown rendering:** Chapter and recap HTML always passes through `remark` + `rehype-sanitize` in [`src/lib/markdown.ts`](src/lib/markdown.ts).

---

## Legacy Prototype

The original v2.1 local Antigravity + Google Docs + Python (`ebooklib`, `gdocs`, `gdrive`) prototype is preserved under [`legacy/antigravity-gdocs/`](legacy/antigravity-gdocs/README.md) and tagged in Git as `v2.1-antigravity-legacy` (branch `legacy/antigravity-gdocs`, commit `1d8c20b`).
