# Release: a waiting plan says how many are ahead — 7 December 2026

**Deployed 7 December 2026 at 05:03:30 UTC**, on the owner's instruction ("make sure the app is optimized for performance and robust user demand if we go viral"). The deployed commit is `350f50fc6cdafef9e04a56bfcb659a4aafad8ec0`, the merge of [PR #181](https://github.com/jdhart81/verge-common/pull/181) on `main`.

## What changed

- **A waiting plan states its place when the planning service reports one** (`lib/plan-wait.mjs`, PW1 revised): "yours is next", or "3 plans are ahead of yours, so it should start in about 70 minutes." The time is an estimate at ten minutes a layout. With no count from the service the screen says only that the plan is in line.
- **The planning services were rebuilt at 04:55 UTC** from contour-alley-designer `dc49bb4971e0094adf33131e05ec06973dadd3af` ([#38](https://github.com/viridisconservation/contour-alley-designer/pull/38), SV10): a job that has not started reports `ahead` and `layouts_ahead`. Engine 0.7.0, no figure changed. Image `contour-design-service:20261207-dc49bb4`, `sha256:9cf89d228fac0866a82e0ec9b9afb819ea34a9b3164c8f3809a652d9e9775f6c`, source archive SHA-256 `f51a78975a5ab170a9f32b4e31e9db9ab07bb6cb4eb14955b634e79549eda85c` matched before the build. No plan was running when the two containers were replaced; same limits, network and token as before. Script: `/root/planning-services-dc49bb4.sh`; the previous image and `/root/planning-services.sh` remain for going back.
- Also carried: #180 (the previous release's receipt).

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `350f50fc6cdafef9e04a56bfcb659a4aafad8ec0` on `main` |
| Previous production | `bbfdb53f3ce46d63ee6fb821756bee940210d96f` on `main` |
| Source archive      | codeload tarball, SHA-256 `a5932de752f6d9dc9022dff9f131dcafc9a2e7fc744682477a03c67bed36a478`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261207-place-350f50f`, `sha256:89de87251143c1213b3e9d9a270a5ef060aa14e1744642fc685452b820bd6e30`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `350f50fc6cdafef9e04a56bfcb659a4aafad8ec0` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-place-20261207T050247Z` (the `bbfdb53` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-07T05-02-48-255Z-UpI3Li` at preparation, `/backups/2026-12-07T05-03-29-325Z-9ffXXB` just before the switch and `/backups/2026-12-07T05-04-59-175Z-cW4M0H` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/place-20261207T050247Z/` (root only) |
| Release script      | `/root/v0139-place.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `bbfdb53` and the run name changed; no other difference |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 85% used (12 GB free) |

## Checks

- Before release: `npm test` 724 pass, 0 fail; lint and typecheck clean; CI green on the pull request, and the merge commit has the same tree as the checked branch. In contour-alley-designer: 225 tests pass on Python 3.10 to 3.13 and PyPy, with the service image built in CI; the merge commit has the same tree as the checked branch.
- Staging: network none, no host ports, no secrets, empty data; healthy at `350f50f`; anonymous `tools/list` returned exactly the five public tools.
- After the switch, from outside: `/healthz` ok at `350f50f`; `/`, `/woodland/`, `/privacy/` and `/network/` return 200; anonymous `tools/list` returns five tools. From inside the app container the design service and the site service answer, and the design container holds the new status code.

## Not checked

- No two plans were queued on production to see a place in line there; that costs ten minutes of the one planning processor per layout. The two sides agree on the field names by test on each side, not by a run end to end.
- The estimate assumes ten minutes a layout, measured on one field of 10.7 ha. Larger fields take longer.

## Rollback

App: `bash /root/v0139-place.sh rollback 20261207T050247Z` restores `vergecommon-pre-place-20261207T050247Z`, which runs `bbfdb53`. Planning services: `bash /root/planning-services-dc49bb4.sh down` then `bash /root/planning-services.sh up`. Either side works with the other's older version.

## Production baseline

**Completed 7 December 2026 at 05:05:19 UTC, observed live (`2026-12-07T05:05:19.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `350f50fc6cdafef9e04a56bfcb659a4aafad8ec0` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `350f50fc6cdafef9e04a56bfcb659a4aafad8ec0` |
