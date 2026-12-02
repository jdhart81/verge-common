# dendriticforest.com site update — 2 December 2026

**Deployed 2 December 2026 at about 23:50 UTC (18:50 EST).** The static Dendritic Forest Management site now carries the crown-tree wording. Only the site container was swapped, as `docs/DFM_SITE.md` ("Updating the site") describes. VergeCommon, its proxy and its Caddyfile were not touched.

## What changed for a visitor

- The home page no longer gives single-tree selection as an example of a recorded light treatment. It reads: "such as thinning beneath the canopy with a stated reason. A treatment that cuts crown trees is never one."
- The data-format page lists the light treatments without single-tree selection and says a treatment that cuts crown trees is never permitted inside a corridor or core.

## Release evidence

| Item | Result |
| --- | --- |
| Approval | Owner said "merge and deploy" on 2 December 2026 |
| Source | `jdhart81/hdfm-framework` `main` at `3e716ad23e4752a21655e1e9d9a8f8178a533658` (merges of #75 and #76); the clone's HEAD was checked against this SHA before building |
| Release directory | `/opt/vergecommon/releases/20261202T234741Z-dfm-site` |
| Image tag | `dendriticforest-site:20261202T234741Z-dfm-site` |
| Image ID | `sha256:21bf98058c37482abd04a7e030820abb1f050a4c33e4040010adf41438817abd` |
| Build | `docker build` of `apps/site`; the Dockerfile runs the site's tests and the build fails if any fail |
| Trial before the swap | The new image ran beside the live one on the private network; `/healthz` answered and the home page carried the new wording and not the old |
| Run flags | As in `docs/DFM_SITE.md` step 2: private `vergecommon` network, read-only, tmpfs `/tmp` and `/var/cache/nginx`, all capabilities dropped, no-new-privileges, 128 MB, 64 pids, restart unless-stopped, no published port |
| Previous image | `sha256:d5d43a3e7d0973e5db2cc7e5cf54ac22dedc81f5a8a409b898fd90d96f749d39` (tag `dendriticforest-site:20261114T183229Z-dfm-site`), kept on the server |

## Checks after the swap

| Check | Result |
| --- | --- |
| `https://vergecommon.com/healthz` | 200 |
| `https://dendriticforest.com/` | 200, with HSTS and a content security policy |
| `https://www.dendriticforest.com/` | Redirects to `https://dendriticforest.com/` |
| `https://dendriticforest.com/missing` | 404 |
| New wording on the live home page | Present |
| Old wording on the live home page | Absent |
| Container | `dendriticforest-site`, healthy |

The home page wording and the VergeCommon health check were also confirmed from outside the server.

## Rollback

```sh
docker rm -f dendriticforest-site
docker run -d --name dendriticforest-site --network vergecommon --restart unless-stopped \
  --read-only --tmpfs /tmp --tmpfs /var/cache/nginx --cap-drop ALL --security-opt no-new-privileges \
  --memory 128m --pids-limit 64 dendriticforest-site:20261114T183229Z-dfm-site
```

## Not part of this

- dfm-core 0.4.0 is not published to npm and is not vendored into VergeCommon. The site describes the rule; the published engine still permits single-tree selection.
- No VergeCommon release. Production stays on `2a41735`.
