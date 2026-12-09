# Claude Code terminal native receipt

Status: **PASSED** for Claude Code 2.1.337, 2.1.336 and 2.1.335 at source head `453ddae6081606a3422f82db3e31f14c7fdcad77`, observed 2026-12-09 KST. Claude drove the session through tmux in an isolated HOME and CLAUDE_CONFIG_DIR against a scratch hub (ahub 0.57.0); the person signed in on 2026-12-09 and decided this split on 2026-12-06 (#4 R5). The same legs on 2.1.336 and 2.1.335 were observed on 2026-12-10 KST (finished 08:22 and 08:07) under `additionalVersions`, with the companion installed from this repository's marketplace entry (#37). The 0.2.0 run at `97fbac529a1e5487ca30eb79ade32ea757e5c645` (2026-12-06, ahub 0.53.0) is in this file's history. Source/static CLI facts belong to the support matrix or [C0 receipt](c0-cli.md).

```json
{
  "schema": 1,
  "surface": "terminal",
  "status": "PASSED",
  "observedAt": "2026-12-09T07:00:00Z",
  "platform": "macOS 27.2.1 arm64, tmux 3.8 at 200x50",
  "claudeCodeVersion": "2.1.337",
  "sourceHead": "453ddae6081606a3422f82db3e31f14c7fdcad77",
  "native": {
    "pane": "PASSED",
    "attentionBand": "PASSED",
    "composerOrigin": "PASSED",
    "modelInputsOnOff": "PASSED",
    "disableRemove": "PASSED",
    "standaloneHub": "PASSED",
    "statusReadBounds": "PASSED",
    "hotkeys": "PASSED",
    "doctor": "PASSED",
    "statusLine": "PASSED",
    "notifications": "PASSED",
    "activityRows": "PASSED"
  },
  "actionCounts": {
    "knownNotice": 0,
    "refresh": 1,
    "completeConsole": 2
  },
  "minimumVersionEvidence": null,
  "evidenceRefs": [
    "00 install: scratch catalog url source pinned to the head; installed copy equals git archive of the head (only the host's .in_use marker differs), again after the reinstall for leg 25",
    "01, 13, 15 attentionBand: a real needs_review hold raised the band at start; settled by peer B (14), the band cleared on the next read",
    "02, 31 pane: /hub opens the pane with one read; an asked pane is placed at 70 columns",
    "03, 04 hotkeys: ctrl+x tab focuses the pane; r one read, h zero reads, help lines carry no path",
    "06 composerOrigin: the model's Skill(hub) is refused by the host (runs only when you type it); composer /hub reads once",
    "06-reads.log statusReadBounds: idle 20 s 0, start 1, /hub 1, r 1, h 0, doctor 1, end of turn 1; every argv is --project <root> status --json with cwd = root",
    "05, 07, 08, 09, 10 doctor: healthy, with the published support matrix URL; missing ahubPath target; ahub not on PATH; hub stopped; binding refused from a subfolder, each named with its fix, one read each",
    "01, 09, 10, 11, 17 statusLine: shown beside a user statusLine command; retired on an unreadable hub, a refused binding and a reading older than 60 s (on redraw, no read); off shows none",
    "12, 17 notifications: one plugin_notification for a real hold at session start, none on two unchanged refreshes; off sends none with a hold present",
    "16, 18 activityRows: on lists hub_inbox and hub_delivery_resolve with state and duration only; off lists none after a hub call",
    "25 modelInputsOnOff: peer B received the same channel probe and called hub_inbox with the companion enabled and disabled; the API request blocks the transcript records (system reminders and context of the first request, the delivered channel text, the hub_inbox tool result) are equal after normalizing ids, timestamps, revisions and ages, with no companion text in either; one-character negative controls are caught. Both runs used a 120 s scratch settle window: at the 3 s window the other legs use, the hub listed the probe as held in one run and as accepted in the other (hub timing; that attempt is kept beside the evidence). 19-22: /context categories equal on and off (one enabled run listed one extra remote connector tool, the other enabled run did not; the companion registers no tool and no prompt hook)",
    "23, 24 disableRemove and standaloneHub: disabled and uninstalled, session A shows no companion surface and makes no read; peer B receives and answers a hub channel message",
    "26-28 binding pin: a session bound at start was refused (doctor names the binding fix, status line retired) when the status output carried another projectId, still refused after /clear, and matched again when the id returned. The hub derives its id from the folder and rewrites it on start, so the drift came from an ahubPath wrapper that rewrites projectId in the real hub's status output; the companion and host were real",
    "29, 30 clear and exit: /clear retires the status line with no read and the next read (/hub refresh) shows it again; after /exit no read and no ahub process remain",
    "Captures are kept by the person outside the repository: they contain local paths"
  ],
  "additionalVersions": [
    {
      "claudeCodeVersion": "2.1.336",
      "observedAt": "2026-12-09T23:22:00Z",
      "platform": "macOS 27.2.1 arm64, tmux 3.8 at 200x50",
      "native": {
        "pane": "PASSED",
        "attentionBand": "PASSED",
        "composerOrigin": "PASSED",
        "modelInputsOnOff": "PASSED",
        "disableRemove": "PASSED",
        "standaloneHub": "PASSED",
        "statusReadBounds": "PASSED",
        "hotkeys": "PASSED",
        "doctor": "PASSED",
        "statusLine": "PASSED",
        "notifications": "PASSED",
        "activityRows": "PASSED"
      },
      "actionCounts": {
        "knownNotice": 0,
        "refresh": 1,
        "completeConsole": 2
      },
      "evidenceRefs": [
        "00 install: the companion came from this repository's marketplace entry (GitHub source, pinned to the head); the installed copy equals git archive of the head, file for file; after legs 23 and 24 uninstalled it, it was reinstalled from the same entry at the same commit",
        "Every leg of the 2.1.337 observation above was repeated with the same steps and numbering, with the same results, except as follows",
        "05 doctor: the healthy report adds 'Claude Code 2.1.336: older than the declared types (2.1.337); some views may not draw. Fix: claude update in a terminal.' in place of the support-matrix line; every view drew, and the other doctor outcomes are as on 2.1.337",
        "11 statusLine: the line older than 60 s retired on a resize redraw with no read; a typed key alone does not redraw it (2.1.337 also used a resize redraw)",
        "25 modelInputsOnOff: run at the 120 s scratch settle window with peer B settling its own probe; first-request blocks, channel text and hub_inbox result equal on and off, no companion text in either; 19-22 /context categories equal on and off",
        "32 console: /hub console prints the console command with no read",
        "Captures are kept by the person outside the repository: they contain local paths"
      ]
    },
    {
      "claudeCodeVersion": "2.1.335",
      "observedAt": "2026-12-09T23:07:00Z",
      "platform": "macOS 27.2.1 arm64, tmux 3.8 at 200x50",
      "native": {
        "pane": "PASSED",
        "attentionBand": "PASSED",
        "composerOrigin": "PASSED",
        "modelInputsOnOff": "PASSED",
        "disableRemove": "PASSED",
        "standaloneHub": "PASSED",
        "statusReadBounds": "PASSED",
        "hotkeys": "PASSED",
        "doctor": "PASSED",
        "statusLine": "PASSED",
        "notifications": "PASSED",
        "activityRows": "PASSED"
      },
      "actionCounts": {
        "knownNotice": 0,
        "refresh": 1,
        "completeConsole": 2
      },
      "evidenceRefs": [
        "00 install: the companion came from this repository's marketplace entry (GitHub source, pinned to the head); the installed copy equals git archive of the head, file for file; after legs 23 and 24 uninstalled it, it was reinstalled from the same entry at the same commit",
        "Every leg of the 2.1.337 observation above was repeated with the same steps and numbering, with the same results, except as follows",
        "05 doctor: the healthy report adds 'Claude Code 2.1.335: older than the declared types (2.1.337); some views may not draw. Fix: claude update in a terminal.' in place of the support-matrix line; every view drew, and the other doctor outcomes are as on 2.1.337",
        "11 statusLine: the line older than 60 s retired on a resize redraw with no read; a typed key alone does not redraw it (2.1.337 also used a resize redraw)",
        "25 modelInputsOnOff: run at the 120 s scratch settle window with peer B settling its own probe; first-request blocks, channel text and hub_inbox result equal on and off, no companion text in either; 19-22 /context categories equal on and off",
        "32 console: /hub console prints the console command with no read",
        "Captures are kept by the person outside the repository: they contain local paths"
      ]
    }
  ]
}
```

# Qualification scope

- Record the exact surface, platform, Claude Code version, source head, date and observed evidence independently for this leg.
- Use an isolated HOME and CLAUDE_CONFIG_DIR with a scratch hub; copy no account.
- Check canonical-root/pinned-daemon-projectId refusal, status-only bounds, genuine composer versus non-composer behavior, model-input preservation and clear/exit behavior. Registry existence/uniqueness is not verified by this mod.
- Observe the pane; where AbovePrompt is declared, raise and clear a genuine needs_review hold. Record native paint and actual behavior rather than a fixture result.
- Record disable/remove and standalone channel/peers/hub independence separately. No channel-row or compact-row qualification is claimed: Claude Code 2.1.337's terminal draws each MCP call as one collapsed `Called <server>` line, so the compact hub rows were not drawn in the #4 R5 dry run.
- hotkeys: with the pane focused, `r` makes one bounded read and `h` writes the help; no key prints the project path.
- doctor: `/hub doctor` names a missing CLI, a missing `ahubPath` target, no hub and a binding refusal, each with its fix, and reports a healthy setup, with at most one bounded read each. An old hub was not produced (no hub below 0.37.0 is installed), and width does not leave an asked pane unplaced (it was placed at 70 columns); a refused open (another plugin or a hook holding or refusing the pane id) was not attempted. Fixtures cover those outcomes.
- statusLine: with `statusLine: summary`, the line shows beside a user `statusLine` command and clears on a stale, refused or disabled reading; with `off`, nothing shows.
- notifications: with `notify: attention`, a real attention fact sends one plugin notification to the host, seen as a `plugin_notification` event in a `Notification` hook, and an unchanged fact sends none; with `off`, none. A hook event shows the send, not that the person's channel displayed it, so this leg claims the send only. The host gives no observable event when a notification is taken back, so cancel on clear is covered by fixtures only.
- activityRows: with `activityRows: on`, this session's hub tool calls show as pane rows (names only); with `off`, none.
- Count actions with C0's rule. Known-subset notice, explicit refresh and complete console follow-up are different endpoints; keep actual counts null until observed.
- A working tested version does not by itself prove a minimum. Record an explicit native version boundary before making that separate claim.

Observed natively on this surface: every leg above, at the qualified head. Not covered by this receipt: compact rows (not drawn by this terminal), doctor's old-hub and not-placed outcomes, notification cancel and display (fixtures), a minimum version (2.1.335 is the oldest version observed, not a boundary), and installs other than the pinned url source and this repository's marketplace entry.
