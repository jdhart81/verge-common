# Release receipt: pick your part of the valley (28 December 2026)

**Deployed 28 December 2026 at 22:45:42 UTC (5:45 pm in Vermont).** The deployed commit is `da2241f1c7da3b11219385a7aee59843ad36caf0` on `main`, which carries [#357](https://github.com/jdhart81/verge-common/pull/357), the build number of the store packages (#355) and one receipt (#356).

## After the switch

- Launch gate: 25 pass, 0 fail, 9 manual.
- One reviewed valley plan was put on the server (`self-hosted/valley-plans.mjs`), and its co-op's corridor design was set to the published design. The plan file is not in this repository (VP1).
- Looked at on the live site: the valley, public property lines, and the pieces on one property. Nothing was saved.
- The guide's outside model answered seven sentences from the server: five became fixed actions, and a question about the weather and an instruction to promise money became none.

## Checks before the merge

- 1,149 website tests. The iPhone walk and the Android walk each added a part, found it on the server and took it back.
- GitHub's iPhone check never got a machine and was cancelled. The same core tests, build and walks passed on a Mac.
- Not tried on a real phone.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `da2241f1c7da3b11219385a7aee59843ad36caf0` on `main` |
| Previous production | `7c975dbd31dc7c7a37c68dd7f3c1bb6088d09291` on `main` |
| Source archive | SHA-256 `5636a4ef452a7b4081a5731e1a9b64da10943c1732cc14e6e8921e131ce78865`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261228-valley-da2241f`, `sha256:e213fc3df22a31752da0a6ab7be3b0875ea9326ee0de2770cac8f0a7980e6e86` |
| Backups | Restore checks passed at preparation and immediately before the switch (`/backups/2026-12-28T22-45-41-439Z-Z4RUS1`) |
| Stage | No network, empty data: healthy, anonymous tools unchanged, `/woodland/` open |
| Rollback container | `vergecommon-pre-valley-20261228T224155Z`, stopped, no restart policy |
| Release script | `/root/v0205-valley.sh` (the previous release's script with the release name and the expected previous commit changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

`bash /root/v0205-valley.sh rollback 20261228T224155Z`. If anyone has added a part by then, take `openParts` out of the co-op records first: the older release does not know to keep them from other members.
