# Source of `companion-cli-v1.json`

`companion-cli-v1.json` in this folder is a byte-for-byte copy of `docs/contracts/companion-cli-v1.json` in STAIxBWLB/agent-hub.

- Copied from: agent-hub tag `v0.52.0`, commit `bae3e6748debade34c23da435e06c8b6ecca049b`, on 2026-12-05.
- ahub version: 0.52.0.
- SHA-256 of the copy: `d5675405e514cab3429a209f8b660859ef1501f78ad0018cacdc4f6516475255`.
- Additions since the first copy, all optional and within v1: `peers.<id>.context`, `.freshness`, `.used` and the `nullable-fraction` type (ahub 0.40.0, agent-hub#1511); `peers.<id>.detached`, `.cause`, `.command` (ahub 0.47.0). A reader that does not touch them behaves as before.
- History: the first copy (agent-hub PR #1388 head `0c427dd06a600fb0003977a8bde75bec097eb3e9`, SHA-256 `ea99c0227061234b54d20deb8a0ad4aaa3266643e611ae6baa7f410f57cd8cb8`) was taken before #1388 merged and is byte-equal to the file released in ahub 0.37.0.

Never edit the JSON to suit this repository. A change belongs to agent-hub; a new contract version (`companion-cli-v2.json`) arrives here by `hub_task_handoff`. `test/companion-cli-contract.test.ts` checks the reader (`hooks/status.ts`, `hooks/attention.ts`) against it.
