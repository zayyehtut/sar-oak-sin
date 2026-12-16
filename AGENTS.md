<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## Sar Oak Sin Repository Conventions

- **Next.js 16 Auth Proxy:** Route protection uses `src/proxy.ts` (never add a competing `middleware.ts`), while API handlers, `src/app/api/skill/download/route.ts`, and `src/app/mcp/route.ts` independently enforce session/JWT identity against `ALLOWED_EMAILS`.
- **Single-Source Business Logic:** Put bookshelf, chapter, chunk, glossary, and asset workflows in `src/lib/services/books.ts` + `src/db/repository.ts` so REST endpoints and the 7 MCP tools in `src/mcp/tools.ts` stay consistent.
- **Skill Packaging & Craft Sync:** Keep `skill/references/burmese-craft.md` byte-identical to `legacy/antigravity-gdocs/references/burmese-craft.md` (`cmp -s` is enforced in CI). If you move or add files under `skill/`, keep `outputFileTracingIncludes` in `next.config.ts` and `src/lib/skill/archive.ts` aligned.
- **Burmese QA & XSS Invariants:** Preserve deterministic checks in `src/lib/burmese/fluency.ts` (register consistency, glossary lock, code blocks, `./assets/...` tags) and sanitize all rendered Markdown through `src/lib/markdown.ts` (`rehype-sanitize`).
- **Legacy Boundary:** `legacy/antigravity-gdocs/` is an archived reference copy excluded from ESLint (`eslint.config.mjs`). Do not reintroduce local Python or Google Docs runtime dependencies into the Next.js app.
- **Required Pre-Push Verification:**
  ```bash
  pnpm typecheck && pnpm lint && pnpm test && pnpm test:opscheck && pnpm build && cmp -s skill/references/burmese-craft.md legacy/antigravity-gdocs/references/burmese-craft.md
  ```

