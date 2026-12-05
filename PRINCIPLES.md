# Principles

What the companion promises, what each promise does not say, and the tests that hold it. `test/principles.test.ts` fails when a named test no longer exists. The host hooks and calls the module uses are listed in [surface.txt](surface.txt).

# It changes nothing in the hub or the turn

- **Means:** it reads hub status and nothing else; it never approves, assigns, completes, settles, sends, resolves, retries, stops, upgrades or starts anything, and never rewrites a tool result, a channel delivery or the system prompt.
- **Does not say:** that the commands it prints are safe to run; they are the person's, in a terminal.
- **Checked by:**
  - `test/claude-code-companion-model-input.test.ts`: actual registered hooks preserve model results, channel bodies and composed system prompt ON/OFF while UI changes
  - `test/claude-code-companion-model-input.test.ts`: counterfactual model-facing mutations are detected independently for all three protected inputs
  - `test/companion-cli-contract.test.ts`: every ahub command the companion runs or types is a listed argv form

# A line holds ids, states and counts, never content

- **Means:** only closed status fields are copied; no task text, note, review body, message, path or log line reaches state or a drawn line.
- **Does not say:** that peer ids or the project's own folder are not shown: peer ids are, and the folder is part of the console command the pane, the band and `/hub console` print for the person to copy. The folder stays out of logs and opt-in notifications.
- **Checked by:**
  - `test/claude-code-companion-status.test.ts`: status root stays literal; only counts and peers are copied
  - `test/claude-code-companion-contract.test.ts`: closed projection drops all detail, paths, doing, notes, review bodies and unknown text
  - `test/companion-cli-contract.test.ts`: every status field the reader touches is a listed path, and the closed sets it recognises are the contract's
  - `test/claude-code-companion-signals.test.ts`: notification text has no project folder and clear or exit cancels sent keys

# One bounded read per refresh, no timer

- **Means:** one `ahub --project <root> status --json` with fixed timeout and byte limits, coalesced, at least a second apart within a session view (`/clear` starts a new one, which may read at once), started only by session start, a turn end, a finished hub tool, or the person.
- **Does not say:** how long ahub itself takes.
- **Checked by:**
  - `test/claude-code-companion-status.test.ts`: only bounded event reads, interval and one inflight coalescing; no unsolicited loop
  - `test/claude-code-companion-status.test.ts`: status-only read set never requests realistic oversized board or global project inventories
  - `test/claude-code-companion-pane.test.ts`: a doctor during a read in flight joins it and schedules no second read
  - `test/surface.test.ts`: no timer, store, env, network or dynamic $ access anywhere under hooks/

# Only the person's own command can act through the slash-command path

- **Means:** a slash command from any origin but `composer` gets text only, with no read, state or pane change: each command's fixed text (for `/hub doctor`, a note that its live checks run only from the composer), without what the composer adds from live state, such as a pane placement reason and its fix.
- **Does not say:** that effects require a slash command. Pane keys respond to the person's presses, and refresh events can publish an opted-in status summary or raise and cancel opted-in notifications.
- **Checked by:**
  - `test/claude-code-companion-status.test.ts`: non-composer answers match composer without any process, state or UI effect
  - `test/claude-code-companion-pane.test.ts`: a non-composer origin gets text only and no read
  - `test/claude-code-companion-signals.test.ts`: registered signals neither reread nor cancel on stale or refused data

# Nothing outlives the session

- **Means:** the last projection, expanded tool-row IDs, sent notification keys and status visibility flag live in per-session `$.state`. Settings reloads retain the signal bookkeeping so the companion can clear disabled signals and avoid repeating unchanged notifications. `/clear` and exit empty the expanded ids and fence any read in flight; the last projection stays until the next read replaces it and goes with the session. On `/clear` and exit, the companion clears its opted-in status summary and requests cancellation of its sent notifications. Nothing goes to `$.store` or settings.
- **Does not say:** that the host forgets a pane's placement, that the help transcript is erased, or that cancellation can retract a notification already forwarded by the person's notification channel.
- **Checked by:**
  - `test/claude-code-companion-model-input.test.ts`: clear and real exit clear preseeded compact IDs without a press or prior render
  - `test/claude-code-companion-status.test.ts`: declared registration on a fake host: pane, pass-through events, no hidden persistence or non-composer effects
  - `test/claude-code-companion-signals.test.ts`: notification text has no project folder and clear or exit cancels sent keys
  - `test/claude-code-companion-signals.test.ts`: a notification sent during session exit is cancelled when the send completes
  - `test/claude-code-companion-signals.test.ts`: configuration reload retains sent signals and turning both settings off clears them
  - `test/surface.test.ts`: surface.txt lists exactly the hooks, $ calls, state keys and processes the module uses

# A display fault never reaches a tool result or a turn

- **Means:** the tool and turn hooks return exactly what the engine returned; a failed read is caught and shows a state, never an error in the turn.
- **Does not say:** that every draw succeeds on every surface; no surface is natively qualified. A render hook that throws is not caught here: the host skips that hook alone, and it touches no tool result or turn.
- **Checked by:**
  - `test/claude-code-companion-status.test.ts`: declared registration on a fake host: pane, pass-through events, no hidden persistence or non-composer effects
  - `test/claude-code-companion-status.test.ts`: malformed/schema/bytes/timeout/nonzero failures have fixed projection only

# Its cost is measured

- **Means:** the module's own work has a printed figure and a budget many times above it.
- **Does not say:** the host's share or the ahub process's time; those are not measured here, and no figure is a native receipt.
- **Checked by:**
  - `test/cost.test.ts`: the bounded payload is at the byte and row limits
  - `test/cost.test.ts`: cost: parse and project a 262144-byte, 256-peer status stays within 20 ms
  - `test/cost.test.ts`: cost: pane rows for 256 peers stay within 5 ms
  - `test/cost.test.ts`: cost: attention lines for 256 peers stay within 5 ms
  - `test/cost.test.ts`: cost: non-hub tool calls average within 1 ms over the first 200 on a freshly registered hook
  - `test/cost.test.ts`: cost: non-hub tool calls average within 1 ms over the 200 after 300 earlier calls
- **Figures** (2026-12-05, Apple M5 Max, Bun 1.4.4, worst of three runs after a warm-up; budgets in brackets):
  - parse and project a 262144-byte, 256-peer status: 0.14 ms (20 ms)
  - pane rows for 256 peers: 0.05 ms (5 ms)
  - attention lines for 256 peers: 0.01 ms (5 ms)
  - non-hub tool calls, averaged over the first 200 on a freshly registered hook: under 0.001 ms (1 ms); after 300 earlier calls on its own instance: the same (1 ms)
