# Sar Oak Sin (စာအုပ်စင်)

**Your personal English-to-Burmese reading library.** Upload an English `.epub` or digital `.pdf`, connect Gemini Web once, and read natural, book-quality Burmese chapters on your phone or laptop—even offline.

Live app: **[sar-oak-sin.vercel.app](https://sar-oak-sin.vercel.app)**

---

## What Problem Does It Solve?

Reading full English books through ordinary AI chat is frustrating: translations sound stiff and robotic, character names change mid-book, diagrams vanish, and long chat threads are hard to read on a phone.

Sar Oak Sin turns ad-hoc chat translation into a dedicated reading workflow:

| Pain Point | How Sar Oak Sin Solves It |
| --- | --- |
| **Robotic "translationese"** | Gemini reads the whole book's outline first to set a register (`modern` or `literary`), Burmese summary, and style guide—backed by deterministic Burmese craft and fluency checks on every chunk. |
| **Inconsistent terms & names** | Every book maintains a locked **English → Burmese glossary** (`concept`, `person`, `place`, `other`) applied across all chapters automatically. |
| **Lost diagrams & messy formatting** | Diagrams and illustrations are extracted on upload, tracked with `[[IMG:N]]` markers, automatically rebound after translation, and rendered as clean, sanitized prose alongside the English original. |
| **Hard-to-read chat threads** | A calm, book-first mobile reader with Daylight, Sepia, and Night themes, adjustable typography, reading progress, offline chapter caching, and a popup-free **two-tap word highlight mode** to send `glossary`, `style`, or `fix` notes back to Gemini. |
| **Private sharing without setup overhead** | Google Sign-In protected for you (Super Admin) plus up to **2 invited friends**—each with their own isolated bookshelf. |
| **Parallel AI run collisions** | Exclusive chapter leases (`lock_token`) and row-level database locks prevent background/retry tool runs from mixing chunks, polluting your glossary, or causing surprise conflicts. |

---

## How It Works

1. **Upload your book** — Drop an `.epub` or text-based `.pdf` (up to 40 MB) onto your shelf.
2. **Connect Gemini once** — Download the **Skill (.zip)** from Settings and add your private `/mcp` link as a Custom Connector in Gemini Web.
3. **Translate book-first, then chapter by chapter** — Gemini digests the whole book (`setup` stage) so you can approve the Burmese title, tone, and starter glossary before Chapter 1 begins.
4. **Read & refine anywhere** — Open finished chapters in the reader, switch to English original anytime, and tap any word range to leave a quick note for Gemini to polish or lock a term.

---

## Quick Start for Readers

1. Sign in at **[sar-oak-sin.vercel.app](https://sar-oak-sin.vercel.app)** with an authorized Google account (the owner in `ALLOWED_EMAILS`, or one of up to 2 friends invited from **Settings**).
2. Click **Upload Book** and upload an `.epub` or digital `.pdf` file (up to 40 MB).
3. Open **Settings → Connect Gemini Web** to:
   - Download the **Skill (.zip)** (`GET /api/skill/download`) and import it into Gemini Web.
   - Add `https://sar-oak-sin.vercel.app/mcp` as a Custom Connector and approve access (`/auth/consent`).
4. Click **Copy Prompt** on your new book so Gemini runs whole-book setup first, then translates Chapter 1 onward.
5. While reading, tap **Highlight** and tap two words (start → end) to save a `glossary`, `style`, or `fix` note—Gemini picks up open notes automatically on your next session.

### မြန်မာလို အတိုချုံး (For Burmese Readers)

1. [sar-oak-sin.vercel.app](https://sar-oak-sin.vercel.app) မှာ ခွင့်ပြုထားတဲ့ Google Account (Super Admin သို့မဟုတ် ဖိတ်ကြားခံသူ ၂ ဦးအထိ — စုစုပေါင်း ၃ ဦး) နဲ့ Sign in ဝင်ပြီး `.epub` သို့မဟုတ် digital `.pdf` စာအုပ် တင်ပါ (40 MB အထိ)။
2. **Settings → Connect Gemini Web** ထဲက **Skill (.zip)** ကို ဒေါင်းလုဒ်ဆွဲပြီး Gemini Web ထဲ Custom Skill အဖြစ် ထည့်ပါ၊ `/mcp` Connector လင့်ခ်ကိုလည်း ချိတ်ဆက်ခွင့်ပြုပါ။
3. စာအုပ်အသစ်တစ်အုပ် စတင်တဲ့အခါ **Copy Prompt** နဲ့ Gemini ကို စာအုပ်တစ်အုပ်လုံး အရင်လေ့လာခိုင်းပြီး မြန်မာခေါင်းစဉ်၊ စကားပြေပုံစံနဲ့ Glossary ညှိပြီးမှ အခန်း (၁) ကို စတင်ဘာသာပြန်ခိုင်းပါ။
4. စာဖတ်နေရင်း ဝေါဟာရ သို့မဟုတ် စာသားပြင်ချင်တာရှိရင် **Highlight Mode** နဲ့ စကားလုံး အစ–အဆုံး နှစ်ချက်တို့ထိပြီး (`glossary`, `style`, `fix`) မှတ်ချက်ချန်ထားနိုင်ပါတယ်။

---

## For Developers

### Stack

- **Framework:** Next.js 16 (App Router + Turbopack + `src/proxy.ts`), React 19, TypeScript 6, Tailwind CSS v4
- **Database:** Drizzle ORM over Neon Postgres (production) or embedded PGlite (`pglite://./var/pglite` locally / `memory://` in tests)
- **Storage & Auth:** S3-compatible / Neon Object Storage (or `./var/blobs` locally) + Neon Auth (OAuth 2.1 + JWKS Bearer verification for `/mcp`)
- **Quality & Guardrails:** Vitest, Node `--test`, `tsc`, ESLint, `knip`, `dependency-cruiser`, and Antigravity workspace hooks/rules

### Local Development

**Requirements:** Node.js 22+, `pnpm` 12+.

```bash
cp .env.example .env.local
pnpm install
pnpm db:migrate
pnpm dev
```

With `.env.example` defaults, the app runs against an embedded local database (`pglite://./var/pglite`), stores uploaded files under `./var/blobs`, and enables `DEV_AUTH_BYPASS=true` so you can test the UI without external OAuth.

> **Security guard:** [`src/lib/config.ts`](src/lib/config.ts) throws at startup if `DEV_AUTH_BYPASS=true` is ever combined with `VERCEL=1`, `VERCEL_ENV`, or an `https://` `PUBLIC_BASE_URL`.

### Environment Variables

| Variable | Required In | Purpose |
| --- | --- | --- |
| `PUBLIC_BASE_URL` | All | Canonical origin without trailing slash (e.g. `https://sar-oak-sin.vercel.app`) |
| `DATABASE_URL` | All | `pglite://./var/pglite` locally, or pooled Neon Postgres URL in prod |
| `DATABASE_URL_UNPOOLED` | Migrations | Direct unpooled Neon Postgres URL used by `pnpm db:migrate` |
| `NEON_AUTH_BASE_URL` | Prod / Auth | Managed Neon Auth base URL (`.../neondb/auth`) |
| `NEON_AUTH_COOKIE_SECRET` | Prod / Auth | >=32-char cookie signing secret (`SESSION_SECRET` alias supported) |
| `ALLOWED_EMAILS` | Prod / Auth | Super Admin Google email(s) permitted permanently & allowed to manage up to 2 friend invites |
| `MCP_CONNECTOR_NAME` | Optional | Connector label used for prompt helpers (default `SarOakSin`) |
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

### Architecture & Repository Map

```text
.
├── src/
│   ├── app/
│   │   ├── page.tsx                              # Bookshelf home (BookshelfGrid + Upload + Settings drawer)
│   │   ├── book/[bookId]/page.tsx                # Book overview, setup blueprint, chapters, glossary & notes
│   │   ├── read/[bookId]/[chapter]/page.tsx      # Burmese reader + two-tap word highlight notes, lightbox & Aa
│   │   ├── auth/{sign-in,consent}/page.tsx       # Neon Auth login (Invite-Only view) & MCP OAuth consent
│   │   ├── mcp/route.ts                          # Streamable HTTP MCP endpoint + CORS & Bearer auth
│   │   ├── .well-known/oauth-protected-resource/ # OAuth 2.0 Protected Resource metadata for Gemini Web
│   │   └── api/
│   │       ├── admin/members/**                  # Super Admin invite management API (max 2 friend slots)
│   │       ├── auth/{[...path],access}/route.ts  # Neon Auth handler & access status API
│   │       ├── books/**                          # Book CRUD, setup PATCH, notes, chapters, glossary & archive
│   │       ├── uploads/{presign,complete,local}/ # Direct/presigned EPUB & PDF upload pipeline
│   │       ├── assets/[bookId]/[filename]/       # Authorized chapter diagram/image streaming
│   │       ├── skill/download/route.ts           # Packages standalone sar-oak-sin-skill.zip
│   │       └── health/functions/route.ts         # Neon Function health proxy
│   ├── components/                               # Client UI ("use client"; decoupled from src/db via src/lib/types.ts)
│   ├── db/                                       # Drizzle schema, PGlite/Neon driver, repository & migrate.ts
│   ├── lib/
│   │   ├── auth/                                 # Unified Super Admin + DB invite checker, session & MCP JWT verifier
│   │   ├── burmese/                              # Cleaner, deterministic fluency QA gates, reading time
│   │   ├── epub/                                 # EPUB XML/HTML parser, image extractor & [[IMG:N]] chunker
│   │   ├── pdf/                                  # unpdf digital PDF extractor, diagram extractor & heading detector
│   │   ├── markdown.ts                           # remark + rehype-sanitize HTML renderer
│   │   ├── storage/                              # S3 presign/put/get, local blob store & quota accounting
│   │   ├── skill/archive.ts                      # Packages standalone skill/ into sar-oak-sin-skill.zip
│   │   ├── services/books.ts                     # Shared business logic + atomic chapter leases for REST & MCP
│   │   └── types.ts                              # Shared client-safe DTO & enum types
│   ├── mcp/tools.ts                              # 7 MCP tools registered via mcp-handler
│   └── proxy.ts                                  # Next.js 16 request proxy guarding /, /book/*, /read/*
├── skill/                                        # Standalone Gemini Web skill source & Burmese craft handbook
├── scripts/                                      # Repo hygiene check & Antigravity PreToolUse guard
├── docs/FIX_PLAN.md                              # Tracked P0-P2 engineering checklist
├── .agents/                                      # Antigravity workspace rules & PreToolUse hooks config
├── infra/functions/opscheck.ts                   # Neon edge/function health & DB probe
├── drizzle/                                      # SQL migrations generated by drizzle-kit
├── public/                                       # Self-hosted Noto Sans Myanmar fonts, icons, manifest & sw.js
├── tests/                                        # Vitest unit/integration suite + node:test opscheck suite
└── legacy/antigravity-gdocs/                     # Archived v2.1 prototype (read-only historical reference)
```

### Database Schema (`src/db/schema.ts`)

1. `books` — metadata, `format` (`epub` | `pdf`), `register` (`modern` | `literary`), `book_summary_my`, `style_guide_my`, `setup_completed`, `status` (`inbox` | `reading` | `archived`), chapter counts, source size, owner email.
2. `chapters` — per-chapter English & Burmese titles, EPUB locator or PDF `start_page`/`end_page`, chunk count, stitched `source_md` / `translated_md`, `recap_my`, `takeaways_json` (`jsonb`), `last_read_scroll_pct`.
3. `chunks` — ordered translation packets with `source_md`, `translated_md`, `fluency_score`, `qa_report_json` (`jsonb`, also tracking active chapter leases), and `status` (`pending` | `needs_polish` | `verified`).
4. `glossary_terms` — per-book unique `(book_id, lower(en_term))` -> `my_term`, tagged by `kind` (`concept` | `person` | `place` | `other`).
5. `assets` — extracted chapter diagrams/images mapped to `assets/<filename>` in chapter Markdown.
6. `pending_uploads` — short-lived upload tokens binding owner email, format, and expected size before ingestion.
7. `reader_notes` — reader feedback notes (`glossary` | `style` | `fix`) surfaced to Gemini until marked `applied`.
8. `invited_members` — up to `MAX_INVITED_MEMBERS` (2) friend Google emails invited by the Super Admin.

### MCP Server Contract (`/mcp`)

All MCP requests require a valid OAuth Bearer token verified via Neon Auth JWKS ([`src/lib/auth/mcp-verifier.ts`](src/lib/auth/mcp-verifier.ts)) for either a Super Admin email (`ALLOWED_EMAILS`) or an active DB-invited friend email (`invited_members`).

Stateful write tools declare `idempotentHint: false` and serialize chapter operations with Postgres `FOR UPDATE` row locks + exclusive `lockToken` leases to block concurrent shadow/retry writes before any glossary or chunk mutation occurs.

| Tool | Key Inputs | Purpose |
| --- | --- | --- |
| `shelf_status` | `status_filter?` | Lists books on shelf, setup readiness, open reader note counts, and storage quota |
| `start_book` | `book_id`, `mode?`, `register?`, `title_my?`, `book_summary_my?`, `style_guide_my?`, `starter_glossary?`, `skip_chapters?` | Digests full book outline (`digest`), configures blueprint (`configure`), or inspects status |
| `get_chunk_packet` | `book_id`, `chapter_index`, `chunk_index?`, `chunk_word_target?`, `lock_token?` | Acquires/refreshes chapter lease (`lockToken`) and returns ~1500w chunk with `[[IMG:N]]` markers, `bookContext`, `activeGlossary`, `suggestedNewTerms` & `openReaderNotes` |
| `save_and_verify_chunk` | `book_id`, `chapter_index`, `chunk_index`, `burmese_md`, `lock_token?`, `new_glossary_terms?`, `resolve_notes?`, `reopen?`, `include_next_packet?`, `finish?` | Rebinds `[[IMG:N]]`, runs deterministic QA gates, resolves notes, guards against shadow overwrites (`409 chapter_locked` / `chunk_already_verified`), and optionally finishes chapter in 1 step |
| `finish_chapter` | `book_id`, `chapter_index`, `title_my`, `recap_my`, `takeaways_my`, `lock_token?`, `resolve_notes?` | Ensures all chunks are verified, stitches chapter Markdown, clears chapter lease, returns `readerUrl` |
| `skip_chapter` | `book_id`, `chapter_index`, `title_my?`, `recap_my?`, `takeaways_my?` | Marks front matter or optional chapters `skipped` with crisp defaults |
| `manage_glossary` | `book_id`, `action`, `terms?`, `style_guide_my?`, `resolve_notes?` | Edits per-book `English -> Burmese` glossary terms (`kind`), `style_guide_my`, and resolves reader notes |

### Verification & Architectural Guardrails

CI ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) and pre-push checks run the unified verification gate plus the production build:

```bash
pnpm verify && pnpm build
```

`pnpm verify` executes: `typecheck` -> `lint` -> `check:dead` (`knip`) -> `check:arch` (`depcruise`) -> `check:hygiene` -> `test` (`vitest`) -> `test:opscheck` (`node --test`).

Architectural invariants enforced mechanically:

- **Proxy auth boundary:** Route protection lives in [`src/proxy.ts`](src/proxy.ts) backed by `@neon/auth`. API routes, `/api/skill/download`, and `/mcp` independently enforce session/JWT identity via [`src/lib/auth/access.ts`](src/lib/auth/access.ts).
- **UI decoupling:** Client components under `src/components/` import shared types only from [`src/lib/types.ts`](src/lib/types.ts) and never touch `src/db/`, `src/mcp/`, or server modules (enforced by [`dependency-cruiser`](.dependency-cruiser.cjs)).
- **Skill ZIP tracing:** `/api/skill/download` packages `./skill/` verbatim via [`src/lib/skill/archive.ts`](src/lib/skill/archive.ts) and depends on `outputFileTracingIncludes` in [`next.config.ts`](next.config.ts).
- **Deterministic translation QA:** [`src/lib/burmese/fluency.ts`](src/lib/burmese/fluency.ts) validates register particles, spacing, completeness ratio, untranslated English blocks (`V8`), glossary matches, fenced code preservation, and `./assets/...` image links before marking chunks `verified`.
- **Safe Markdown rendering:** Chapter and recap HTML always passes through `remark` + `rehype-sanitize` in [`src/lib/markdown.ts`](src/lib/markdown.ts).

---

## Legacy Prototype

The original v2.1 local Antigravity + Google Docs + Python (`ebooklib`, `gdocs`, `gdrive`) prototype is preserved under [`legacy/antigravity-gdocs/`](legacy/antigravity-gdocs/README.md) (read-only) and tagged in Git as `v2.1-antigravity-legacy` (branch `legacy/antigravity-gdocs`, commit `1d8c20b`).
