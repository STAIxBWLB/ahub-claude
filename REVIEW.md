# Review instructions

Read by the required AREV reviewer (Claude Code, Codex, or Kimi Code), additional review passes, and human reviewers alike.

# Passes

Run these passes and tag every finding with its pass:

- **Bugs:** logic errors, broken edge cases, regressions. A new or changed error, refusal or failure sentence a person sees names the cause and the next step (the command, setting or action that fixes it). A sentence missing either is a finding; Important when it is the only signal of a blocked action, otherwise a nit.
- **Security:** injection (the bound root is an opaque value with spaces and shell metacharacters), secrets or PII in state, logs or diffs.
- **Compliance:** the change matches its issue spec. Workflow changes (`.github/workflows/`) keep a timeout and one build per commit.
- **Instruction prose** (AGENTS.md, REVIEW.md): would "do Y" alone keep the force of each "do not X"? Does a new directive name the failure it prevents? Nits unless behaviour changes.

# Repo focus

- **Read-only hub access.** The opt-in status summary and native notifications consume the existing display projection. Notification text excludes the project folder, and the companion requests cancellation on session clear or exit. Only the person's own `/hub` command (origin `composer`) has slash-command effects; every other origin gets the same text with no host call (`hooks/register.tsx:58`). The module never rewrites what the model reads: no `session.receive` or `prompt.compose` hook (`test/claude-code-companion-model-input.test.ts:116`), and hooked tool and turn results are returned untouched.
- **One bounded read.** The only process is `ahub --project <root> status --json` with the bound root as working directory and fixed timeout and byte limits (`hooks/controller.ts:53`); no `board`, `projects`, shell or timer. Every command the module runs or types is a listed argv form in `contract/companion-cli-v1.json`, checked by `test/companion-cli-contract.test.ts`.
- **Closed projection, nothing kept.** Only listed status fields are copied, ids and counts never free text; the closed projection, compact-row IDs and signal bookkeeping stay in per-session `$.state`. Check that the bookkeeping contains only sent keys and a status visibility flag.
- **No support claim without a receipt.** A surface is `supported` only with its own completed native receipt for the exact version and head (`test/claude-code-companion-support.test.ts:25`). Fixtures, static validation and declared types never raise a verdict.

# Findings

Each finding carries its pass, severity, evidence (`file:line` or a reproduction), and provenance: introduced by this change, pre-existing, or indeterminate. Pre-existing findings go to a follow-up issue instead of widening the change. Report what was reviewed and what was not reached.

# Re-review

Hand the reviewer the diff, the spec and this file, and let it read the rest of the repository (AGENTS.md included). Do not hand it fix-status claims, earlier dispositions or do-not-reflag notes. Judge recurrence by the violated invariant, not by wording.

# What Important means here

Reserve Important for findings that break behaviour, leak data, widen what the companion reads or does, or claim support without a receipt. Style and naming are nits.

# Cap the nits

Report at most 5 nits per review; summarize the rest as a count.

# Do not report

- Generated paths: none.
- Anything CI already enforces: `bun test`, `claude plugin validate .` on the pinned CLI, and the tag/version match.

# Feedback into AGENTS.md

When the same finding appears twice, the correction goes into `AGENTS.md` in the same PR.

---

Findings require evidence-based disposition.
