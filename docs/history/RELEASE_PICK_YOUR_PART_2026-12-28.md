# Release receipt: pick your part of the valley (28 December 2026)

- **Commit:** `da2241f1c7da3b11219385a7aee59843ad36caf0` (#357). Before it: `7c975db`.
- **Source archive SHA-256:** `5636a4ef452a7b4081a5731e1a9b64da10943c1732cc14e6e8921e131ce78865`, the same on the server and worked out apart from it.
- **Image:** `sha256:e213fc3df22a31752da0a6ab7be3b0875ea9326ee0de2770cac8f0a7980e6e86`.
- **Run:** `20261228T224155Z`, with `/root/v0205-valley.sh` (a copy of the last release script with its name and the expected commit changed).
- **Backups:** `2026-12-28T22-41-56-143Z-m6VEHg` before the build and `2026-12-28T22-45-41-439Z-Z4RUS1` before the switch. Both passed the restore check.
- **Stage:** no network, empty data. Healthy, anonymous tools unchanged, `/woodland/` open.
- **Switched:** 22:45:42 UTC. Only the image and `VERGE_BUILD_COMMIT` changed. One writer.

## After the switch

- Launch gate: 25 pass, 0 fail, 9 manual.
- One reviewed valley plan was put on the server (`self-hosted/valley-plans.mjs`), and its co-op's corridor design was set to the published design. The plan file is not in this repository (VP1).
- Looked at on the live site: the valley, public property lines, and the pieces on one property. Nothing was saved.
- The guide's outside model answered seven sentences from the server: five became fixed actions, and a question about the weather and an instruction to promise money became none.

## Checks before the merge

- 1,149 website tests. The iPhone walk and the Android walk each added a part, found it on the server and took it back.
- GitHub's iPhone check never got a machine and was cancelled. The same core tests, build and walks passed on a Mac.
- Not tried on a real phone.

## Undo

`bash /root/v0205-valley.sh rollback 20261228T224155Z`. If anyone has added a part by then, take `openParts` out of the co-op records first: the older release does not know to keep them from other members.
