---
trigger: always_on
description: "Sar Oak Sin non-negotiable hygiene, protected-path, test, and verification guardrails."
---

# Sar Oak Sin Project Guardrails

1. **Verification Gate:** Run `pnpm verify` before concluding any code change (and `pnpm build` before pushing). Never claim checks pass without direct command output.
2. **Protected Paths:** Never create or edit `.env` / `.env.*` (only `.env.example`), never modify `legacy/antigravity-gdocs/`, and never add `middleware.ts` or `src/middleware.ts` (route protection uses `src/proxy.ts`).
3. **Edit-First Canonical Tests:** All tests live under `tests/` (`*.test.ts` or `tests/test_opscheck.mjs`). Extend existing 1-to-1 test files; never create `*-fix.test.ts`, `*.spec.*`, or test files in root or `src/`.
4. **Zero Sprawl & Mandatory Cleanup:** Never leave `debug-*`, `tmp-*`, or `*.bak` files behind. Use `.scratch/` (gitignored) only if temporary scratch space is unavoidable and delete it before finishing. Remove replaced files/exports immediately.
5. **Architectural Boundaries:**
   - `src/components/` and client helpers must never runtime-import `src/db/`, `src/mcp/`, or server-only `src/lib/` modules.
   - `src/mcp/tools.ts` must route through `src/lib/services/books.ts` rather than querying `src/db/` directly.
   - Never import `legacy/` from active code, tests, scripts, or infra.
   - Preserve Burmese fluency checks (`src/lib/burmese/fluency.ts`), `rehype-sanitize` markdown rendering (`src/lib/markdown.ts`), and `skill/` packaging alignment (`next.config.ts` + `src/lib/skill/archive.ts`).
