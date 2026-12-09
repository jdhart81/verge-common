# Release: the neighbor loop — 9 December 2026

**Deployed 9 December 2026 at 02:34:47 UTC**, on the owner's instruction (build the neighbor loop; the project grows outward from local connected nodes). The deployed commit is `ccf5f8b6c11f6fd8752bc6ece06230adee4ee389`, the merge of [PR #206](https://github.com/jdhart81/verge-common/pull/206) on `main`.

## What changed

A walk as two neighboring landowners found where the path from one landowner to the next stalled. `lib/neighbor-loop.mjs` (NL1 to NL6):

| Step | Before | Now |
| ---- | ------ | --- |
| Coming back to the workspace | A list, with a form for starting another co-op | Straight into the member's one co-op; the list opens from "All co-ops" |
| Following an invitation with no account | Only "Sign in" | "Create an account" first, "Sign in" second |
| Asking to join | Member name typed a second time | Starts as the account's name |
| A request to join waiting | Nothing told the steward | It is the steward's next step |
| The invited neighbor adding land | The long parcel form, then a separate outline screen | The short start, inside that co-op: name it, draw it, confirm |
| Members list in a private co-op | "Share the public co-op link" | Says a steward makes a single-use invitation |

- Home page (HS5): "Plan my land" also sits under the headline, in the first view.
- Also carried: #205 (the previous release's receipt). Design and Manage Pro stays switched off.

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `ccf5f8b6c11f6fd8752bc6ece06230adee4ee389` on `main` |
| Previous production | `b97af8c2d4e14ba4ef0193d197e41a9156342365` on `main` |
| Source archive      | codeload tarball, SHA-256 `40909db9ab44da4010328cd648967c4b06d7b4ad414f76da48694ee6d4af9c8e`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261209-neighbor-ccf5f8b`, `sha256:60a55f6bbd2bf16cc6056785f6018e2c4f29bfa3f6c44e74f1915e57d0eff251`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `ccf5f8b6c11f6fd8752bc6ece06230adee4ee389` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-neighbor-20261209T023408Z` (the `b97af8c` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-09T02-34-09-185Z-MGtMgk` at preparation, `/backups/2026-12-09T02-34-46-751Z-ZPXe1S` just before the switch and `/backups/2026-12-09T02-35-32-036Z-Wy0q6Y` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/neighbor-20261209T023408Z/` (root only) |
| Release script      | `/root/v0150-neighbor.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `b97af8c` and the run name changed; no other difference (checked with `diff`) |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 79% used. Each release keeps its predecessor's image for rollback |

## Checks

- Before release: `npm test` 813 pass, 0 fail; lint and typecheck clean; the self-hosted build builds; CI `check` green on the pull request, and the merge commit has the same tree as the checked branch.
- In a browser on a local build, as two neighbors end to end: the first starts, keeps and shares a woods sketch and makes an invitation; the second follows it, creates an account, asks to join with the name already filled, is approved from the first's next step, lands in the co-op, adds land by the short start (still one co-op, a place of their own, only their own parcel visible to them) and sees the plan the first shared. No script error on either side.
- Staging: network none, no host ports, no secrets, empty data.
- **On production, in a browser, signed out:** "Plan my land" is in the first view under the headline and leads to sign-up and then the workspace; the join page offers "Create an account" and "Sign in", and "Create an account" returns to the join page.

## Not checked

- The signed-in loop on production; it needs two accounts there. It was run on a local build.
- Safari and Firefox.

## Rollback

On the server: `bash /root/v0150-neighbor.sh rollback 20261209T023408Z`. It restores `vergecommon-pre-neighbor-20261209T023408Z`, which runs `b97af8c`.

## Production baseline

**Completed 9 December 2026 at 02:35:04 UTC, observed live (`2026-12-09T02:35:04.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `ccf5f8b6c11f6fd8752bc6ece06230adee4ee389` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `ccf5f8b6c11f6fd8752bc6ece06230adee4ee389` |
