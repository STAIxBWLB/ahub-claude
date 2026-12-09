# agent-hub companion for Claude Code

See what your agent-hub peers need without leaving Claude Code: a read-only pane, an attention line above the prompt and a `/hub doctor` check.

[![CI](https://github.com/STAIxBWLB/ahub-claude/actions/workflows/ci.yml/badge.svg)](https://github.com/STAIxBWLB/ahub-claude/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![Claude Code 2.1.337 declared](https://img.shields.io/badge/Claude%20Code-2.1.337%20declared-orange.svg)](COMPATIBILITY.md)

**Support status: terminal qualified on Claude Code 2.1.335, 2.1.336 and 2.1.337.** A native receipt ([receipts/terminal.md](receipts/terminal.md)) passed every terminal leg in real sessions on each of those versions at the commit this repository's marketplace entry installs; on 2.1.336 and 2.1.335 the companion was installed from that entry. VS Code is not supported ([receipts/vscode.md](receipts/vscode.md) failed), desktop and mobile have no completed receipt, and the minimum Claude Code version is not known. See the [latest qualification record](https://github.com/STAIxBWLB/ahub-claude/blob/main/support-matrix.json). Before relying on a receipt, match its source commit to your installed copy and confirm its surface and Claude Code version match your session. Try it in one session first.

# Install

At the prompt of a Claude Code terminal session:

```text
/plugin install agent-hub-companion --marketplace STAIxBWLB/ahub-claude
```

Answer `y` to add the marketplace, then choose a scope. From a shell:

```sh
claude plugin install agent-hub-companion --marketplace STAIxBWLB/ahub-claude
```

In the desktop app, add the marketplace `STAIxBWLB/ahub-claude` from the plugin settings and install `agent-hub-companion`.

To try it in one session without installing, clone this repository and start Claude Code with it:

```sh
git clone https://github.com/STAIxBWLB/ahub-claude
claude --plugin-dir ./ahub-claude
```

Installed from the session's prompt, the plugin is usually active at once; if Claude Code keeps it pending (to avoid invalidating the prompt cache), run `/reload-plugins --force` or start a new session. Installed from a shell while Claude Code is open, it is active in a new session (or after reloading plugins in the open one). It has no build step and no dependencies. It is separate from agent-hub's own channel plugin, which you do not need for the companion and which keeps working without it.

# Requirements

- **Claude Code** with the plugin (mod) API. The declared types are 2.1.337; the minimum version is not known yet ([COMPATIBILITY.md](COMPATIBILITY.md)).
- **agent-hub (`ahub`) 0.37.0 or later** on `PATH`, or its absolute path in the `ahubPath` setting. Install or upgrade it with `bun add -g @staix/agent-hub@latest`. Context occupancy (`ctx N%`) needs 0.40.0 or later.
- **A running hub for the project.** A first project needs agent-hub's one-time setup first ([agent-hub Quick start](https://github.com/STAIxBWLB/agent-hub#quick-start): `ahub setup` once, then `ahub init` in the project's folder); after that, `ahub up` in the project's folder starts the hub and, by default, the agents chosen at `ahub setup` and the operator console (`ahub up --no-agents` skips the agents). Without one the pane says so and shows how to start it.

# Use

- `/hub` opens or closes the pane and requests a read of the hub.
- `/hub refresh` requests a read. Both commands wait for an in-flight read and can queue one follow-up. The follow-up starts only if at least a second has passed since the in-flight read began. When no read is running, a request within a second of the last read's start keeps the last reading.
- `/hub console` prints the command that opens the hub console (`ahub --project '<root>' console`) for you to run in another terminal. It opens nothing itself.
- `/hub doctor` checks the setup with at most one read: whether `ahub` is found, whether a hub is running, its version, the project binding, the Claude Code version and which settings are on. Each failing line names its fix.
- `/hub help` lists the commands and keys.

**The pane** shows the hub version, its state and the reading's age, then the peers grouped by what they need: **Needs you** (held deliveries to review, a budget pause, a pending permission request) first, then working, idle, paused, offline and unknown, each with a glyph, queue length, attachment and, from ahub 0.40.0, context occupancy (`ctx 74% !` from 70%, `!!` from 90%). Task counts per state follow. While the pane has focus, `r` refreshes and `h` shows help.

**The attention line** above the prompt (terminal and desktop) appears only for a fresh, proven need: held deliveries waiting for your review, a budget pause, or a pending permission request. It shows the console command to act on it; the companion itself never approves, sends or settles anything.

**Compact tool rows**: the four agent-hub tools `hub_review`, `hub_task_done`, `hub_send` and `hub_delivery_done` show as one short line (running, returned, error or interrupted). Show original brings back the full row.

The hub is read at session start, after each of your turns, after an agent-hub tool call in the main conversation, and on `/hub`, `/hub refresh`, `/hub doctor` or the `r` key. Nothing runs on a timer.

# Settings

Set these in the plugin configuration menu (`/plugin`), or with `--config key=value` at install. All are off or empty by default.

- `statusLine` (`off` | `summary`): show peer and review counts from the last fresh reading beside Claude Code's status line. It never writes your own `statusLine` setting.
- `notify` (`off` | `attention`): a notification when a held delivery, budget pause or pending permission request first appears, taken back when a fresh reading shows it cleared. A partial reading with no evidence either way keeps it.
- `ahubPath` (empty or an absolute path): the hub executable to run instead of `ahub` from `PATH`, for example when the desktop app's sessions have a different `PATH`.
- `activityRows` (`off` | `on`): list this session's own hub tool calls in the pane (below).

`/hub doctor` shows `statusLine`, `notify` and `ahubPath`; `activityRows` is shown in the plugin menu. A changed setting applies from the next event.

## Hub call rows

Set the plugin option `activityRows` to `on` to list this session's own agent-hub tool calls in the pane. A row can hold only:

- the tool name (`hub_send`, `hub_task_done`, any other `hub_*` tool by name only);
- a positive task id (`hub_review`, `hub_task_done`), a requested verdict (`hub_review`) or up to 8 recipient ids (`hub_send`);
- its state: running, returned, error or interrupted, and a duration. Returned means Claude Code returned the tool's result, not that the hub did what was asked: some hub refusals (a `hub_send` the hub declined, for example) come back as ordinary text, so read the tool's own output for delivery status. Error means the tool reported an error, a hook denied or withheld the call or its result, or the call was interrupted and Claude Code reported it as an error (the compact row shows interrupted only where Claude Code flags the call as interrupted when drawing it; otherwise it too shows error), so it does not by itself mean the operation failed: check the hub before you retry. Interrupted means the call was cut off before any result came back; it does not add to the error count.

Never a message body, title, note, path or tool output. Subagent calls add no row. Consecutive equal finished calls fold into one row marked `+N`; running calls are never pushed out by finished ones and take at most half of the 12 rows; at most 64 running calls are kept (a bound against closes the host never delivers), so a 65th concurrent call drops the oldest running row. A count of error rows stays in the pane header until your next prompt. Rows live only in this session's state, one entry per plugin copy and conversation, written only by that copy: `/clear` and session end move to a fresh, empty entry. After a plugin reload (a settings change) the list starts empty, and a call that was running across the reload gets no row; each reload or `/clear` leaves a small unread entry in session-only state. With the setting off, nothing is written or read. Painting on a native surface is not qualified (fixture only).

# Access and privacy

- **Reads:** one `ahub --project <root> status --json` per refresh, in the project's folder, with a 5-second timeout; output over 256 KiB, or truncated by the host, is discarded unread. Nothing else: no task board, no project inventory, no message bodies.
- **When it reads:** automatically at session start, after each of your turns, and after an agent-hub tool call in the main conversation completes; and when you type `/hub`, `/hub refresh` or `/hub doctor` (doctor uses a reading that arrived within the last second, or waits for a read already running, and never queues another) or press `r` in the pane. `/hub help`, `/hub console` and the `h` key read nothing. Requests never overlap: one made while a read is running waits for it, and then one more read follows if at least a second has passed since that read started; a request within a second of the last read starts none, and the pane keeps the last reading. A `/hub` command sent by the model or another plugin returns text only and starts nothing.
- **Effects:** The companion never changes the hub, approves, sends, settles or starts anything, and never changes what the model reads (tool results, queued messages and the system prompt stay as they were).
- **Kept:** in this session's state only: the last checked projection of the reading (versions, peer states and counts, task counts), the compact rows' ids, the keys of sent notifications and, with `activityRows` on, the hub call rows. No raw output, path, message, title or credential is kept, and nothing is written to files or storage that outlives the session. The one log write is the pane's `h` key: it shows the fixed help text through Claude Code's log, so those help lines also reach its debug log; no reading, project path or hub data is logged.
- **Project binding:** each reading must come from this session's project folder and the hub first seen in the session; a different one is refused and shown.

# Troubleshooting

The pane's second line is a fixed sentence for its state; the line after it is the fix.

| Pane says | What to do |
| --- | --- |
| No hub is running for this project. | In a terminal, in the project's folder: `ahub up`, then `/hub refresh`. In a project never set up for agent-hub, follow the [agent-hub Quick start](https://github.com/STAIxBWLB/agent-hub#quick-start) (`ahub init`) first. |
| The ahub executable is unavailable. | Install agent-hub: `bun add -g @staix/agent-hub@latest`, so that `ahub` is on `PATH` (or set `ahubPath`), then `/hub refresh`. |
| This hub is older than agent-hub 0.37.0 ... | Upgrade with `bun add -g @staix/agent-hub@latest`; the running hub keeps its old version until you stop it and start it again with `ahub up`; then `/hub refresh`. |
| The ahubPath setting points to no executable. / must be an absolute path | Correct `ahubPath` in the plugin configuration, or clear it to use `PATH`. |
| The hub identity does not match the session project binding. | Start a new Claude Code session in the project's folder. |
| Hub reading is older than 60 seconds. | `/hub refresh`. |
| Hub status is unknown. / The ahub read timed out. / The ahub read failed. | `/hub refresh`. If it repeats, run `/hub doctor`. |
| The ahub output exceeded the byte limit and was discarded. | `/hub refresh`. If it repeats, either the output is over 256 KiB (for example very many peers) or Claude Code cut it short; in the project's folder run `ahub --project "$PWD" status --json 2>&1 | wc -c`: the limit counts both output streams together. |
| The ahub output was not recognized and was discarded. | `/hub refresh`. If it repeats, run `ahub status --json` in a terminal: output that is not valid JSON points at the hub or its startup, a valid but different shape at a version mismatch (check with `/hub doctor`, then upgrade agent-hub). |
| Some public fields are unavailable; unknown values are not zero. | Nothing to fix: the hub does not report every field. An unknown value is shown as unknown, never as 0. |

If `/hub` says the pane is not shown, follow the fix it gives. Depending on the reason, widen the terminal, close another pane, or use a terminal or desktop session that shows panes. If another plugin or hook holds or refuses the `agent-hub` pane ID, disable that plugin or hook through `/plugin`, then run `/hub` again. `/hub doctor` repeats the fix.

# Uninstall

```sh
claude plugin uninstall agent-hub-companion --scope user   # or project / local, the scope you installed with
```

or `/plugin` in a session. This removes only that scope's copy and leaves the marketplace registered. Do not remove the marketplace (`claude plugin marketplace remove ahub-claude`) to finish an uninstall: it acts on every scope and uninstalls every copy installed from it, with their saved settings and data. The companion keeps nothing outside the session, so nothing of its own is left behind; Claude Code deletes the plugin's data folder when the last installed copy (in any scope) is uninstalled, unless you pass `--keep-data`. Your hub, its peers and agent-hub's channel plugin are not touched. A session started with `--plugin-dir` ends the trial when you start the next one without it.

# Known limitations

- Only the terminal on Claude Code 2.1.335, 2.1.336 and 2.1.337 is qualified. Desktop and mobile, other Claude Code versions and the minimum version remain unverified. Check the [latest qualification record](https://github.com/STAIxBWLB/ahub-claude/blob/main/support-matrix.json) and match any receipt to your installed source commit, surface and Claude Code version.
- VS Code and mobile do not declare the attention line. In VS Code the status line keeps a stale reading (the age check runs only with the attention line) and the pane takes no keys; the pane and tool rows there work but are not qualified.
- The reading is partial: task lists, permission details, held-delivery details and an offline peer's in-progress work are not available from the status read, and the pane says so.
- The project binding checks the hub's identity, not that its registration still exists.
- The pane's age is checked when it is drawn; an idle pane is not redrawn on a timer.
- Compact tool rows do not show in Claude Code 2.1.337's terminal: it draws each MCP call as one collapsed `Called plugin:agent-hub:agent-hub` line, which the companion cannot change. Show original (`ctrl+o`) lists the calls in full.
- After a settings change the hub call rows start empty, and one status line or notification may lag until the next event.

# More

- [docs/design.md](docs/design.md): design history (C0-C3), read-set measurements, action counts and receipt ledgers.
- [PRINCIPLES.md](PRINCIPLES.md): each promise and the test that holds it. [surface.txt](surface.txt): every host hook, call and state key the module uses.
- [COMPATIBILITY.md](COMPATIBILITY.md), [CHANGELOG.md](CHANGELOG.md), [RELEASE.md](RELEASE.md).
- Develop: `bun test`, then `claude plugin validate .` (static, needs no account). Contract with ahub: [contract/companion-cli-v1.json](contract/companion-cli-v1.json).
