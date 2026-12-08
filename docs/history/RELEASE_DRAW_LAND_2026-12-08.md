# Release: draw land on a map, and a scored plan in plain words — 8 December 2026

**Deployed 8 December 2026 at 01:00:18 UTC**, on the owner's instruction ("keep building as needed"). The deployed commit is `eec7b0b63eb9e5c5e1a117006f17dd3e8a076868`, the merge of [PR #189](https://github.com/jdhart81/verge-common/pull/189) on `main`, which also carries [PR #188](https://github.com/jdhart81/verge-common/pull/188).

## What changed

- **Draw land by tapping its corners** (`lib/draw-land.mjs`, DP1 to DP5; #188). The short start's outline step is a map the member taps, with Undo, Start again and the size in acres and hectares. An aerial photo loads from the Geological Survey only when the member asks for it, after a note saying who will see what. The coordinate editor stays underneath and edits the same outline. A shape over 20,000 hectares, which is a tap made before zooming in, is refused.
- **A scored plan in plain words** (`lib/plan-words.mjs`, RW1 to RW5; #189). The engine's own numbers in acres and hectares, feet and dollars, in reading order, each with its label kept. Unknown figures are shown as the engine stated them. The design score is said not to be income. A finished plan shows the layout's drawing when the ready layouts are still on screen.
- Also carried: #187 (the previous release's receipt).

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `eec7b0b63eb9e5c5e1a117006f17dd3e8a076868` on `main` |
| Previous production | `389d4ee35795fff278947be40433266220055ea8` on `main` |
| Source archive      | codeload tarball, SHA-256 `184868d19b84989099bfa5fbdc01e31d7b8ac0660db9a4fbd3312bd9a91cc51d`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261208-draw-eec7b0b`, `sha256:769dd9fd866b003d9cc5b5b9f94cbcb223a03f003fd0774c7ba2fa9042cb72ca`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `eec7b0b63eb9e5c5e1a117006f17dd3e8a076868` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-draw-20261208T005934Z` (the `389d4ee` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-08T00-59-35-010Z-bqlpqA` at preparation, `/backups/2026-12-08T01-00-16-856Z-WS0xPM` just before the switch and `/backups/2026-12-08T01-00-44-205Z-UK8LRf` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/draw-20261208T005934Z/` (root only) |
| Release script      | `/root/v0142-draw.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `389d4ee` and the run name changed; no other difference |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 75% used (20 GB free) |

## Checks

- Before release: the full suite passed on each branch (743 tests with #188; five more with #189); lint, typecheck and build clean; CI green on both pull requests, and the final merge commit has the same tree as the checked branch.
- In a browser on a local build of #188: no request left the page before "Show the map"; none went to the Geological Survey before "Aerial photo" and four after; four taps on the photo gave "4 corners, about 53.9 acres (21.8 hectares)"; the short start then opened Plan my land for the drawn land. Taps at regional zoom gave millions of acres, which is why the size limit exists.
- The plain words are tested against the figures of a real hedge plan returned by the engine on 7 December.
- Staging: network none, no host ports, no secrets, empty data; healthy at `eec7b0b`; anonymous `tools/list` returned exactly the five public tools.
- After the switch, from outside: `/healthz` ok at `eec7b0b`; `/`, `/woodland/`, `/privacy/` and `/network/` return 200; anonymous `tools/list` returns five tools. From inside the app container the design service answers and the built app holds the new drawing words.

## Not checked

- The plain-words result was not seen in a browser; a scored plan takes about ten minutes of the planning processor. It is covered by tests of the words and of the two screens' data.
- Neither change was used on production, which needs an account there.
- The aerial photo covers the United States only.

## Rollback

On the server: `bash /root/v0142-draw.sh rollback 20261208T005934Z`. It restores `vergecommon-pre-draw-20261208T005934Z`, which runs `389d4ee`.

## Production baseline

**Completed 8 December 2026 at 01:00:33 UTC, observed live (`2026-12-08T01:00:33.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `eec7b0b63eb9e5c5e1a117006f17dd3e8a076868` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `eec7b0b63eb9e5c5e1a117006f17dd3e8a076868` |
