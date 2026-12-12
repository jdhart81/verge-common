# Release: the neighbor-to-neighbor loop — 12 December 2026

**Deployed 12 December 2026 at 19:16:49 UTC**, on the owner's instruction ("find a way for organic viral growth of the app", with the standing "merge and deploy as needed"). The deployed commit is `8f133492219372b976ead89536e5fa9cb0f0b3b5`, the merge of [PR #221](https://github.com/jdhart81/verge-common/pull/221) on `main`.

## What changed

- **Try from a co-op page (VG1, VG4).** Every public co-op page offers "Try it on your woods", which leads to `/try/?coop=<id>`. The try page reads the co-op's public name on the server and still sends nothing itself.
- **Join with that land (VG2).** After the sketch, "Join <co-op> with this land" keeps only the outline in that tab, goes through sign-up and back to the co-op. Join opens the workspace, and the short start comes up with the sketch already filled in.
- **Show a neighbor (VG3).** After any sketch there are ready words and a link to the same two-minute try. The visitor shares it; the app posts nothing.
- **Try counts (VG5).** Tries are counted per day by kind (plain, from a share, from a co-op page), with no cookie, address or person kept. The weekly counts report them as `tries`.
- **Agents (VG6).** `vergecommon_capabilities` gives `for_a_landowner.try_without_account`.
- **Fixes found on the walk:**
  - An open join from the public page now opens the workspace.
  - A new member adds their own land before the invite step (WJ1).
  - The shared activity page uses the shared header and footer.

No environment change and no schema change. The try counts use the existing `link_visits` table, with keys that no co-op link can take. The version stays 0.11.0.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `8f133492219372b976ead89536e5fa9cb0f0b3b5` on `main` |
| Previous production | `5435450af1770189ddc4cab816ae0966ab8463ce` on `main` |
| Source archive      | codeload tarball, SHA-256 `80bd5df12eb4d779952e4f0be0f676d5b24df62583089b408372419bfd05d679`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261212-loop-8f13349`, `sha256:d00ab33e7d003bc4388f43c7b16644760775eb9392ddb5d2ef38ad7d9bba4e5a`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `8f133492219372b976ead89536e5fa9cb0f0b3b5` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the four Pro settings and every other name unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-loop-20261212T191605Z` (the `5435450` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-12T19-16-06-045Z-nWjihL` at preparation, `/backups/2026-12-12T19-16-48-440Z-9IEX7M` just before the switch and `/backups/2026-12-12T19-19-14-122Z-UQVjUS` after it; restore checks passed (after the switch: database integrity ok, 12 workspaces, 3 accounts) |
| Server receipt      | `/opt/vergecommon/deployments/loop-20261212T191605Z/` (root only) |
| Release script      | `/root/v0156-loop.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `5435450` and the run name changed |
| MCP Registry        | Not republished |

## Checks

- **Before release:**
  - `npm test` 883 pass, 0 fail; lint and typecheck clean.
  - CI green on #221: `check`, `container`, `ios`, `imagery`, `gitleaks`.
- **Walked on a local build with two synthetic people.** A signed-out neighbor:
  1. opened a public, open co-op's page and followed "Try it on your woods";
  2. drew their woods and saw the sketches;
  3. got the neighbor words with `from=share`;
  4. joined through sign-up, landed in the workspace with the outline filled in, saved the land;
  5. then saw "Invite the neighbors next to your land" as the next step.
- **On production, from outside:**
  - `/try/?coop=<Mad River Valley Woods>` says "together with Mad River Valley Woods".
  - An unknown co-op id falls back to a plain try.
  - `vergecommon_capabilities` returns `try_without_account: https://vergecommon.com/try/`.
  - The weekly counts show `tries` (`fromCoopPage: 2`; both from these checks).

## Not checked

- Safari and Firefox.
- A real neighbor's sign-up on production.

## Rollback

On the server: `bash /root/v0156-loop.sh rollback 20261212T191605Z`. It restores `vergecommon-pre-loop-20261212T191605Z`, which runs `5435450`.

## Production baseline

**Completed 12 December 2026 at 19:16:51 UTC, observed live (`2026-12-12T19:16:51.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `8f133492219372b976ead89536e5fa9cb0f0b3b5` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `8f133492219372b976ead89536e5fa9cb0f0b3b5` |
