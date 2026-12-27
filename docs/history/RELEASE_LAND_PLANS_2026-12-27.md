# Release: the land plans link, and corridor checks that use people's names — 27 December 2026 (UTC)

**Deployed 27 December 2026 at 00:12:50 UTC (26 December, 7:12 pm in Vermont).** The deployed commit is `dc33d8f2b38b8df2066cd921065ebb687d45137f` on `main`, which carries [#342](https://github.com/jdhart81/verge-common/pull/342) and three receipts (#339, #340, #343). Deployed by Claude on the owner's instruction: "Release VergeCommon main at commit dc33d8f to production using the usual runbook, then confirm the home page shows \"Land plans from Viridis (separate service)\"."

## What changed

- The home page's and the app's related projects list **Land plans from Viridis (separate service)**, linking to `https://viridisconservation.com/land-plans`.
- What a corridor check says uses the names people gave their features in place of record IDs (`lib/feature-names.mjs`, FN1 to FN3).
- No migration, and no change to the gateway.

## What was checked

- Every CI check on the commit passed. `main` had not moved when production was switched.
- Isolated stage of the image, then the switch. Only the image and the build commit differ in the container settings.
- After the switch: `/healthz` reported the commit three times; launch gate 25 pass, 0 fail, 9 manual.
- The link is present and visible on the live home page in a browser at 1,280 and 390 pixels wide, and its address answers 200.

## Known and left

- The corridor check wording was not looked at in production, which needs a signed-in woodland project.
- No rehearsal on a copy of the database, because nothing about the database changed.

## Deployment receipt

| Item | Value |
| --- | --- |
| Source commit | `dc33d8f2b38b8df2066cd921065ebb687d45137f` on `main` |
| Previous production | `9cc3740257beac0e6ebb716b4f45d958f46d5c39` on `main` |
| Source archive | SHA-256 `051f92bd9067c2b8420312481fd304e9c88659eab7a12b5dc4f11f03441fee9d`, computed independently and matched on the server before the build |
| Image | `vergecommon:20261226-landplans-dc33d8f`, `sha256:7319aeb701fda425991c3f7aff8d985e07ff415eb6a523ba205680b26219094b` |
| Backups | Restore checks passed at preparation (`/backups/2026-12-27T00-10-27-766Z-vBMrsi`) and immediately before the switch (`/backups/2026-12-27T00-12-49-656Z-ZgBltA`) |
| Rollback container | `vergecommon-pre-landplans-20261227T001026Z`, stopped, no restart policy |
| Release script | `/root/v0199-landplans.sh` (the previous release's script with the release name and the expected previous commit changed) |
| Not touched | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |

## Rollback

On the server: `bash /root/v0199-landplans.sh rollback 20261227T001026Z`. It returns to `9cc3740`.
