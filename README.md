# Optional Claude Code hub companion

C1-C3 of [#1338](https://github.com/STAIxBWLB/agent-hub/issues/1338), amended 2026-11-09. Support: **fixture_only**. All four native receipts: **NOT RUN**. Minimum supported version: **UNKNOWN**. Declared API provenance is Claude Code 2.1.337 (re-pinned from 2.1.319 in #4 R0; see [COMPATIBILITY.md](COMPATIBILITY.md)), not a supported or minimum-version promise. The separate [C0 contract](host-contract-v1.md) keeps all seven capability questions unproven or unsupported.

# Repository

Moved out of agent-hub by [#1387](https://github.com/STAIxBWLB/agent-hub/issues/1387); earlier history stays there. This repository reads only what [`contract/companion-cli-v1.json`](contract/companion-cli-v1.json) lists of ahub's CLI (source and version in [contract/SOURCE.md](contract/SOURCE.md)). Check it with `bun test`. `claude plugin validate .` is a static manifest and hooks check that needs no account; CI runs it with a pinned CLI, and it is not a native receipt.

# What it does

- `/hub` toggles a native host pane and requests a bounded read.
- `/hub refresh` requests a read. Events within 1000 ms coalesce or wait for the next eligible event; no timer retries them.
- `/hub console` prints one shell-quoted `ahub --project '<root>' console` command for a separate terminal. It opens nothing.
- Session start, main turn completion and completed agent-hub tools can refresh. No idle polling, clock timer or delivery hook.

Only the person's `origin.kind: composer` command can touch the pane or request a read. Other origins return the same text with no host calls. The mod observes tool and turn results without changing them. It has no channel, prompt, model, approval, task mutation or lifecycle command.

Each refresh makes one `status --json` read. The session's canonical real root is checked before and after it; returned `cwd` must match that root. The first valid daemon `projectId` is pinned, and later reads must match it, including after `/clear`. Root or daemon-id drift refuses visibly. Registry existence and uniqueness are **not verified**: status can still answer from a running daemon after its registration is removed. A bounded registration read would be a separate task. No project, node or cwd fallback is selected by this mod.

The pane shows only the hub version, peer ids/states/counts, optional attachment and needs-review counts, and task-state counts. It requests no board or global project inventory, and displays no task rows, titles or details, including PII rows. Task lists, role-specific task lists and registry-inventory verification are named unavailable; budget/permission/held-delivery details also remain unavailable. Current output is therefore **partial**, never assumed complete or zero-filled. Unknown status fields, including doing, paths and free text, are not copied.

With ahub 0.40.0 or later a peer's line also shows how full its context window is, from the hub's own reading: `ctx 40%`, `ctx 74% !` from a reading of 0.70, `ctx 91% !!` from 0.90 (the percent is rounded, so 0.699 shows `ctx 70%` with no mark). Only a fresh reading is shown; a stale or unknown one, or an older hub, shows no percentage (never 0%). A high reading raises no attention line or notification.

The displayed states distinguish running, partial, stale (over 60 seconds at render time), offline, unavailable version, unknown and fixed transport failures. There is no timer to redraw an idle pane; age is checked when the host draws it.

# Settings

The plugin configuration menu exposes these settings:

- `statusLine` defaults to `off`. Select `summary` to show peer and review counts from the last fresh reading alongside Claude Code's own status line.
- `notify` defaults to `off`. Select `attention` to get a notification when a held delivery, budget pause or pending approval first appears. A fresh reading that confirms the fact has cleared cancels the notification. A partial reading with no evidence either way keeps it.
- `ahubPath` defaults to empty and resolves the executable from PATH. Set an absolute path if Claude Code cannot find it. The companion runs the executable directly with the same fixed arguments.

`/hub doctor` shows which settings are active.

# Manual session-only placement

Distribution is **manual_session_only** for qualification. This repository lists the plugin in its own marketplace (`.claude-plugin/marketplace.json`), so `/plugin install agent-hub-companion --marketplace STAIxBWLB/ahub-claude` can resolve it, but that install path has **not been qualified**: no receipt covers a persistent installation, and the support matrix records `marketplaceInstallQualified: false`. The person-run procedure below stays the one qualified way to try it. Copy this repository (the whole folder, preserving `.claude-plugin`, hooks and types) to a scratch location outside Claude profiles. Placing that folder does not register an installed plugin. agent-hub's own channel plugin is separate and not part of this repository.

The 2.1.337 declaration kit documents `--plugin-dir <folder>` as a session-only opt-in. The following is a **person-run procedure**, not an instruction for an agent to execute. First prepare an isolated empty HOME/config, a scratch hub project and an absolute executable path; copy no credentials. From that scratch project, use an explicit noncredential environment allowlist, for example:

```sh
env -i PATH=/usr/bin:/bin HOME=/absolute/scratch/home CLAUDE_CONFIG_DIR=/absolute/scratch/config /absolute/claude --plugin-dir /absolute/scratch/companion
```

Executable/runtime PATH requirements must be checked for that installation. This example neither starts a hub nor supplies account credentials. No install, enable, interactive load or removal was executed for C3. No real Claude profile/settings were loaded or changed. C1's separately authorized source-CLI hub-status measurement remains a different evidence class.

To disable the session opt-in, exit that scratch Claude session and restart without `--plugin-dir`. To remove the placed files, discard only the scratch companion copy you created after exiting. Do not remove another installation or edit profile settings. Persistent `plugin install`, `enable`, `disable` and `uninstall` identifiers are not published here because this distribution has no qualified registered installation. Static validation is not registration or native loading.

# Surface qualification and action counts

[The support matrix](support-matrix.json) has four independent [receipts](receipts/terminal.md). Terminal and desktop remain **fixture_only**: declarations and fixtures are source evidence, not observed painting. VS Code and mobile are **unsupported for the full attention-band journey**, because AbovePrompt is not declared there. Their pane and tool-row behavior remains unqualified; this does not establish that those individual views are impossible. No surface is supported and `nativeSupportedVersions` is empty.

A surface becomes supported only with its own completed native receipt naming exact surface, platform, version, source head, date and evidence. Pane, attention, original compact row, composer origins, unchanged model inputs, disable/remove, standalone hub and bounded status reads are separate receipt legs. A working version is not a minimum: a minimum needs explicit version-boundary evidence. Missing, NOT RUN or placeholder receipts cannot qualify support; `test/claude-code-companion-support.test.ts` checks the matrix and rejects those promotions.

C0's complete "what needs me?" console procedure counts **2 actions** from a focused Claude session: open a separate terminal, then submit the existing quoted console command. C2 can expose a fresh positively known subset with **0 further actions** when already visible, or **1 submitted refresh** when needed. Those endpoints differ: complete console follow-up still counts 2 actions, with target selection or consent counted separately. These are procedure counts, not measured UX savings. All observed action counts remain null / **NOT RUN** in each receipt.

# Checks and limits

The shipped host declaration SHA-256 is pinned in [host-contract-v1.json](host-contract-v1.json). It is supplied outside this repo and never copied into Bun's global types. Every host hook, call, state key and process the module uses is listed in [surface.txt](surface.txt), checked against `hooks/` by `test/surface.test.ts`. What it promises and the test holding each promise are in [PRINCIPLES.md](PRINCIPLES.md). No host API signatures are invented locally.

Read-set revision 2 supersedes the C0 fixture read candidates and the first C1 implementation. Reads use exactly `ahub --project <literal root> status --json` (the `ahubPath` setting, when set, replaces only the executable), once per refresh, with cwd the same root and 5000 ms timeout. `process.run` declares a 4 MiB cap **per stream**; it has no caller byte-limit option. This adapter rejects truncation and more than 262144 combined UTF-8 bytes before parsing. It does not claim that the host stops producing at 262144 bytes. Rows are bounded at 256 and public scalars at 240 characters. A host rejection after the timeout is classified by elapsed time; a structured ENOENT is missing CLI, or a missing configured path when `ahubPath` is set; an unclassified rejection stays unknown.

Per-session `$.state` holds the closed projection, compact-row IDs, and the keys of sent notifications plus a status visibility flag. The signal state survives a settings reload so turning a setting off can clear its previous output. No raw CLI output, root, ticket, link or credential is persisted. No `$.store`, settings, logs or refresh timers are used. `/clear` retires pending reads while retaining the established project root and daemon projectId; it starts no read itself, and later permitted composer/turn/tool events can refresh without another session start. Other session ends disable the controller. Held responses cannot publish after clear or disable. Native unload/removal behavior remains person-run NOT RUN; this mod declares no unload hook. Channel plugin, peers and standalone hub have no import or runtime dependency on this folder.

`test/claude-code-companion-status.test.ts` runs a fake host and the C0 fake CLI, including literal shell-metacharacter roots, identity refusals, output bounds, closed fields, non-composer effects, coalescing and held-response races. Synthetic 850-row board and 300-row global-project payloads both exceed 256 KiB; fixtures prove neither command is requested. These checks and static validation are source evidence. Native painting, real command origins, process error encoding, action counts and disable independence remain person-run NOT RUN. See [support matrix](support-matrix.json).

Historical C1 static installed-CLI validation (`claude plugin validate --json`, self-reported 2.1.319) on an isolated copy passed with zero manifest or hooks errors. Author/icon warnings and marketplace-install advice remain; marketplace distribution is outside C1. This is static module validation, not an installed plugin, host test session or native receipt.

C3 static validation is **UNVERIFIED / person-run**. The installed binary path label was 2.1.321 (metadata, not a self-reported version). The first protected version phase returned no output; its child exit was not retained, so it remains unknown. One explicitly authorized version-only diagnostic under the same default-deny isolation recorded child exit -6 / signal 6, stdout and stderr 0 bytes, and 1902.276 ms. The helper exited 1; source/settings/symlink and copied-input fences matched, and no owned process group remained. Termination cause is UNKNOWN. No isolation was relaxed, no further probe was made, and `plugin validate` was **NOT RUN**. Scalar/hash evidence is in the matrix; no native or minimum-version claim follows, and the historical 2.1.319 result is not substituted for this leg.

# Read-set measurements

The reviewer measured the former reads on this project at main `7a76dff0`: board JSON had 850 rows and 4,009,483 bytes; global project JSON had 223,424 bytes and was read three times per old refresh. These are reviewer measurements, not new reads by this implementation session. Revision 2 removes both commands. The approved one-refresh source-CLI measurement is recorded under `c1.readSet.measurement` in the JSON contract; it is not a native mod or UI receipt, and no raw packet is retained.

The one authorized source-CLI refresh at code head `97d9d67db6a0cd6cafe108472d36b4ae63cdf665` (source/hub 0.35.0, 2026-11-09T13:18:42.876Z) used **1 adapter CLI spawn**, returned **19,030 stdout bytes / 0 stderr bytes**, and took **744.856 ms** end to end; exit 0 and the canonical-root/first-projectId-pin checks passed, producing a partial projection. Spawn count excludes the wrapper and OS descendants. First-id pin matching is not independent registration or cross-refresh attestation. These numeric facts were recorded in a later documentation commit; this is one source-CLI observation, not native mod/UI acceptance.

# C2 attention and compact tool views

The declared AbovePrompt band is used only on terminal/desktop sites without an active survey. It appends one fixed line per positively proven need, with the exact shell-quoted separate-terminal command from `/hub console`; it runs nothing. A fresh, identity-bound partial reading may prove one kind independently of unrelated missing fields. Stale (over 60 seconds), missing-time, clock-inconsistent, unknown, unavailable-version, identity-refused or transport-error readings add no band.

- A positive peer `needsReview` count proves held deliveries needing person review.
- The producer's exact `paused` prefix `budget: ` proves a retained budget record. Only a boolean is copied; no reason or formatted reset time is kept. Manual or unknown pauses do not imply budget attention.
- A closed `needs.first` approval with `level: act` and a future deadline proves one pending permission request. Its deadline is checked again when drawn. This is not a full permission inventory; no permission body or ticket is copied.
- Offline with assigned `in_progress` work remains unavailable. Neither broader active WIP nor the existing offline-need summary proves that exact state. The pane names this gap; it creates no waiting line and performs no board/projects fallback.

ToolUse views compact only the four exact agent-hub MCP tools `hub_review`, `hub_task_done`, `hub_send` and `hub_delivery_done`. A bounded per-session list of at most 64 tool-use IDs controls Show/Hide original. It stores no input, output or rendered tree; clear/exit retire pending presses and clear the list. Native expanded/verbose views and other tools pass through to the original renderer. Labels distinguish running, error, interrupted and returned; input metadata is explicitly requested metadata and never presented as an approved/done outcome. The unchanged original row remains available behind the toggle.

The source model-input test dispatches actual registered hooks and builds model tool results, queued delivery text and system sections from the returned core-chain values. It exercises UI rendering/toggles on and off, checks equal model inputs, and proves the comparator detects test-only mutations of all three protected inputs. Per-session UI state is outside the model-input channel by the declared SDK contract. This synthetic proof is not a native channel-origin or paint receipt. A real needs_review band raised/cleared and native tool-row/disable UX remain person-run **NOT RUN**; support stays **fixture_only**. No channel row is added; the status line and notifications are opt-in settings (see Settings) driven by the same single status-only read set.

## Hub call rows (optional, off by default)

Set the plugin option `activityRows` to `on` to list this session's own agent-hub tool calls in the pane. A row can hold only:

- the tool name (`hub_send`, `hub_task_done`, any other `hub_*` tool by name only);
- a positive task id (`hub_review`, `hub_task_done`), a requested verdict (`hub_review`) or up to 8 recipient ids (`hub_send`);
- its state: running, returned, error or interrupted, and a duration. Error means the tool reported an error or a hook denied or withheld the call or its result, so it does not by itself mean the operation failed: check the hub before you retry.

Never a message body, title, note, path or tool output. Subagent calls add no row. Consecutive equal finished calls fold into one row marked `+N`; running calls are never pushed out by finished ones and take at most half of the 12 rows; at most 64 running calls are kept (a bound against closes the host never delivers), so a 65th concurrent call drops the oldest running row. A count of error rows stays in the pane header until your next prompt. A row change that loses a race with another writer is replayed at the next row change. Rows live only in this session's state and are cleared on `/clear` and session end. After a plugin reload (a settings change), the new copy takes the rows over at its first row change (a hub call, or your next prompt resetting the error count): a call the previous copy was still running then shows as interrupted (its outcome belongs to that copy, which can no longer write), and everything that copy finished before is kept. With the setting off, the stored list is empty. Painting on a native surface is not qualified (fixture only).
