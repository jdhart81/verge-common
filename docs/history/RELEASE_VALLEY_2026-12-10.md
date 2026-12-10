# Release: growing one valley at a time — 10 December 2026

**Deployed 10 December 2026 at 00:10:58 UTC**, on the owner's instruction (an organic growth plan starting from Front Porch Forum, then build the remaining features). The deployed commit is `c205ab76f44a70178496328d0e6b9d392568d477`, the merge of [PR #212](https://github.com/jdhart81/verge-common/pull/212) on `main`.

## What changed

The pieces the growth plan (`docs/GROWTH.md`) needed:

- **Short link (VL1 to VL6).** A steward sets a short address for a public co-op under Settings, such as `vergecommon.com/v/mad-river`. Only a public, unrestricted co-op opens; anything else under `/v/` is the same 404. One co-op per link. A visit adds one to a count per link per day; no cookie, address or browser is kept. The public page and the pasteable invite card use it.
- **Printed card and notice (PC1 to PC4).** "Print a card" after making a single-use invitation; "Print a notice" on the public page for a library or store board. Each carries a scan code of the printed link. Nothing is sent anywhere.
- **Weekly counts (WC1 to WC4).** `node self-hosted/weekly-counts.mjs [co-op id]`, read-only, totals only.
- **Plans stay the landowner's (FD12).** A steward sees another landowner's plan only once it is shared and cannot remove an unshared one; a steward still withdraws their own proposal or takes down a shared plan.
- Also carried: #211 (the previous receipt). Pro stays on, its four settings carried over unchanged.

No environment change, no schema change apart from a new `link_visits` table the gateway creates (link, day, visits). The version stays 0.11.0.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `c205ab76f44a70178496328d0e6b9d392568d477` on `main` |
| Previous production | `3a9a02dff06b0deab01f479137955f0ef1cbd757` on `main` |
| Source archive      | codeload tarball, SHA-256 `84608d64c7d6205d741161eed58b4e9f865c6b612d7b593070309c974edf41f4`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261210-valley-c205ab7`, `sha256:6c7ac4cf5c02203587e53768d00f16e35344e463bc30b77763402f3d46da5de7`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `c205ab76f44a70178496328d0e6b9d392568d477` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the four Pro settings and every other name unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-valley-20261210T001011Z` (the `3a9a02d` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-10T00-10-12-791Z-EOo17v` at preparation, `/backups/2026-12-10T00-10-57-765Z-qNr8KH` just before the switch and `/backups/2026-12-10T00-11-13-353Z-YNOEu2` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/valley-20261210T001011Z/` (root only) |
| Release script      | `/root/v0153-valley.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `3a9a02d` and the run name changed |
| MCP Registry        | Not republished |
| Server disk         | 79% used |

## Checks

- Before release: `npm test` 835 pass, 0 fail; lint and typecheck clean; the self-hosted build builds; CI `check` green on #212; the merge tree equals the checked branch tree.
- In a browser on a local build: a bad short link is refused with the rule; `/v/<link>` answers 302 to the public page with no cookie; an unknown link answers 404; the public page shows the short link; the notice and the card print with a scan code of the printed link.
- **On production, signed out:** `/v/nobody` answers 404 with no cookie; the public directory loads. The weekly counts ran on the server: production has no active co-op yet (2 accounts, 1 Pro member), so the first co-op starts from zero.

## Not checked

- A short link set on a real co-op on production; there is none yet.
- Printing from Safari and Firefox.

## Rollback

On the server: `bash /root/v0153-valley.sh rollback 20261210T001011Z`. It restores `vergecommon-pre-valley-20261210T001011Z`, which runs `3a9a02d`.

## Production baseline

**Completed 10 December 2026 at 00:11:14 UTC, observed live (`2026-12-10T00:11:14.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `c205ab76f44a70178496328d0e6b9d392568d477` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `c205ab76f44a70178496328d0e6b9d392568d477` |
