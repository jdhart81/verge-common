# Release: public pages from a short-lived cache — 7 December 2026

**Deployed 7 December 2026 at 02:25:57 UTC**, on the owner's instruction ("make sure the app is optimized for performance and robust user demand if we go viral"). The deployed commit is `2fa6aa91d634b6acc22709742c6a6b6abb50442a`, the merge of [PR #177](https://github.com/jdhart81/verge-common/pull/177) on `main`.

## What changed

- **A signed-out visitor's public page is answered from memory for up to 30 seconds** (`self-hosted/public-page-cache.mjs`, PC1 to PC6). Signed-in members never touch it; visitors arriving together for an uncached page wait for one render; browsers are told what they were told before. One new response header, `x-vergecommon-page`. On by default; `VERGE_PAGE_CACHE=0` turns it off.
- **The home page says what works on the hosted site now**: sketches for woods and yards and scored plans for fields in the United States, about ten minutes for a scored plan.
- **`docs/CAPACITY.md`**: what the site can carry, the limits that hold in a surge, what breaks first and what to do.
- Also carried: #176 (the previous release's receipt).

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `2fa6aa91d634b6acc22709742c6a6b6abb50442a` on `main` |
| Previous production | `f21964154776d8d872bcc4f00ab53a6c79045292` on `main` |
| Source archive      | codeload tarball, SHA-256 `57b2b9cbbb37cbdf0b0440db3ee99ab956acfe71c4ad8870074f20e02bf5bdeb`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261207-cache-2fa6aa9`, `sha256:1741dc420550f0229384d9ce379fec6728c24f8fbae9f1910d6551053a64da1c`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `2fa6aa91d634b6acc22709742c6a6b6abb50442a` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged, the four field-design settings among them (`VERGE_WOODLAND_DFM=1` carried over). Mounts and networks identical |
| Rollback container  | `vergecommon-pre-cache-20261207T022511Z` (the `f219641` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-07T02-25-12-895Z-Eacehb` at preparation, `/backups/2026-12-07T02-25-56-284Z-IZ0NWV` just before the switch and `/backups/2026-12-07T02-28-35-454Z-ELbejZ` after it; all three restore checks passed with production unchanged and database integrity ok |
| Server receipt      | `/opt/vergecommon/deployments/cache-20261207T022511Z/` (root only) |
| Release script      | `/root/v0137-cache.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `f219641` and the run name changed; no other difference |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 85% used (13 GB free) |

## Checks

- Measured before the change, on this server, in a throwaway copy of the app held to one processor with no network and empty data: the home page rendered at about 22 a second (45 ms each); Find a co-op and the woodland page at about 60 a second. The throwaway copy was removed.
- Before release: `npm test` 716 pass, 0 fail (new: `tests/public-page-cache.test.mjs`, six tests, one through the real gateway); lint and typecheck clean; CI green on the pull request, and the merge commit has the same tree as the checked branch. On a local build, 16 requests at once: 73 home pages a second at 207 ms median without the cache; with it, 11 ms median, the test stopping at the per-visitor rate limit.
- Staging: network none, no host ports, no secrets, empty data; healthy at `2fa6aa9`; anonymous `tools/list` returned exactly the five public tools; `/woodland/` open.
- After the switch, from outside: `/healthz` ok at `2fa6aa9`; `/`, `/woodland/`, `/privacy/` and `/network/` return 200; the first request for `/` reported `x-vergecommon-page: render` and the next two `cache`; a request with a query string carried no such header; `cache-control` unchanged; the home page carries the new "Working today on this site" line; anonymous `tools/list` returns five tools; from inside the app container the design service still answers.

## Not checked

- No load test was run against production itself, by choice. The cached rate on the hosted server is therefore not measured; the uncached rate there is.
- Signed-in use under load is not measured.
- A signed-in member was not observed on production after the switch; the gateway test shows a signed-in request bypasses the cache.

## Rollback

On the server: `bash /root/v0137-cache.sh rollback 20261207T022511Z`. It restores `vergecommon-pre-cache-20261207T022511Z`, which runs `f219641` with the field-design settings. To turn only the cache off, a release that adds `VERGE_PAGE_CACHE=0`.

## Production baseline

**Completed 7 December 2026 at 02:28:36 UTC, observed live (`2026-12-07T02:28:36.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `2fa6aa91d634b6acc22709742c6a6b6abb50442a` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `2fa6aa91d634b6acc22709742c6a6b6abb50442a` |
