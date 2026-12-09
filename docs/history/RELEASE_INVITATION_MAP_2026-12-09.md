# Release: the corridor map an invitation can carry — 9 December 2026

**Deployed 9 December 2026 at 12:21:00 UTC**, on the owner's instruction (keep building; the project grows outward from local connected nodes). The deployed commit is `11ba3141764116beb040dfe473b1967d99bfc5db`, the merge of [PR #208](https://github.com/jdhart81/verge-common/pull/208) on `main`.

## What changed

A steward making a single-use invitation can choose to let that neighbor see the co-op's mapped corridor before joining. The neighbor opens the link, draws the edges of their woods, and sees them against the corridor: a picture, the share that lies on it, and the ready corridor sketches. `lib/invitation-map.mjs` (IM1 to IM7):

- The choice is off unless the steward ticks it, and is offered only once the co-op has a reviewed corridor map. Stewards see which invitations show the map.
- What is sent is the corridor shapes of the latest reviewed map and nothing else: no member, parcel, outline of anyone's land, name or draft map.
- Only a live invitation opens it, and every refusal reads the same.
- The neighbor's outline stays in their browser and is never sent. They can keep it in the browser tab for when they add their land after joining.
- Looking writes nothing and does not use the invitation up. `/api/invitation-map` is the one API request a signed-out visitor may post; it checks the origin and is limited to 30 per visitor per ten minutes. Every other signed-out write is still refused.
- Invitations gain a `map` flag, false on every existing invitation.
- Also carried: #207 (the previous release's receipt). Design and Manage Pro stays switched off.

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `11ba3141764116beb040dfe473b1967d99bfc5db` on `main` |
| Previous production | `ccf5f8b6c11f6fd8752bc6ece06230adee4ee389` on `main` |
| Source archive      | codeload tarball, SHA-256 `b0cb170c1594d7e147f282f659bdf65dc0e132c994fc74746ac71c894f383023`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261209-invmap-11ba314`, `sha256:171bc63642bdb1527d917d8e065cde7588e78f9adf2ed33e38b043f01951da62`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `11ba3141764116beb040dfe473b1967d99bfc5db` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-invmap-20261209T122006Z` (the `ccf5f8b` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-09T12-20-07-970Z-NsI6du` at preparation, `/backups/2026-12-09T12-20-59-159Z-RzG1BA` just before the switch and `/backups/2026-12-09T12-21-19-199Z-CE7tQQ` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/invmap-20261209T122006Z/` (root only) |
| Release script      | `/root/v0151-invmap.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `ccf5f8b` and the run name changed; no other difference (checked with `diff`) |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 79% used. Each release keeps its predecessor's image for rollback |

## Checks

- Before release: `npm test` 821 pass, 0 fail; lint and typecheck clean; the self-hosted build builds; CI `check` green on the pull request, and the merge commit has the same tree as the checked branch.
- In a browser on a local build, as a steward and three invited visitors: the choice is hidden until a reviewed corridor map exists, off by default, and listed for stewards; an invitation made without the choice, and one made before a map existed, show no map; with the choice, the invited visitor drew woods and saw the picture, the share on the corridor and the sketches; the page posted the invitation alone, never the outline; woods far from the corridor are told so; a wrong link, another origin and a used invitation are refused. The local corridor map was a synthetic one placed in the local data, at no real place. No script error.
- Staging: network none, no host ports, no secrets, empty data.
- **On production, signed out:** the join page loads; a map request with an unknown co-op and link answers "not shared"; another signed-out write is refused with 401.

## Not checked

- The signed-in steward path and a real shared map on production; they need a co-op there with a reviewed corridor map. They were run on a local build.
- Safari and Firefox.

## Rollback

On the server: `bash /root/v0151-invmap.sh rollback 20261209T122006Z`. It restores `vergecommon-pre-invmap-20261209T122006Z`, which runs `ccf5f8b`.

## Production baseline

**Completed 9 December 2026 at 12:21:30 UTC, observed live (`2026-12-09T12:21:30.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `11ba3141764116beb040dfe473b1967d99bfc5db` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `11ba3141764116beb040dfe473b1967d99bfc5db` |
