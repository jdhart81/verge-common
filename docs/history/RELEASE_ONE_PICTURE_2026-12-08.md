# Release: one picture on the home page — 8 December 2026

**Deployed 8 December 2026 at 23:46:54 UTC**, on the owner's instruction (there were two animations; remove the old one, make the new one the centerpiece, and put the title and the story the old picture told on it as one package). The deployed commit is `13c5445b4d65b1b661c0ca705c24c619212e510d`, the merge of [PR #200](https://github.com/jdhart81/verge-common/pull/200) on `main`.

## What changed

- **Removed**: the older six-step map (`components/conservation-landscape.tsx` and `.css`), the separate band added earlier in the day, and the wording only they used.
- **One figure under the headline** (`components/regeneration-hero.tsx`, HS1 to HS4): "How VergeCommon works, in one picture", the title and lead, the regeneration story, six steps with a caption each, and the illustration note.
- **Six steps that follow the picture** (`components/story-steps.tsx`): your land, field edges, a sketch, neighbors agree, grows old, next co-op. The step the picture has reached is marked as it plays; choosing a step shows the picture as it stands at that step; "Play the story again" restarts it. Without script every step and caption is listed and the picture plays by itself.
- **RS1 revised**: in the picture, the links between homes now come before the old trees, so neighbors agree and then the woods grow old. The sign-in page shows the same order.
- Also carried: #199 (the previous release's receipt). Design and Manage Pro stays switched off.

No environment change, no schema change, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `13c5445b4d65b1b661c0ca705c24c619212e510d` on `main` |
| Previous production | `7a36a10e2a73be6f457cdd79be4bd8bdaff908cc` on `main` |
| Source archive      | codeload tarball, SHA-256 `58650ec05c14f328ae298b11725abd9327bb7e2f4921511536b4d2c8cfd8705a`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261208-onestory-13c5445`, `sha256:16326acb514b6e4982f1e274970a8a09d310b7f34f99ffb8d9b4118bb5a35832`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `13c5445b4d65b1b661c0ca705c24c619212e510d` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-onestory-20261208T234614Z` (the `7a36a10` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-08T23-46-15-346Z-fatvUj` at preparation, `/backups/2026-12-08T23-46-53-858Z-vgzUII` just before the switch and `/backups/2026-12-08T23-47-47-483Z-nchjF1` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/onestory-20261208T234614Z/` (root only) |
| Release script      | `/root/v0147-onestory.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `7a36a10` and the run name changed; no other difference (checked with `diff`) |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 79% used. Each release keeps its predecessor's image for rollback; 20 images are held |

## Checks

- Before release: `npm test` 800 pass, 0 fail; lint, typecheck and the self-hosted build clean; CI `check` green on the pull request, and the merge commit has the same tree as the checked branch.
- In a browser on a local build: desktop and phone; the marked step during play; choosing steps 2 and 4; play again; and the page with script off, where all six captions are listed.
- Staging: network none, no host ports, no secrets, empty data.
- **On production, in a browser, signed out:** the home page holds the story once, with no older map and no band, and still holds the four landscape stills; the last step is marked when the story ends; choosing step 4 shows its caption; "Play the story again" replays it. `/woodland/`, `/try/` and the sign-in page return 200. No script error.

## Not checked

- Safari and Firefox.
- The Hindi wording has not been read by a Hindi speaker; the Hindi home page stays switched off.

## Rollback

On the server: `bash /root/v0147-onestory.sh rollback 20261208T234614Z`. It restores `vergecommon-pre-onestory-20261208T234614Z`, which runs `7a36a10`.

## Production baseline

**Completed 8 December 2026 at 23:47:05 UTC, observed live (`2026-12-08T23:47:05.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `13c5445b4d65b1b661c0ca705c24c619212e510d` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `13c5445b4d65b1b661c0ca705c24c619212e510d` |
