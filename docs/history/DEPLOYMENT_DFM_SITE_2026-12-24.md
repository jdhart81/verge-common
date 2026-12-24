# dendriticforest.com site update — 24 December 2026

**Site container swapped 24 December 2026 at 00:45 UTC.** The static Dendritic Forest Management site now has a landscape page and runs the dfm-core 0.4.15 bundle in the browser (it ran 0.4.3). Only the site container was swapped, as `docs/DFM_SITE.md` ("Updating the site") describes. VergeCommon's app and proxy were not touched by this step. Built and deployed by Claude in the owner's DFM project under his standing instruction to merge and deploy as needed.

## What changed for a visitor

- A new page, `/landscape/`: the corridor plan over a whole fictional watershed, the links that give second ways round its stream network, and a tie for a patch that lies off the plan. The figures are computed in the visitor's browser by the bundled engine ([hdfm-framework #113](https://github.com/jdhart81/hdfm-framework/pull/113)). It is linked from "How it works".
- The Design Studio and "Open your own landscape" now run engine 0.4.15.

## Release evidence

| Item | Result |
| --- | --- |
| Source | `jdhart81/hdfm-framework` `dd0c78673ca6797a548c3fa59a3d02825a98b71e` on `main` (the script refuses any other head) |
| Image | `dendriticforest-site:20261224T004332Z-dfm-site`, `sha256:2dcd6d34cd63f64b8d01f0698a634b5351543a8e671266a30516c56c6efd3e3e`; the image build runs the site's tests |
| Previous image | `dendriticforest-site:20261220T131336Z-dfm-site`, kept on the server for rollback |
| Trial before the swap | A trial container beside the live one was healthy, served `/landscape/` and a bundle naming dfm-core 0.4.15 |
| Container flags | Unchanged: network `vergecommon`, read-only, tmpfs `/tmp` and `/var/cache/nginx`, all capabilities dropped, no-new-privileges, 128 MB, 64 pids, no published port |
| After the swap | `/`, `/landscape/`, `/system/`, `/studio/`, `/why/`, `/method/` returned 200 and `/missing` 404; one content-security-policy header; `/landscape/` opened in a real browser drew the map and printed its figures with engine 0.4.15 |
| Proxy | Not changed, not restarted (`vergecommon-web` started 2026-12-17T02:10:59Z, as before) |
| VergeCommon | `/healthz` ok before and after |

## Notes

- The update script stopped twice before any swap: once on a wording check left from an earlier release, once on a check that failed for a shell reason, not a site reason. The live site was untouched both times. The checks were then run by hand on the trial container and the swap made with the same flags. One unused image from the first attempt (`20261224T003835Z`) is left on the server.
- Not checked: Firefox or Safari.
