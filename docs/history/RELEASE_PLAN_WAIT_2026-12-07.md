# Release: a waiting plan says it is waiting — 7 December 2026

**Deployed 7 December 2026 at 03:59:27 UTC**, on the owner's instruction ("make sure the app is optimized for performance and robust user demand if we go viral"). The deployed commit is `bbfdb53f3ce46d63ee6fb821756bee940210d96f`, the merge of [PR #179](https://github.com/jdhart81/verge-common/pull/179) on `main`.

## What changed

- **A scored plan that is waiting in line says so** (`lib/plan-wait.mjs`, PW1 to PW5). The screen states no place in line, because the planning service reports none. A plan being worked out counts its layouts and gives an "about" estimate at ten minutes each. The screen no longer says "a few minutes".
- **A full line is refused in plain words**: the plan was not started, nothing was lost, and when to try again.
- **One dropped answer no longer loses a plan.** A status question that fails is asked again; the screen gives up after five failures in a row, or at once when the planning service says the job is gone.
- **`scripts/signed-in-load.mjs`** (SL1 to SL3): a loopback-only measurement of signed-in requests. Its figures from the hosted hardware are in `docs/CAPACITY.md`.
- Also carried: #178 (the previous release's receipt).

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `bbfdb53f3ce46d63ee6fb821756bee940210d96f` on `main` |
| Previous production | `2fa6aa91d634b6acc22709742c6a6b6abb50442a` on `main` |
| Source archive      | codeload tarball, SHA-256 `218f7e205c2f0c3728496ce051f43639c0689a5b658a3ae79c2eba1845a5a71d`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261207-wait-bbfdb53`, `sha256:1d640043c2e507e82ff16912d901fe1dd0d3e591c153b03a323a3c39765292de`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `bbfdb53f3ce46d63ee6fb821756bee940210d96f` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-wait-20261207T035827Z` (the `2fa6aa9` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-07T03-58-28-796Z-zAy1n5` at preparation, `/backups/2026-12-07T03-59-25-928Z-muaanD` just before the switch and `/backups/2026-12-07T04-00-46-075Z-pJcPe7` after it; all three restore checks passed with database integrity ok |
| Server receipt      | `/opt/vergecommon/deployments/wait-20261207T035827Z/` (root only) |
| Release script      | `/root/v0138-wait.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `2fa6aa9` and the run name changed; no other difference |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 85% used (12 GB free) |

## Checks

- Before release: `npm test` 724 pass, 0 fail (new: `tests/plan-wait.test.mjs`, five tests, and `tests/signed-in-load.test.mjs`, three); lint, typecheck and the self-hosted build clean; CI green on the pull request, and the merge commit has the same tree as the checked branch.
- In a browser against a local build, with the planning service's answers stood in: a resumed plan showed "Waiting its turn" and "Not started yet" once the status said queued; it stayed on screen through two failed answers; it showed "1 of 2 done, about 10 minutes left" when running; it stayed through four failures in a row and returned to "Which land?" with the service's message on the fifth.
- Signed-in requests measured on this server in a throwaway copy of the previous build (one processor shared with the measuring script, no network, empty data, a synthetic co-op of 12 lots): the member's screen 29 ms median, the co-op record 18 ms, a saved change 35 ms, and 64 co-op records a second at 20 at a time with a 280 ms median. The throwaway copy and its files were removed.
- Staging: network none, no host ports, no secrets, empty data; healthy at `bbfdb53`; anonymous `tools/list` returned exactly the five public tools.
- After the switch, from outside: `/healthz` ok at `bbfdb53`; `/`, `/woodland/`, `/privacy/` and `/network/` return 200; anonymous `tools/list` returns five tools. From inside the app container the design service still answers, and the built app holds the new waiting words.

## Not checked

- No plan was queued on production to see the waiting words there. Doing so needs two scored plans at once from a signed-in member.
- A full line (sixteen plans waiting) was not produced on production; the refusal's wording is tested against the server code with a stood-in planning service.
- Signed-in load was measured with one small co-op. Large co-ops and many members writing at once are not measured.

## Rollback

On the server: `bash /root/v0138-wait.sh rollback 20261207T035827Z`. It restores `vergecommon-pre-wait-20261207T035827Z`, which runs `2fa6aa9`.

## Production baseline

**Completed 7 December 2026 at 04:00:53 UTC, observed live (`2026-12-07T04:00:53.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `bbfdb53f3ce46d63ee6fb821756bee940210d96f` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `bbfdb53f3ce46d63ee6fb821756bee940210d96f` |
