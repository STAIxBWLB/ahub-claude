# Releasing

A release is one tested commit, tagged, and served to users exactly. The candidate is tested before it reaches `main`, and a commit cannot hold its own receipts, so the receipts are recorded afterwards, naming it, in the same PR that pins the marketplace to it.

**What users receive.** Until the first release, `.claude-plugin/marketplace.json` lists the repository root (`"source": "./"`), so an install gets `main`'s current head, which is fixture only. From the first release on, the entry is pinned: `{ "source": "github", "repo": "STAIxBWLB/ahub-claude", "ref": "v<version>", "sha": "<release commit>" }`. Commits on `main` then reach nobody until the next release moves the pin.

1. **Candidate PR.** Bump `.claude-plugin/plugin.json` `version`, rename `## Unreleased` in `CHANGELOG.md` to `## <version>` with a "New in <version>" summary, and add the version's row to `COMPATIBILITY.md`. `bun test`, `claude plugin validate .`, CI and review pass. Do not merge it yet: its head is the **release commit**, and no new commit is pushed to it from here on (a fix means a new candidate head and starting again).
2. **Native receipts on the release commit** (the person's): from a checkout of that exact commit, with nothing edited, run each surface's receipt in `receipts/` that the release claims. Record the surface, platform, Claude Code version, the release commit's SHA, date and evidence. A minimum Claude Code version needs version-boundary evidence, not one working version. If a receipt fails, nothing is released.
3. **Tag** the release commit with the person's consent: `git tag v<version> <release commit> && git push origin v<version>`. The tag keeps the commit after the candidate PR is squash-merged. CI's tag job fails if the tag differs from `plugin.json` `version`.
4. **Records and pin PR**, on `main`, changing only `receipts/`, `support-matrix.json`, `test/claude-code-companion-support.test.ts` and `.claude-plugin/marketplace.json`:
   - record the completed receipts and the matrix change, each naming the release commit;
   - in the support test, change only the expectations of the current state (no surface supported, every receipt NOT RUN, marketplace install not qualified) to the recorded state; its rejection tests for missing, placeholder, NOT RUN or other-surface receipts stay as they are, so CI still refuses any promotion without a completed receipt;
   - pin the marketplace entry to `v<version>` and the release commit's SHA.
   Merging it is the publication and needs the person's consent. The pin serves the release commit's tree, whatever `main` holds.
5. **Merge the candidate PR** after the pin, so `main` carries the released version. Installed copies pick up the release on their next marketplace update.
