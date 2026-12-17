# Sar Oak Sin — Fix Plan

Track upcoming application fixes and baseline harness cleanups here.
**Workflow rule:** One Issue = One Atomic Branch/Diff, verified end-to-end with `pnpm verify` (and `pnpm build` before pushing).

---

## P0 — Critical (Security, Auth, Data Loss, Broken Core Flows)

- [ ] _(Add P0 items here before starting application bug fixes)_

## P1 — High (Reliability, Boundaries, User-Facing Bugs)

- [ ] **Boundary Cleanup (`depcruise` warnings):** Extract shared client-safe DTO types so the 6 UI components (`BookCover`, `UploadBookModal`, `BookDetailClient`, `ReaderClient`, `BookshelfGrid`, `StorageDrawer`) stop using `import type` from `src/db/*`, `src/lib/services/*`, and `src/lib/storage/*` (currently 10 `no-components-type-import-db-or-server` warnings), then promote the rule from `warn` to `error`.

## P2 — Medium / Cleanup (Dead Exports, Ergonomics, Polish)

- [x] **Dead Code & Export Cleanup (`knip` baseline):** Deleted 7 completely unreferenced symbols (`resetDbCache`, `BookCompletedStats`, `resetConfigCache`, `ASSET_FILENAME_RE`, `resetBlobStoreCache`, `ReaderNoteType`, `ReaderNoteStatus`) and removed `export` from 19 file-internal symbols so `pnpm check:dead` and `pnpm verify` pass 100% green.

---

## Verification Checklist Per Fix

1. Extend the matching canonical test in `tests/*.test.ts` (never create `*-fix.test.ts`).
2. Confirm zero stray files and clean boundaries via `pnpm verify`.
3. Confirm production compilation via `pnpm build`.
4. Mark the item `[x]` above with the PR/commit reference in the same atomic diff.
