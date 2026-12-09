# Release: the home page's top in a new order — 9 December 2026

**Deployed 9 December 2026 at 00:18:20 UTC**, on the owner's instruction (the headline should be central and wide, then the animation, then the lead line, the buttons and the links). The deployed commit is `078e608ea8191acad16ebf3bf732d166878fe38e`, the merge of [PR #202](https://github.com/jdhart81/verge-common/pull/202) on `main`.

## What changed

- The top of the home page reads in one centred column: "What if conservation were open source?" wide across the page, then the story picture with its six steps, then the lead line, "Plan my land", "Explore the community", "Try a plan without an account" and "Woodland corridors". The two-column arrangement is gone.
- HS1 now checks that order.
- Also carried: #201 (the previous release's receipt). Design and Manage Pro stays switched off.

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `078e608ea8191acad16ebf3bf732d166878fe38e` on `main` |
| Previous production | `13c5445b4d65b1b661c0ca705c24c619212e510d` on `main` |
| Source archive      | codeload tarball, SHA-256 `cbf2ca7eedc0f8aee727624e8a1eeae6bfe1e2642fb2bc83be60f2cf107b16b9`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261209-heroorder-078e608`, `sha256:104f0bfde1d783ea78b940e0c22fb34f89cab7b64fa97688ac43dbff3e86f980`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `078e608ea8191acad16ebf3bf732d166878fe38e` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-heroorder-20261209T001738Z` (the `13c5445` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-09T00-17-39-162Z-7jd3S9` at preparation, `/backups/2026-12-09T00-18-19-051Z-FHAmKh` just before the switch and `/backups/2026-12-09T00-18-45-526Z-GFfscj` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/heroorder-20261209T001738Z/` (root only) |
| Release script      | `/root/v0148-heroorder.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `13c5445` and the run name changed; no other difference (checked with `diff`) |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 79% used. Each release keeps its predecessor's image for rollback |

## Checks

- Before release: `npm test` 800 pass, 0 fail; lint, typecheck and the self-hosted build clean; CI `check` green on the pull request, and the merge commit has the same tree as the checked branch.
- In a browser on a local build: a desktop and a phone screen.
- Staging: network none, no host ports, no secrets, empty data.
- **On production, in a browser, signed out:** the headline is centred, the picture follows it and the lead and "Plan my land" follow the picture; "Plan my land" still leads to sign-up and then the workspace. No script error.

## Not checked

- Safari and Firefox.
- On a laptop screen "Plan my land" now sits below the first view, under the picture. Whether that costs sign-ups has not been measured.

## Rollback

On the server: `bash /root/v0148-heroorder.sh rollback 20261209T001738Z`. It restores `vergecommon-pre-heroorder-20261209T001738Z`, which runs `13c5445`.

## Production baseline

**Completed 9 December 2026 at 00:18:32 UTC, observed live (`2026-12-09T00:18:32.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `078e608ea8191acad16ebf3bf732d166878fe38e` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `078e608ea8191acad16ebf3bf732d166878fe38e` |
