# Changelog

## Unreleased

- `receipts/terminal.md` also PASSED on Claude Code 2.1.336 and 2.1.335 at the 0.2.1 head, installed from this repository's marketplace entry, so `nativeSupportedVersions` lists 2.1.335, 2.1.336 and 2.1.337 and the marketplace install is qualified; the minimum stays unknown (#37).
- `receipts/vscode.md` FAILED on Claude Code 2.1.337: the status line keeps a stale reading and the pane hotkeys were not observed; the other legs worked. VS Code stays unsupported (#37).
- `receipts/desktop.md` records a desktop attempt that never reached a session; desktop and mobile stay not run (#37).

## 0.2.1

New in 0.2.1: `/hub doctor` links to the published support matrix, and CI publishes GitHub release notes from the tagged changelog. The terminal stays natively qualified on Claude Code 2.1.337: its receipt was run again at the 0.2.1 candidate.

- `receipts/terminal.md` PASSED on Claude Code 2.1.337 at the 0.2.1 candidate head (scratch hub on ahub 0.57.0), and the marketplace entry pins that commit.

- CI publishes the GitHub release page from the tagged version's changelog after the tag checks pass (#38).

- `/hub doctor` links to the published support matrix so users can find native qualification records newer than their pinned install (#34).

## 0.2.0

New in 0.2.0: the terminal is natively qualified on Claude Code 2.1.337 (`receipts/terminal.md`); the pane groups peers by what needs you and takes `r` and `h` keys; `/hub doctor` and `/hub help`; opt-in status line, attention notifications and hub call rows; context occupancy per peer; host types re-pinned to Claude Code 2.1.337 and the CLI contract re-copied from ahub 0.52.0.

- `receipts/terminal.md` PASSED on Claude Code 2.1.337 at the 0.2.0 candidate head, and `support-matrix.json` promotes the terminal to supported; the top-level `verdict` reads `per_surface`.
- The pane is titled `agent-hub` (was `agent-hub (fixture only)`) and `/hub doctor` points to `support-matrix.json` for native qualification, so neither goes stale when a surface is qualified.
- A missing `ahub` executable (or a missing `ahubPath` target) now reads as not found on the real host, which rejects with the cause only in its message; it read as unknown, so `/hub doctor` gave the generic refresh advice instead of the missing-CLI or `ahubPath` fix (#30).
- Receipt legs follow the #4 R5 terminal dry run on Claude Code 2.1.337: compact hub rows are no longer a terminal leg (the terminal collapses MCP calls, so they are not drawn; README Known limitations says so) and stay a leg elsewhere; `doctor` requires only the outcomes the dry run produced; the notifications leg claims the send to the host, not its display, and cancel is covered by fixtures only.
- Hub call rows: the stored row type declares `toUnlisted`; the README says that returned is Claude Code's result, not the hub's verdict, and that an interrupted call can show as error (#20).
- A peer without `attached` reads as attached, as the CLI contract emits the field only as `false`; it read as unknown and added a gap before (#19).
- The README now starts with what the companion does, how to install it, what it needs, how to use it, what it reads and keeps, troubleshooting, uninstall and known limitations; the design history, measurements and receipt ledgers moved unchanged to `docs/design.md`. The manifest gained `author`, `homepage`, `repository`, `keywords` and a description of what it does; added `RELEASE.md` (#4 R1). No behaviour change.
- Optional hub call rows (`userConfig.activityRows`, default `off`): with `on`, the pane lists this session's own hub tool calls (main loop only) by tool name, task id, requested verdict and recipient ids, never content; consecutive equal finished calls fold with `+N`, running calls are never pushed out and take at most half of 12 rows, and an error count stands in the pane header until your next prompt. Cleared on `/clear` and session end; no timer, no extra read (#9).
- Added opt-in hub status and attention notifications, and an optional absolute executable path for sessions with a different PATH (#4 R4).
- A peer without `needsReview` reads as 0 held deliveries, as the CLI contract omits the field when zero; it read as unknown before.
- `PRINCIPLES.md` names a test for each promise (`test/principles.test.ts` fails on a missing one); `surface.txt` lists every hook, call, state key and process, checked against `hooks/` (`test/surface.test.ts`); `test/cost.test.ts` prints the module's own cost against budgets (#10).

- The pane groups peers by what they need: needs you (held deliveries, budget pause, a pending permission) first, then working, idle, paused, offline, unknown, each with a glyph. The header shows the hub version, state and reading age; each failure state puts its fix on its own line; offline and a missing executable add a short onboarding (#4 R2, R3).
- Pane keys while it has focus: `r` refresh (one bounded read), `h` help; the pane shows the console command as a row (never logged; `/hub console` prints it). `/hub` says why an opened pane is not shown.
- `/hub doctor` (one bounded read at most, your own command only) and `/hub help`.
- A hub older than agent-hub 0.37.0 (the contract's `since`) now reads as `unavailable_version` (#4 D5).

- The pane shows each peer's context occupancy from ahub 0.40.0's fresh reading: `ctx N%` (rounded), with `!` from a fraction of 0.70 and `!!` from 0.90; nothing for a stale, unknown or absent reading (#8).

- Re-pinned the declared host types to Claude Code 2.1.337 and CI's static validation to the 2.1.337 CLI; `tsc` over the 2.1.337 declaration reports no error (#4 R0). No behaviour change.
- Re-copied `contract/companion-cli-v1.json` from ahub 0.52.0: optional `peers.<id>.context` and `peers.<id>.detached` fields added upstream, nothing removed (#8 T1).
- Added `COMPATIBILITY.md`.
- Tracked the agent-hub project config (`.agenthub/config.json`, `routing.toml`, `sdlc.toml`); runtime state stays ignored.

## 0.1.0

- Brought up from `integrations/claude-code/` of STAIxBWLB/agent-hub at commit `16b8251657a2196a472aa3c578450489286637d7` (STAIxBWLB/agent-hub#1387, T3). No behaviour change.
- Added `.claude-plugin/marketplace.json` listing this one plugin (`agent-hub-companion`). The install path through it is not qualified: the support matrix stays `fixture_only` and all four receipts stay NOT RUN.
- Added `contract/companion-cli-v1.json` (copied from agent-hub PR #1388 head `0c427dd06a600fb0003977a8bde75bec097eb3e9`, ahub 0.37.0 unreleased; see `contract/SOURCE.md`) and `test/companion-cli-contract.test.ts`.
- The two `needs` producer cases, the `pausedNote` producer case (they read agent-hub's `src/`) and the agent-hub marketplace check stay in agent-hub; the attention fixture writes the `paused` value out literally.
- Added CI: `bun test`, then a static `claude plugin validate .` with a pinned CLI, and a tag check against the plugin version.

