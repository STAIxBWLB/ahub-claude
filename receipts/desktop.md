# Claude Code desktop native receipt

Status: **NOT RUN**. An attempt on 2026-12-09/10 KST (Claude desktop 18.57950.1, macOS 27.2.1 arm64, source head `453ddae6081606a3422f82db3e31f14c7fdcad77`, #37) never reached a session: the isolated instance (own HOME, CLAUDE_CONFIG_DIR and user-data folder, mock keychain) started next to the person's own running desktop app, wrote its data folder and logged its start, then showed no window for about three hours, also after the person denied the keychain prompt it raised. It was stopped by its own pid (it ignored a terminate signal and was killed). No sign-in, session or plugin load happened, so no leg ran. Next attempt: with the person's own desktop app quit, or under a separate macOS user. Source/static CLI facts belong to the support matrix or [C0 receipt](c0-cli.md).

```json
{
  "schema": 1,
  "surface": "desktop",
  "status": "NOT RUN",
  "observedAt": null,
  "platform": null,
  "claudeCodeVersion": null,
  "sourceHead": null,
  "native": {
    "pane": "NOT RUN",
    "attentionBand": "NOT RUN",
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

The declared API/source fixtures are the current ceiling. Native pane, band, original-row toggle, gesture origins and disable behavior remain unobserved.
