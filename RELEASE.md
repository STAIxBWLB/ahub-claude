# Releasing

The marketplace entry lists the repository root, so an install gets `main`'s current head; a tag marks the commit a release qualified. 0.2.0 followed these steps in #4 R5: the receipt names the candidate head, and the release commit adds only the receipt, the matrix promotion and their docs on top of it (no change under `hooks/` or to `plugin.json`).

1. **Version and changelog.** Set `.claude-plugin/plugin.json` and `package.json` `version` (`v0.1.0` was tagged on the fixture-only bring-up, so the first qualified release is `0.2.0`) and move `## Unreleased` in `CHANGELOG.md` under that version with a "New in <version>" summary; add the version's row to `COMPATIBILITY.md`.
2. **Receipts at the release head** (the person's): every leg the surface's receipt file lists, on the exact commit users will receive. `support-matrix.json` changes only from a completed receipt; `test/claude-code-companion-support.test.ts` rejects any other promotion.
3. **Tag** `v<version>` on that commit with the person's consent. CI's tag job fails if the tag differs from `plugin.json` `version`.
