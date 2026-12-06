# Release: the home animation shows how the project works — 6 December 2026

**Deployed 6 December 2026 at 23:44:38 UTC**, on the owner's instruction ("improve the website svg animation to better serve a visual reference to our project"). The deployed commit is `8ed483a8df5beceb24aed08ba19dacec201f2f78`, the merge of [PR #165](https://github.com/jdhart81/verge-common/pull/165) on `main`.

## What changed

- **The home page's animation is a picture of how the project works.** Six scenes in the app's order (your land, a sketch, neighbors agree, field edges, grows old, next co-op), a step strip that marks the current scene, a legend that names every mark, and captions in the app's words. The still view lists all six steps and the summary.
- **`robots.txt` and `sitemap.xml`** ([PR #149](https://github.com/jdhart81/verge-common/pull/149), an outside contribution merged by the owner). Read before release: static files only. `robots.txt` asks search engines not to index `/network`, the public co-op directory; raised with the owner.
- Also carried: #164 (the previous release's receipt).

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `8ed483a8df5beceb24aed08ba19dacec201f2f78` on `main` |
| Previous production | `aa589a56c6c5d022dcf77d7ee8f8249d348d5ed7` on `main` |
| Source archive      | codeload tarball, SHA-256 `487f913990ebcbcb63201d42452eb8724f70b3f64ed974248b482935f9fbf742`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261206-hero-8ed483a`, `sha256:28da448e44d9b932c74a5a014a8961ed57b8cefb6deadd27e53da2e53f1352ec`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `8ed483a8df5beceb24aed08ba19dacec201f2f78` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 28 environment names unchanged (`VERGE_WOODLAND_DFM=1` carried over). Mounts and networks identical |
| Rollback container  | `vergecommon-pre-hero-20261206T233824Z` (the `aa589a5` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-06T23-38-25-254Z-nwHmTe` at preparation, `/backups/2026-12-06T23-44-37-257Z-xNi5LV` just before the switch and `/backups/2026-12-06T23-44-54-837Z-47rm8i` after it; all three restore checks passed with production unchanged and database integrity ok |
| Server receipt      | `/opt/vergecommon/deployments/hero-20261206T233824Z/` (root only) |
| Release script      | `/root/v0132-hero.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `aa589a5` and the run name changed; no other difference |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |

## Checks

- Before release: `npm test` 692 pass, 0 fail on the pull request (new: HA1 to HA5 in `tests/home-matches-app.test.mjs`); lint and typecheck clean. The merge commit also carries #149, so the switch waited for CI on the merge commit itself: check, container, gitleaks, imagery and ios all passed.
- Staging: network none, no host ports, no secrets, empty data; healthy at `8ed483a`; anonymous `tools/list` returned exactly the five public tools; `/woodland/` open.
- After the switch, from outside: `/healthz` ok at `8ed483a` with `appleClientSecret` `ok`; `/`, `/woodland/`, `/privacy/`, `/robots.txt` and `/sitemap.xml` return 200; the home page served carries the step strip, the legend and the new heading; anonymous `tools/list` on `/mcp` returns five tools.

## Not checked

- The live animation was read as served markup, not watched in a browser on production; every scene, the still view and phone width were seen in a browser on a local build.
- No signed-in click-through was run on production.

## Rollback

On the server: `bash /root/v0132-hero.sh rollback 20261206T233824Z`. It restores `vergecommon-pre-hero-20261206T233824Z`, which runs `aa589a5`.

## Production baseline

**Completed 6 December 2026 at 23:44:57 UTC, observed live (`2026-12-06T23:44:57.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `8ed483a8df5beceb24aed08ba19dacec201f2f78` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `8ed483a8df5beceb24aed08ba19dacec201f2f78` |
