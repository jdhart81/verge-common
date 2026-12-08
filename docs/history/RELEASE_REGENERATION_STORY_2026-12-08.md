# Release: the regeneration story — 8 December 2026

**Deployed 8 December 2026 at 22:53:25 UTC**, on the owner's instruction (update the app's and the website's animation into one evolving system, from the farm hedge to the woodlot to old growth, shared by the community). The deployed commit is `2dbb43f839543bc501f1fc7ee2eada68474675d1`, the merge of [PR #196](https://github.com/jdhart81/verge-common/pull/196) on `main`.

## What changed

- **The regeneration story** (`self-hosted/regeneration-story.mjs`, RS1 to RS7). One landscape drawn in SVG and style alone, in this order: neighbors' land lines, fruit and nut hedges along them, tree rows in the fields, working woodlots, a branching network of veins that joins them, the old trees along those veins, dotted links between homes, and birds. It plays once; under reduced motion the finished picture shows at once. Stumps and a log stack are drawn only outside the veins.
- **Sign-in page**: shows the story as a tall window onto the same drawing. It replaces the rotation of four landscape pictures there; those four remain on the home page as stills.
- **Home page**: a wide band above the first steps, "From the farm hedge to woods grown old.", in English and Hindi (HB1, HB2). The animation is held until the band is in view; without script it plays as the page opens.
- **Carried, switched off**: Design and Manage Pro (#194, BP1 to BP8) and its plan documents and AI design guide (#195, GD1 to GD10, PD1 to PD7, PX1 to PX4). No Stripe setting and no guide setting is present in the container, so none of it exists on the live site: `/pro/status` is not answered by the gateway, no price and no offer is shown, and the first-plan limit does not apply. The privacy page and `PRIVACY.md` already describe what Stripe and the guide would receive.

No environment change, no schema change beyond tables that are created only when a feature is on, no new secret. The version stays 0.11.0. Environment values and secrets are not printed anywhere in this record.

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `2dbb43f839543bc501f1fc7ee2eada68474675d1` on `main` |
| Previous production | `e2630915195592c8d775a3131354598afbd06ed7` on `main` |
| Source archive      | codeload tarball, SHA-256 `c6a452fb7837871b6aa26e2078de1e620601ae7621e8f80ccc7e059d9a40a160`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261208-regen-2dbb43f`, `sha256:570326144fd1c6a016241f204c6594b8df35b5549a54d6f50cefe799c0d13e1e`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0`, commit `2dbb43f839543bc501f1fc7ee2eada68474675d1` and `appleClientSecret.status` `ok` |
| Settings            | Only the image and `VERGE_BUILD_COMMIT` changed; the other 32 environment names unchanged, none of them a Stripe or guide setting. Mounts and networks identical |
| Rollback container  | `vergecommon-pre-regen-20261208T225243Z` (the `e263091` image), stopped, no restart policy |
| Data backups        | `/backups/2026-12-08T22-52-44-312Z-xUnMCM` at preparation, `/backups/2026-12-08T22-53-24-956Z-atUNLl` just before the switch and `/backups/2026-12-08T22-53-36-134Z-8cxjo5` after it; all three restore checks passed |
| Server receipt      | `/opt/vergecommon/deployments/regen-20261208T225243Z/` (root only) |
| Release script      | `/root/v0145-regen.sh`, a copy of `/root/v0110-shared.sh` with the expected production commit set to `e263091` and the run name changed; no other difference (checked with `diff`) |
| MCP Registry        | Not republished. The five public tools and their names are unchanged |
| Server disk         | 79% used. Each release keeps its predecessor's image for rollback |

## Checks

- Before release: `npm test` 802 pass, 0 fail; lint, typecheck and the self-hosted build clean; CI `check` green on the pull request, and the merge commit has the same tree as the checked branch.
- In a browser on a local build: the band on a desktop and a phone screen through to the end of the story, the sign-in page on both, and the reduced-motion still.
- Staging: network none, no host ports, no secrets, empty data; anonymous `tools/list` returned exactly the five public tools.
- After the switch, from outside: `/healthz` ok at `2dbb43f`; `/`, `/woodland/`, `/privacy/`, `/try/` and the sign-in page return 200.
- **On production, in a browser, signed out:** the home page carries the band and still carries the four landscape stills; the animation was not held once in view; the sign-in page shows the new picture and not the old one. No script error.

## Not checked

- Safari and Firefox.
- The Hindi wording has not been read by a Hindi speaker; the Hindi home page stays switched off.
- Nothing of Pro can be checked on production while it is off. Its first live check is the release that adds the Stripe settings, which waits for the owner to save two secrets on the server.

## Rollback

On the server: `bash /root/v0145-regen.sh rollback 20261208T225243Z`. It restores `vergecommon-pre-regen-20261208T225243Z`, which runs `e263091`.

## Production baseline

**Completed 8 December 2026 at 22:54:49 UTC, observed live (`2026-12-08T22:54:49.000Z`).** Observed from outside the server: `/healthz` reported status ok, version 0.11.0, commit `2dbb43f839543bc501f1fc7ee2eada68474675d1` and `appleClientSecret` status ok.

| Item            | Result                                     |
| --------------- | ------------------------------------------ |
| Reviewed source | `2dbb43f839543bc501f1fc7ee2eada68474675d1` |
