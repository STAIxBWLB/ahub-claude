# Claude Code vscode native receipt

Status: **FAILED** for Claude Code 2.1.337 (VS Code extension `anthropic.claude-code` 2.1.337, VS Code 1.131.0) at source head `453ddae6081606a3422f82db3e31f14c7fdcad77`, observed 2026-12-09 KST: the status line is not retired when its reading goes stale, the pane hotkeys could not be observed, and the attention band is not declared on this surface. Claude drove an isolated VS Code (own HOME, CLAUDE_CONFIG_DIR, user-data and extensions folders) by computer use against a scratch hub (ahub 0.57.0); the person signed in (#37). Source/static CLI facts belong to the support matrix or [C0 receipt](c0-cli.md).

```json
{
  "schema": 1,
  "surface": "vscode",
  "status": "FAILED",
  "observedAt": "2026-12-09T13:17:00Z",
  "platform": "macOS 27.2.1 arm64, VS Code 1.131.0, extension anthropic.claude-code 2.1.337 (darwin-arm64)",
  "claudeCodeVersion": "2.1.337",
  "sourceHead": "453ddae6081606a3422f82db3e31f14c7fdcad77",
  "native": {
    "pane": "PASSED",
    "attentionBand": "UNSUPPORTED",
    "compactOriginal": "PASSED",
    "composerOrigin": "PASSED",
    "modelInputsOnOff": "PASSED",
    "disableRemove": "PASSED",
    "standaloneHub": "PASSED",
    "statusReadBounds": "PASSED",
    "hotkeys": "NOT OBSERVED",
    "doctor": "PARTIAL",
    "statusLine": "FAILED",
    "notifications": "PASSED",
    "activityRows": "PASSED"
  },
  "actionCounts": {
    "knownNotice": 1,
    "refresh": 1,
    "completeConsole": 2
  },
  "minimumVersionEvidence": null,
  "evidenceRefs": [
    "pane: /hub opens the pane in the session panel; its Refresh button makes one read; 'Needs you' shows a held delivery",
    "attentionBand: not drawn; AbovePrompt is not declared on this surface. The status line shows '1 held' and the pane needs /hub, one action (knownNotice 1)",
    "compactOriginal: a model hub_send draws the compact row 'hub_send: returned (requested to claude)' with Show original; pressing it shows the original row and Hide original with no read; Return on the focused button collapses it",
    "composerOrigin: the model's Skill(hub) is refused by the host ('hub is a built-in CLI command, not a skill')",
    "statusReadBounds: every read is status --json with cwd = project root; Refresh 1, doctor 1, /hub console 0, a model turn with a hub tool call 2 (the tool call and the end of the turn)",
    "modelInputsOnOff: on this surface the probe reaches the session through hub_inbox (no channel push); first-request blocks 5 vs 5 equal, hub_inbox result equal after normalizing, no companion text in either",
    "disableRemove and standaloneHub: disabled, then uninstalled: no status line, no pane, /hub unknown, no read; the uninstalled session received the probe through hub_inbox and answered with hub_send (accepted). Reinstalled and the options restored after",
    "notifications: a needs_review hold sends one plugin_notification ('Held deliveries need review. Run /hub console.', entrypoint claude-vscode); two unchanged refreshes send none; notify off with a new hold sends none",
    "activityRows: on lists 'hub_inbox: returned'; off shows no activity section after a hub call",
    "statusLine FAILED: shown with summary and cleared on a missing path, a stopped hub, a refused binding and /clear, and absent with off; but a reading 103 s old stayed on the status line while the pane redrew it as stale, after two redraws and with no read. Cause: the stale check runs only in the attention-band render, which this surface does not draw (hooks/register.tsx, ui.render AbovePrompt)",
    "hotkeys NOT OBSERVED: the pane does not take keyboard focus in the webview (focus stays on the HTML content after clicking the pane); a synthetic r made no read",
    "doctor PARTIAL: run natively for ahub not on PATH (names the install fix) and a binding refused from a subfolder (names the fix, one read); the healthy report, a missing ahubPath target and a stopped hub were not run on this surface",
    "console: /hub console prints ahub --project '<root>' console with no read; run in a separate terminal it opens the console showing the held delivery (completeConsole 2)",
    "exit: after the isolated VS Code was stopped, no read and no ahub or claude process remained",
    "Captures are kept by the person outside the repository: they contain local paths and account details"
  ]
}
```

# Qualification scope

- Record the exact surface, platform, Claude Code version, source head, date and observed evidence independently for this leg.
- Use an isolated HOME and CLAUDE_CONFIG_DIR with a scratch hub; copy no account.
- Check canonical-root/pinned-daemon-projectId refusal, status-only bounds, genuine composer versus non-composer behavior, model-input preservation and clear/exit behavior. Registry existence/uniqueness is not verified by this mod.
- Observe the pane and original/compact/verbose rows; where AbovePrompt is declared, raise and clear a genuine needs_review hold. Record native paint and actual behavior rather than a fixture result.
- Record disable/remove and standalone channel/peers/hub independence separately. No channel-row qualification is claimed.
- hotkeys: with the pane focused, `r` makes one bounded read and `h` writes the help; no key prints the project path.
- doctor: `/hub doctor` names a missing CLI, a missing `ahubPath` target, no hub and a binding refusal, each with its fix, and reports a healthy setup, with at most one bounded read each. An old hub and a not-placed pane are covered by fixtures; on this surface, run them natively when the setup can produce them and record which were run.
- statusLine: with `statusLine: summary`, the line shows beside a user `statusLine` command and clears on a stale, refused or disabled reading; with `off`, nothing shows.
- notifications: with `notify: attention`, a real attention fact sends one plugin notification to the host, seen as a `plugin_notification` event in a `Notification` hook, and an unchanged fact sends none; with `off`, none. A hook event shows the send, not that the person's channel displayed it, so this leg claims the send only. The host gives no observable event when a notification is taken back, so cancel on clear is covered by fixtures only.
- activityRows: with `activityRows: on`, this session's hub tool calls show as pane rows (names only); with `off`, none.
- Count actions with C0's rule. Known-subset notice, explicit refresh and complete console follow-up are different endpoints; keep actual counts null until observed.
- A working tested version does not by itself prove a minimum. Record an explicit native version boundary before making that separate claim.

AbovePrompt is not declared on this surface in the pinned API, so the full attention-band journey is unsupported here whatever the other legs show. The pane, compact rows, origins, model inputs, disable/remove and notifications were observed working; that does not qualify the surface.
