# Compatibility

What each plugin version was written and checked against. A declared or checked version is not a supported one: support comes only from a native receipt (`support-matrix.json`).

# 0.2.1

- **Claude Code, declared types:** 2.1.337 (`host-contract-v1.json` `r0`).
- **Claude Code, CI static validation:** 2.1.337 (`CLAUDE_CODE_VERSION` in `.github/workflows/ci.yml`).
- **Claude Code, natively qualified:** terminal on 2.1.335, 2.1.336 and 2.1.337 (`receipts/terminal.md`); VS Code failed on 2.1.337 (`receipts/vscode.md`); desktop and mobile not run.
- **Claude Code, minimum supported:** UNKNOWN until a native receipt with boundary evidence.
- **ahub CLI contract:** `companion-cli-v1`, copied from ahub 0.52.0 (`contract/SOURCE.md`).
- **ahub range:** 0.37.0 or later, the contract's `since`. An older hub reads as `unavailable_version`. Fields added after 0.37.0 are optional: an older hub that lacks them reads as before.

# 0.2.0

- **Claude Code, declared types:** 2.1.337 (`host-contract-v1.json` `r0`).
- **Claude Code, CI static validation:** 2.1.337 (`CLAUDE_CODE_VERSION` in `.github/workflows/ci.yml`).
- **Claude Code, natively qualified:** terminal on 2.1.337 (`receipts/terminal.md`); desktop, VS Code and mobile not run.
- **Claude Code, minimum supported:** UNKNOWN until a native receipt with boundary evidence.
- **ahub CLI contract:** `companion-cli-v1`, copied from ahub 0.52.0 (`contract/SOURCE.md`).
- **ahub range:** 0.37.0 or later, the contract's `since`. An older hub reads as `unavailable_version`. Fields added after 0.37.0 are optional: an older hub that lacks them reads as before.

# 0.1.0

- **Claude Code, declared types:** 2.1.319.
- **Claude Code, CI static validation:** 2.1.322.
- **Claude Code, minimum supported:** UNKNOWN.
- **ahub CLI contract:** `companion-cli-v1`, copied from agent-hub PR #1388 (byte-equal to ahub 0.37.0).
- **ahub range:** 0.37.0 or later.
