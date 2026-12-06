# Release: Apple client secret renews itself — 6 December 2026

**Deployed 6 December 2026 at 00:49:32 UTC**, on the owner's instruction ("Yes, deploy now"). The deployed commit is `a7df64564037e5d3648dafd5cb7ceb6ab8847f17`, the merge of [PR #142](https://github.com/jdhart81/verge-common/pull/142) on `main`.

## What changed

- **The Sign in with Apple client secret saved in Supabase is renewed by the running app.** At startup and every 6 hours it signs a 180-day secret with the mounted Apple key, proves Apple accepts it, saves only `external_apple_secret` through the Supabase Management API, and renews below 150 days left or at once if Apple rejects it. `/healthz` reports `appleClientSecret`; launch gate BL-08 reads that report instead of a typed-in date. See [Apple client secret renewal](../../self-hosted/SUPABASE_SIGN_IN.md#apple-client-secret-renewal). Closes the cause of issue #131.
- Also carried, merged since the 1 December release: #124 (receipt), #128 (DFM definition alignment), #129, #132, #133 (field designs), #130 (iOS 1.0.0 docs), #134 (owner consent for designs), #135, #136 (local helpers), #138 (hosted plan), #139 (helper profiles), #140 (make-it-last screen).

One environment change: `VERGE_SUPABASE_MANAGEMENT_TOKEN_FILE` added, pointing to a root-only file in the existing read-only secrets mount. No schema change, no new dependency. The version stays 0.11.0. Environment values and secrets are not recorded here.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `a7df64564037e5d3648dafd5cb7ceb6ab8847f17` on `main` |
| Previous production | `2a41735e9db3117eb782790693d7ff7fbee55bf1` on `main` |
| Source archive      | codeload tarball, SHA-256 `062e1d20de1302c4829082d5eecb3f9fc4e842b9b4578a104aca9fc9f5caae01`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261206-apple-a7df645`, `sha256:bd4158eb12b2af4d255df3d55d0dad4a3f8974a4838695fd27228f7afbd29388`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `a7df64564037e5d3648dafd5cb7ceb6ab8847f17` and `appleClientSecret.status` `ok` |
| Settings            | Image, `VERGE_BUILD_COMMIT` and the added `VERGE_SUPABASE_MANAGEMENT_TOKEN_FILE` changed; the other 27 environment names unchanged (`VERGE_WOODLAND_DFM=1` carried over). Mounts and networks identical; the token file sits in the existing `/opt/vergecommon/secrets` mount, so no mount was added |
| Supabase token      | Scoped access token `vergecommon-apple-renewal-v2`: project `tizcemlockjetjaqnnlt` only, Project settings and Auth config read and write, no expiry. Auth config alone is not enough: the save returns 403 |
| Rollback container  | `vergecommon-pre-apple-20261206T004840Z` (the `2a41735` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-06T00-48-41-678Z-1RkyHq` at preparation, `/backups/2026-12-06T00-49-32-115Z-OshY38` just before the switch and `/backups/2026-12-06T00-50-02-793Z-Gado2s` after it; all three restore checks passed with database integrity ok |
| Server receipt      | `/opt/vergecommon/deployments/apple-20261206T004840Z/` (root only) |
| Release script      | `/root/v0120-apple.sh`, a copy of `/root/v0110-nocut.sh` with the expected production commit set to `2a41735`, the one added setting, and the config check allowing exactly that setting |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |

## Checks

- Before release: `npm test` 614 pass, 0 fail (new: `tests/apple-secret-renewal.test.mjs`, updated `tests/launch-gate.test.mjs`); lint and typecheck clean; CI green on the PR.
- Before deploy, a one-off renewal with the PR's module ran inside the production container (no container, image or environment change): Apple accepted the new secret and Supabase saved it, valid until 2027-06-04.
- Staging: network none, no host ports, no secrets, empty data; healthy at `a7df645`; anonymous `tools/list` returned exactly the five public tools; `/woodland/` open.
- After the switch, from outside: `/healthz` ok at `a7df645` with `appleClientSecret` `ok` (renewed at startup 2026-12-06 00:49:37 UTC, valid until 2027-06-04 00:49:34 UTC); `/`, `/woodland/` and `/privacy/` return 200; the Supabase Apple authorize URL redirects 302 to `appleid.apple.com` with `client_id=com.vergecommon.web`; container logs show "Apple client secret renewed" and no `ALERT` line; `scripts/launch-gate.mjs --expect-commit a7df645…`: 25 pass, 0 fail, 9 manual, with BL-08 Apple client secret passing on the app's own report.

## Not checked

- A full Apple sign-in round trip with a real Apple account was not run.
- The new field design, helper and hosted plan screens were not clicked through in a browser on production.

## Rollback

On the server: `bash /root/v0120-apple.sh rollback 20261206T004840Z`. It restores `vergecommon-pre-apple-20261206T004840Z`, which runs `2a41735`. Rolling back stops automatic renewal; the secret already saved in Supabase stays valid until 2027-06-04.

## Production baseline

**Completed 6 December 2026 at 00:51:11 UTC, observed live (`2026-12-06T00:51:11.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `a7df64564037e5d3648dafd5cb7ceb6ab8847f17` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `a7df64564037e5d3648dafd5cb7ceb6ab8847f17` |
