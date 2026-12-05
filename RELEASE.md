# Releasing

A release is a version bump on `main`, native receipts at that head, and a tag the person makes. Agents prepare the first two steps in a PR; the receipts and the tag are the person's.

1. **Bump the version** in a PR: `.claude-plugin/plugin.json` `version`, and in `CHANGELOG.md` rename `## Unreleased` to `## <version>` with a "New in <version>" summary of what a user notices. Add the version's row to `COMPATIBILITY.md` (declared Claude Code, CI static validation, minimum Claude Code, contract copy, ahub range).
2. **Checks at the release head**: `bun test` and `claude plugin validate .` pass, CI is green, and the PR passes review.
3. **Native receipts at that exact head** (the person's): run each surface's receipt in `receipts/` that the release claims, record the surface, platform, Claude Code version, head, date and evidence, and only then change `support-matrix.json`. A surface without its own completed receipt stays as it is; `test/claude-code-companion-support.test.ts` rejects any other promotion. A minimum Claude Code version needs version-boundary evidence, not one working version.
4. **Tag** `v<version>` on that head, only with the person's consent: `git tag v<version> <head> && git push origin v<version>`. CI's tag job fails if the tag differs from `plugin.json` `version`.
5. Users pick up the release by updating the marketplace (`/plugin`); the install line in the README does not change.
