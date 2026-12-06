# Release: the home page matches the app — 6 December 2026

**Deployed 6 December 2026 at 22:54:58 UTC**, on the owner's instruction ("update the website so the two experiences sync"). The deployed commit is `aa589a56c6c5d022dcf77d7ee8f8249d348d5ed7`, the merge of [PR #163](https://github.com/jdhart81/verge-common/pull/163) on `main`.

## What changed

- **The public home page tells the app's story.** Its first action is Plan my land; its three steps are the app's own next steps (add your land, invite a neighbor, start your first project); a Plan my land section says what works today in the app's words; four landscapes (woodland, grassland, wetland, dry country) are shown as illustrations with a line saying what the planning tools cover; the closing band uses the app's tones.
- Also carried: #162 (the previous release's receipt). No change to the app's signed-in screens.

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `aa589a56c6c5d022dcf77d7ee8f8249d348d5ed7` on `main` |
| Previous production | `4d5eb1b3f4408c609e4d2d051d0d9ab0eec0b10e` on `main` |
| Source archive      | codeload tarball, SHA-256 `d0b4d8ea982195efa98f69798c278778d348aa1d28802b35519b1a67ca54650c`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261206-home-aa589a5`, `sha256:2a79a942574adbd032f397b5c067fa15d59cbb18289e5500c6232e05bff2571a`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `aa589a56c6c5d022dcf77d7ee8f8249d348d5ed7` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 28 environment names unchanged (`VERGE_WOODLAND_DFM=1` carried over). Mounts and networks identical |
| Rollback container  | `vergecommon-pre-home-20261206T225354Z` (the `4d5eb1b` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-06T22-53-55-434Z-KSDD6q` at preparation, `/backups/2026-12-06T22-54-57-282Z-gTXgQd` just before the switch and `/backups/2026-12-06T22-55-18-040Z-Fh7sbI` after it; all three restore checks passed with production unchanged and database integrity ok |
| Server receipt      | `/opt/vergecommon/deployments/home-20261206T225354Z/` (root only) |
| Release script      | `/root/v0131-home.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `4d5eb1b` and the run name changed; no other difference |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |

## Checks

- Before release: `npm test` 687 pass, 0 fail (new: `tests/home-matches-app.test.mjs`, WS1 to WS6); lint and typecheck clean; CI green on the pull request, and the merge commit has the same tree as the checked branch.
- Staging: network none, no host ports, no secrets, empty data; healthy at `aa589a5`; anonymous `tools/list` returned exactly the five public tools; `/woodland/` open. The first staging attempt was cut off by a dropped connection and cleaned itself up; the second ran to the end.
- After the switch, from outside: `/healthz` ok at `aa589a5` with `appleClientSecret` `ok`; `/`, `/woodland/` and `/privacy/` return 200; the home page served carries the Plan my land section, the three step titles and the four landscapes; anonymous `tools/list` on `/mcp` returns five tools.

## Not checked

- The live home page was read as served text, not opened in a browser; it was seen in a browser on a local build at desktop and phone width.
- No signed-in click-through was run on production.

## Rollback

On the server: `bash /root/v0131-home.sh rollback 20261206T225354Z`. It restores `vergecommon-pre-home-20261206T225354Z`, which runs `4d5eb1b`.

## Production baseline

**Completed 6 December 2026 at 22:55:21 UTC, observed live (`2026-12-06T22:55:21.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `aa589a56c6c5d022dcf77d7ee8f8249d348d5ed7` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `aa589a56c6c5d022dcf77d7ee8f8249d348d5ed7` |
