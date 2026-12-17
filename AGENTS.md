# AGENTS.md — Sar Oak Sin Repository Map

## Verification Gate

Run the single verification command before completing any task:

```bash
pnpm verify
```

Before pushing or opening a PR, also verify the production build:

```bash
pnpm verify && pnpm build
```

`pnpm verify` executes: `typecheck` -> `lint` -> `check:dead` (`knip`) -> `check:arch` (`depcruise`) -> `check:hygiene` -> `test` (`vitest`) -> `test:opscheck`.

## Folder Map

- `src/app/` — Next.js 16 App Router pages, API route handlers, `/mcp`, and `.well-known` OAuth metadata routes.
- `src/components/` — Client UI components (`"use client"`); must stay decoupled from runtime `src/db/` and server modules.
- `src/lib/` — Domain services (`services/books.ts`), auth (`auth/`), Burmese fluency/cleaner (`burmese/`), EPUB/PDF parsers, storage, markdown sanitizer (`markdown.ts`), and skill zip builder (`skill/archive.ts`).
- `src/db/` — Drizzle schema (`schema.ts`), DB handle (`index.ts`), queries (`repository.ts`), and runner (`migrate.ts`).
- `src/mcp/` — 7 MCP tool registrations (`tools.ts`), routed exclusively through `src/lib/services/books.ts`.
- `src/proxy.ts` — Next.js 16 route protection proxy.
- `tests/` — Canonical test suite (`*.test.ts` for Vitest + `tests/test_opscheck.mjs` for `node --test`).
- `skill/` — Standalone Gemini Web skill (`SKILL.md` + `references/burmese-craft.md`).
- `docs/` — Engineering tracking documents (`FIX_PLAN.md`).
- `scripts/` — Repo hygiene (`check-repo-hygiene.mjs`) and Antigravity `PreToolUse` guard (`antigravity-pretool-guard.mjs`).
- `infra/` — Off-path Neon opscheck function (`functions/opscheck.ts`).
- `legacy/` — Read-only archived v1 (`legacy/antigravity-gdocs/`).

## Hard Rules

1. **Edit-First Tests:** Always extend existing `tests/*.test.ts` 1-to-1. Never create `*-fix.test.ts`, `*.spec.*`, or tests outside `tests/`.
2. **Mandatory Cleanup:** Delete replaced files, exports, and types immediately. Never leave `debug-*`, `tmp-*`, or `*.bak` files; remove `.scratch/` before finishing.
3. **Read-Only Archive:** Never edit `legacy/antigravity-gdocs/` or import anything from `legacy/`.
4. **Protected Env Files:** Never create or edit `.env` or `.env.*` (only `.env.example`).
5. **One Issue = One Atomic Branch/Diff:** Keep each fix scoped to one tracked item in `docs/FIX_PLAN.md` with green `pnpm verify`.

## Core Architectural Invariants

- **Next.js 16 Auth Proxy:** Route protection uses `src/proxy.ts` (never add a competing `middleware.ts`), while API handlers, `src/app/api/skill/download/route.ts`, and `src/app/mcp/route.ts` independently enforce session/JWT identity via `src/lib/auth/access.ts` (`ALLOWED_EMAILS` Super Admin + up to `MAX_INVITED_MEMBERS` DB-invited accounts).
- **Single-Source Business Logic:** Keep bookshelf, chapter, chunk, glossary, and asset workflows in `src/lib/services/books.ts` + `src/db/repository.ts` so REST endpoints and `src/mcp/tools.ts` stay consistent.
- **Skill Packaging:** Keep `skill/` aligned with `outputFileTracingIncludes` in `next.config.ts` and `src/lib/skill/archive.ts`.
- **Burmese QA & XSS Invariants:** Preserve deterministic checks in `src/lib/burmese/fluency.ts` and sanitize all rendered Markdown via `src/lib/markdown.ts` (`rehype-sanitize`).

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
