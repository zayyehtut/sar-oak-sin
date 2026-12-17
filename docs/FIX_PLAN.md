# Sar Oak Sin — Fix Plan

Track upcoming application fixes and baseline harness cleanups here.
**Workflow rule:** One Issue = One Atomic Branch/Diff, verified end-to-end with `pnpm verify` (and `pnpm build` before pushing).

---

## P0 — Critical (Security, Auth, Data Loss, Broken Core Flows)

- [x] **Duplicate Background MCP Runs (`409` races & mixed chunks):** Added Postgres `FOR UPDATE` chapter row locking and a token-bound `_chapterLease` across `get_chunk_packet`, `save_and_verify_chunk`, and `finish_chapter`, moved fluency evaluation and glossary merging ahead of DB writes so rejected shadow runs write zero glossary/chunk rows, added `chunk_already_verified` anti-overwrite protection, marked stateful MCP tools `idempotentHint: false`, and documented `lock_token` + stop-on-409 in `skill/SKILL.md`.

## P1 — High (Reliability, Boundaries, User-Facing Bugs)

- [x] **Boundary Cleanup (`depcruise` warnings):** Extracted shared client-safe DTO and enum types into `src/lib/types.ts` across all 6 UI components and promoted `no-components-import-db-or-server` to `error` (`depcruise`: 0 errors, 0 warnings).

## P2 — Medium / Cleanup (Dead Exports, Ergonomics, Polish)

- [x] **Dead Code & Export Cleanup (`knip` baseline):** Deleted 7 completely unreferenced symbols (`resetDbCache`, `BookCompletedStats`, `resetConfigCache`, `ASSET_FILENAME_RE`, `resetBlobStoreCache`, `ReaderNoteType`, `ReaderNoteStatus`) and removed `export` from 19 file-internal symbols so `pnpm check:dead` and `pnpm verify` pass 100% green.

---

## Verification Checklist Per Fix

1. Extend the matching canonical test in `tests/*.test.ts` (never create `*-fix.test.ts`).
2. Confirm zero stray files and clean boundaries via `pnpm verify`.
3. Confirm production compilation via `pnpm build`.
4. Mark the item `[x]` above with the PR/commit reference in the same atomic diff.
