# Release: the landowner answers for their own land — 7 December 2026

**Deployed 7 December 2026 at 00:41:09 UTC**, under the owner's standing instruction ("keep building all of the functions and features as needed keep me updated", then "ok continue as needed"). The deployed commit is `836ed2ba8d0b1b7abf101072e73b2bece6b4d42c`, the merge of [PR #171](https://github.com/jdhart81/verge-common/pull/171) on `main`.

## What changed

- **A consent a steward records for land another member recorded is a proposal.** Only that member can accept or decline it; nobody can review it before they accept; declining always works. A member's own consent, land a steward recorded for an owner who is not a member, and consents recorded before this release are unchanged.
- **The public co-op directory may be indexed** ([PR #170](https://github.com/jdhart81/verge-common/pull/170), owner's decision): `robots.txt` no longer blocks `/network`, and the sitemap lists `/network/`.
- Also carried: #169 (the previous release's receipt).

No environment change, no schema change, no new secret. Consent records gain the statuses `proposed` and `declined`; existing records are untouched. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `836ed2ba8d0b1b7abf101072e73b2bece6b4d42c` on `main` |
| Previous production | `176f79ad3bb345fa0f4c8e351977851c6fa0ecf7` on `main` |
| Source archive      | codeload tarball, SHA-256 `4b40009d0868d2ea1e7d4dd3611c11236d80cdda3958af29fc49d8cef944a87f`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261207-owner-836ed2b`, `sha256:b75387f204d08f03930d44b1c99ff812ed1d302519657499b7ea406cab75cd99`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `836ed2ba8d0b1b7abf101072e73b2bece6b4d42c` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 28 environment names unchanged (`VERGE_WOODLAND_DFM=1` carried over). Mounts and networks identical. A file `anthropic-api-key` now sits in the secrets directory, placed there by the owner; no setting points at it and nothing reads it |
| Rollback container  | `vergecommon-pre-owner-20261207T004026Z` (the `176f79a` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-07T00-40-27-115Z-n0UVp1` at preparation, `/backups/2026-12-07T00-41-08-176Z-Tu3GcN` just before the switch and `/backups/2026-12-07T00-43-30-609Z-06BXG1` after it; all three restore checks passed with production unchanged and database integrity ok |
| Server receipt      | `/opt/vergecommon/deployments/owner-20261207T004026Z/` (root only) |
| Release script      | `/root/v0134-owner.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `176f79a` and the run name changed; no other difference. Preparation, staging and the switch ran as one chain, each step starting only if the one before passed |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |

## Checks

- Before release: `npm test` 705 pass, 0 fail (new: `tests/landowner-consent.test.mjs`, LC1 to LC5); lint and typecheck clean; CI green on the pull request, and the merge commit has the same tree as the checked branch (which already held #170).
- Staging: network none, no host ports, no secrets, empty data; healthy at `836ed2b`; anonymous `tools/list` returned exactly the five public tools; `/woodland/` open.
- After the switch, from outside: `/healthz` ok at `836ed2b` with `appleClientSecret` `ok`; `/`, `/woodland/`, `/privacy/`, `/robots.txt` and `/sitemap.xml` return 200; `robots.txt` has no `/network` line and the sitemap lists `/network/`; anonymous `tools/list` on `/mcp` returns five tools.

## Not checked

- The accept and decline buttons were not used signed-in on production; they were used in a browser on a local build with a synthetic co-op.
- Whether any production co-op holds a consent that a steward recorded for another member's land before this release was not looked at; such records keep their status.

## Rollback

On the server: `bash /root/v0134-owner.sh rollback 20261207T004026Z`. It restores `vergecommon-pre-owner-20261207T004026Z`, which runs `176f79a`. A consent saved as `proposed` or `declined` after the switch stays in the data; the older build shows those statuses as text and cannot review them.

## Production baseline

**Completed 7 December 2026 at 00:43:31 UTC, observed live (`2026-12-07T00:43:31.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `836ed2ba8d0b1b7abf101072e73b2bece6b4d42c` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `836ed2ba8d0b1b7abf101072e73b2bece6b4d42c` |
