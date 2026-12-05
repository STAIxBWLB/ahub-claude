# Claude Code mobile native receipt

Status: **NOT RUN**. This is an uncompleted person-run receipt, not support evidence. Source/static CLI facts belong to the support matrix or [C0 receipt](c0-cli.md).

```json
{
  "schema": 1,
  "surface": "mobile",
  "status": "NOT RUN",
  "observedAt": null,
  "platform": null,
  "claudeCodeVersion": null,
  "sourceHead": null,
  "native": {
    "pane": "NOT RUN",
    "attentionBand": "UNSUPPORTED",
    "compactOriginal": "NOT RUN",
    "composerOrigin": "NOT RUN",
    "modelInputsOnOff": "NOT RUN",
    "disableRemove": "NOT RUN",
    "standaloneHub": "NOT RUN",
    "statusReadBounds": "NOT RUN",
    "hotkeys": "NOT RUN",
    "doctor": "NOT RUN",
    "statusLine": "NOT RUN",
    "notifications": "NOT RUN",
    "activityRows": "NOT RUN"
  },
  "actionCounts": {
    "knownNotice": null,
    "refresh": null,
    "completeConsole": null
  },
  "minimumVersionEvidence": null,
  "evidenceRefs": []
}
```

# Qualification scope

- Record the exact surface, platform, Claude Code version, source head, date and observed evidence independently for this leg.
- Use an isolated HOME and CLAUDE_CONFIG_DIR with a scratch hub. No mod was installed/enabled/loaded or removed by the C3 implementation task, no account was copied and no native/model turn was run.
- Check canonical-root/pinned-daemon-projectId refusal, status-only bounds, genuine composer versus non-composer behavior, model-input preservation and clear/exit behavior. Registry existence/uniqueness is not verified by this mod.
- Observe the pane and original/compact/verbose rows; where AbovePrompt is declared, raise and clear a genuine needs_review hold. Record native paint and actual behavior rather than a fixture result.
- Record disable/remove and standalone channel/peers/hub independence separately. No channel-row qualification is claimed.
- hotkeys: with the pane focused, `r` makes one bounded read and `h` writes the help; no key prints the project path.
- doctor: `/hub doctor` names a missing CLI, a missing `ahubPath` target, no hub and a binding refusal, each with its fix, and reports a healthy setup, with at most one bounded read each. An old hub was not produced (no hub below 0.37.0 is installed), and width does not leave an asked pane unplaced (it was placed at 70 columns); a refused open (another plugin or a hook holding or refusing the pane id) was not attempted. Fixtures cover those outcomes.
- statusLine: with `statusLine: summary`, the line shows beside a user `statusLine` command and clears on a stale, refused or disabled reading; with `off`, nothing shows.
- notifications: with `notify: attention`, a real attention fact sends one plugin notification to the host, seen as a `plugin_notification` event in a `Notification` hook, and an unchanged fact sends none; with `off`, none. A hook event shows the send, not that the person's channel displayed it, so this leg claims the send only. The host gives no observable event when a notification is taken back, so cancel on clear is covered by fixtures only.
- activityRows: with `activityRows: on`, this session's hub tool calls show as pane rows (names only); with `off`, none.
- Count actions with C0's rule. Known-subset notice, explicit refresh and complete console follow-up are different endpoints; keep actual counts null until observed.
- A working tested version does not by itself prove a minimum. Record an explicit native version boundary before making that separate claim.

AbovePrompt is not declared on this surface in the pinned API. The full attention-band journey is unsupported; pane/tool-row behavior remains unqualified, not declared impossible.
