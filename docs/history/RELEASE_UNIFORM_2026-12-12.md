# Release: one look across the app — 12 December 2026

**Deployed 12 December 2026 at 18:34 UTC**, on the owner's instruction ("make sure the UI is consistent throughout the app", with the standing "merge and deploy as needed"). The deployed commit is `5435450af1770189ddc4cab816ae0966ab8463ce`, the merge of [PR #219](https://github.com/jdhart81/verge-common/pull/219) on `main`.

## What changed

- **One header and one footer (UC1, UC2).** Every page but the home page has the same header: the logo, Find a co-op, My co-ops, Get the app, and Sign in or Your account. Every page also has the same footer.
  - Before, there were six different headers. `/try` had none, and `/join` showed only the logo.
  - On a phone, the header shows the logo and the account link, and the bar at the bottom uses the same words.
  - The account and updates pages that the gateway draws itself carry the same links and colors.
- **One name (UC3).** "VergeCommon" everywhere a person reads it, including the home-screen name and the iPhone app's display name. The iPhone name takes effect with the next iPhone build.
- **One word for signing in (UC4).** "Sign in", never "Log in".
- **Plain words (UC5).** Record values read as words ("Members only", "EcoHedge", "Proposed", "Save boundary") instead of codes.
- **Every co-op tab opens the same way (UC6).** The tab's name as the eyebrow, one title and one line. Panels no longer repeat their own titles.
- **One type scale and one primary color (UC7).**

Nothing about what a member can do, see or share changed. No environment change, no schema change. The version stays 0.11.0.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `5435450af1770189ddc4cab816ae0966ab8463ce` on `main` |
| Previous production | `7017eb135c2468334c38efd4c001df071405f6bc` on `main` |
| Source archive      | codeload tarball, SHA-256 `14b238d88dee230ed4ec2bcf1c73f7fa12377823b26626a91c9d64207ed20ddd`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261212-uniform-5435450`, `sha256:aadae6de28727d207bb0ce762eb7d69526e7a7c5238aeb78a923d641b925211e`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `5435450af1770189ddc4cab816ae0966ab8463ce` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the four Pro settings and every other name unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-uniform-20261212T183349Z` (the `7017eb1` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-12T18-33-50-303Z-h7seWn` at preparation, `/backups/2026-12-12T18-34-31-735Z-57vP3e` just before the switch and `/backups/2026-12-12T18-37-04-952Z-agnf0R` after it; restore checks passed (after the switch: database integrity ok, 12 workspaces, 3 accounts) |
| Server receipt      | `/opt/vergecommon/deployments/uniform-20261212T183349Z/` (root only) |
| Release script      | `/root/v0155-uniform.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `7017eb1` and the run name changed |
| MCP Registry        | Not republished |

## Checks

- **Before release:**
  - `npm test` 877 pass, 0 fail; lint and typecheck clean.
  - CI green on #219: `check`, `container`, `ios`, `imagery`, `gitleaks`.
  - The merge tree equals the checked branch tree.
- **On a local build:** every public page and all 18 co-op tabs were screenshot before and after at desktop width. Four pages were checked at phone width: no sideways scroll, and the header is on one line.
- **On production, from outside:**
  - `/network/`, `/privacy/`, `/try/`, `/app/` and `/join/` serve the shared header with "Find a co-op".
  - No page served "Verge Common" or "Log in".
  - The manifest's `name` and `short_name` are "VergeCommon".
  - In the owner's browser, a real co-op's Members tab opens with the shared tab header.

## Not checked

- Safari and Firefox.
- The Hindi home page (unchanged, and still off).

## Rollback

On the server: `bash /root/v0155-uniform.sh rollback 20261212T183349Z`. It restores `vergecommon-pre-uniform-20261212T183349Z`, which runs `7017eb1`.

## Production baseline

**Completed 12 December 2026 at 18:34:34 UTC, observed live (`2026-12-12T18:34:34.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `5435450af1770189ddc4cab816ae0966ab8463ce` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `5435450af1770189ddc4cab816ae0966ab8463ce` |
