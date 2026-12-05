# Releasing

The marketplace entry pins a `url` source to the commit the terminal receipt qualified, so an install gets that exact commit, not `main`'s head; `test/claude-code-companion-support.test.ts` keeps the pin equal to the qualified head. The receipt cannot name the commit that records it, so a release has two commits: the qualified one, and the release commit that adds the receipt, the matrix promotion, the pin and their docs (no change under `hooks/` or to `plugin.json`). The tag goes on the release commit.

1. **Version and changelog.** Set `.claude-plugin/plugin.json` and `package.json` `version` (`v0.1.0` was tagged on the fixture-only bring-up, so the first qualified release is `0.2.0`) and move `## Unreleased` in `CHANGELOG.md` under that version with a "New in <version>" summary; add the version's row to `COMPATIBILITY.md`.
2. **Receipts at the release head** (the person's): every leg the surface's receipt file lists, on the exact commit users will receive. `support-matrix.json` changes only from a completed receipt; `test/claude-code-companion-support.test.ts` rejects any other promotion.
3. **Tag** `v<version>` on that commit with the person's consent. CI's tag job fails if the tag differs from `plugin.json` `version`.
