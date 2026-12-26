# dendriticforest.com: the mapping service page — 24 December 2026

**Site container swapped 24 December 2026 at 14:48 UTC.** The Dendritic Forest Management site now has a mapping service page with a 3D model of a whole-watershed design, and paid mapping work is requested through that page. Only the site container was swapped, as `docs/DFM_SITE.md` ("Updating the site") describes. VergeCommon's app and proxy were not touched. Built and deployed by Claude in the owner's DFM project.

## Owner decision recorded

24 December 2026, Justin Hart: mapping work is routed through dendriticforest.com, not through viridisconservation.com/organizations, which has become an extension of Viridis Research. This replaces the rule of 19 December that paid work is sent to the Viridis site. Nothing is sold or paid for on the DFM site: a visitor writes, and is sent a quote.

## What changed for a visitor

- A new page, `/mapping/`, in the site navigation: what a commissioned corridor design is, what the client receives, prices ($1,500 for one ownership or co-op; from $4,000 for a whole watershed or town; a free fit check), the steps, and how the site, the service, VergeCommon and Viridis fit together. Requests go by email to justin@viridisconservation.com.
- A 3D model of the draft design for the whole Mad River watershed, Vermont (37,205 ha, 1,152 stream lines), drawn in the browser by a small first-party viewer from three image files the site serves. It is labelled a draft with test widths, is built from public layers only, and carries no parcel lines. Where a browser cannot draw it, the flat map is shown.
- Every "Bring a landscape to Viridis" link now leads to `/mapping/`. The home page's price line names both prices.
- The bundled engine is dfm-core 0.4.16.

## Release evidence

| Item | Result |
| --- | --- |
| Source | `jdhart81/hdfm-framework` `4132e6ff91a21e6dec0915b5dc4a0847d436d57d` on `main` ([PR #115](https://github.com/jdhart81/hdfm-framework/pull/115); the script refuses any other head) |
| Image | `dendriticforest-site:20261224T144331Z-dfm-site`, `sha256:f8e176e17b56c67613349d863c891b2b68a4f99881eb80af792ead94b5314ab9`; the image build runs the site's tests |
| Previous image | `dendriticforest-site:20261224T004332Z-dfm-site`, kept on the server for rollback |
| Trial before the swap | A trial container beside the live one was healthy and served `/mapping/` with the model's canvas |
| Container flags | Unchanged: network `vergecommon`, read-only, tmpfs `/tmp` and `/var/cache/nginx`, all capabilities dropped, no-new-privileges, 128 MB, 64 pids, no published port |
| After the swap | `/mapping/` opened on the live site in two browsers: one drew the 3D model under the site's content-security policy with no console errors; one without 3D graphics showed the flat map and the fallback sentence. One content-security-policy header, unchanged |
| Proxy | Not changed, not restarted |
| VergeCommon | `/healthz` ok after |

## Notes

- A new script, `/root/dfm-site-swap.sh`, replaces the two older site scripts' stale wording checks: it takes the expected commit, a path and a text the page must contain.
- Not checked: Firefox, Safari, or a phone on the live site (phone width was checked locally).
- The page says a design is called reviewed only after a named reviewer signs it, and that the first reviews are being scheduled. No reviewer is engaged yet.

## Follow-up the same day: Viridis is the reviewer

**Site container swapped again at 15:36 UTC**, from `jdhart81/hdfm-framework` `5291bb0627774e887d088d51c0f51b8b6a5c4047` ([PR #116](https://github.com/jdhart81/hdfm-framework/pull/116)); image `dendriticforest-site:20261224T153142Z-dfm-site`, `sha256:2ce5ad70af84ef84834a54964ec3c9796b60097f9da2a7324ae9f1b14ed3e2e9`; previous image `20261224T144331Z` kept. Same script, same flags, trial passed first.

Owner decision, Justin Hart: Viridis reviews and signs every design it issues; a client is free to have their own forester or ecologist cross-check it. The page's review step now says so, and no longer says a named reviewer is being scheduled. The last note above ("No reviewer is engaged yet") is superseded by this decision. The Mad River example stays labelled a draft: its widths are still test values, and no one at Viridis has yet set them or signed it.

Checked after the swap: the live page carries the new sentence and not the old one; `/`, `/mapping/` and the model's map returned 200; VergeCommon `/healthz` ok.

## Follow-up the same day: a review of the site against its purpose

**Site container swapped a third time at 16:14 UTC**, from `jdhart81/hdfm-framework` `8a293a5fb0fa0274132becb00656d9d20f4bcce5` ([PR #117](https://github.com/jdhart81/hdfm-framework/pull/117)); image `dendriticforest-site:20261224T160940Z-dfm-site`, `sha256:db70f9e418719ed6888c5bb79555b2fe557afe40068d65a625821ba6db437bf0`; previous image `20261224T153142Z` kept. Same script, same flags, trial passed first.

What changed for a visitor: the home page shows the Mad River plan straight after the one-minute idea, with links to the 3D model and the landscape page; the opening text is shorter and says the network is planned for whole landscapes; the header on every page is How it works, Why a spine, Landscape plan, Mapping service, Unbroken Woods and Design Studio, with The method and Data format moved to the footer; the landscape page leads to the mapping service.

Checked after the swap, on the live site at phone width: the valley section is present, the header shows the six links, the page does not scroll sideways, no script errors. Found by the review and not changed: the home page is still about 28 phone screens long.

## Follow-up the same day: the home page rewritten around the mission

**Site container swapped a fourth time at 17:28 UTC**, from `jdhart81/hdfm-framework` `410b0c1ca7e663c6b2f2f173e6ae8eb6d933e8dc` ([PR #118](https://github.com/jdhart81/hdfm-framework/pull/118)); image `dendriticforest-site:20261224T172320Z-dfm-site`, `sha256:2762ac40e6fbd2ef888d81b79329be6b8544a1378be6797d1469f298a24821a4`; previous image `20261224T160940Z` kept. Same script, same flags, trial passed first.

Owner decision, Justin Hart: be clear about the mission. The home page told two stories at full length, the landscape-first plan and the earlier check before every harvest. It now tells one: old-growth corridor networks planned for whole landscapes, one valley at a time, with the harvest check as the way a plan is kept. A mission line stands above the headline. Ten parts replace sixteen. Moved, not deleted: the check, the four ways to run it and "built in the open" to `/method/`; the four-stage spine to `/system/`; the four kinds of owner to `/why/`.

Checked after the swap, on the live site at desktop and phone widths: the mission line and the ten parts are present; the moved sections are on their new pages; the page is 7,842 px tall on a desktop (was 11,289) and 14,162 px on a phone (was 22,055); no sideways scroll, no script errors; VergeCommon `/healthz` ok.

## Follow-up the same day: landscape agnostic

**Site container swapped a fifth time at 18:36 UTC**, from `jdhart81/hdfm-framework` `aab4971b8a834e3cc08f72111afcc9e2f9476763` ([PR #119](https://github.com/jdhart81/hdfm-framework/pull/119)); image `dendriticforest-site:20261224T183213Z-dfm-site`, `sha256:d2c0baee29ebe21f5a24164b8963b70d854bcc6678433d2616126ed1e64f5396`; previous image `20261224T172320Z` kept. Same script, same flags, trial passed first.

Owner decision, Justin Hart: the mapping business is landscape agnostic, built for all biomes and geography. The mapping page's headline is now "A corridor map for your landscape", with a new section on what the spine follows in mountains and valleys, in prairie and savanna, on coasts and deltas, and in dry country with no streams; the top price tier is "a whole landscape". The mission line reads "reconnect the world's old growth, in every biome, one landscape at a time". The Vermont watershed is presented as one example of one kind, and the page says it is the only real landscape mapped so far; the other kinds of ground are run on the engine's fictional examples.

Checked after the swap: the live mapping page carries the new headline and section and no longer says "for your valley"; the live home page carries the new mission line and not the old one; VergeCommon `/healthz` ok.

## Follow-up the same day: the working woodlot on rotation, and the shelter a spine casts

**Site container swapped a sixth time at 19:21 UTC**, from `jdhart81/hdfm-framework` `8fb369830cc982d433786cbbc67f40826e19d971` ([PR #120](https://github.com/jdhart81/hdfm-framework/pull/120)); image `dendriticforest-site:20261224T191716Z-dfm-site`, `sha256:2de8296a705be88cbb40ca1abb641be625bb802be0a4e5648e03615a624b2b90`; previous image `20261224T183213Z` kept. Same script, same flags, trial passed first.

Owner request, Justin Hart: show that a woodlot with a spine is still worked on rotation for ordinary yields, and model the shelter from wind and drying that the old-growth corridors give the ground beside them, with the carbon and ecological value. A new section on the "Why a spine" page (`/why/#rotation`) does this: twelve stands cut in turn around a spine that is never cut, the yearly harvest area and volume on the visitor's own figures, a wind cross-section with distances in tree heights, and the share of working ground near the spine as measured on the Mad River draft (about 75% within 250 m).

What the section does not claim: the change in growth on sheltered ground is the visitor's own figure, starts at zero and can be negative, and the page says no one has measured it for a retained corridor. Three sources were added for the shelter distances, the microclimate beside old forest, and exposure and timber growth.

Checked after the swap, on the live site: the section is present, twelve stands are drawn, the three readings compute (75 ha worked, 1.3 ha a year, 450 of 600 m3), no script errors; VergeCommon `/healthz` ok.

## Follow-up the same day: a page per design, and a second real landscape

**Site container swapped a seventh time at 20:14 UTC**, from `jdhart81/hdfm-framework` `8e8ae06063b67f2395a51b9a9249a394306331c5` ([PR #121](https://github.com/jdhart81/hdfm-framework/pull/121)); image `dendriticforest-site:20261224T201000Z-dfm-site`, `sha256:299759665bb182a3c03ca302e0735d30850571a85cd14ac38097f771b0b72960`; previous image `20261224T191716Z` kept. Same script, same flags, trial passed before the swap. A first start of the script at 20:06 UTC failed with "Permission denied" before doing anything (it must be run with `bash`); nothing changed on that attempt.

Owner question, Justin Hart: whether a delivered design should get a shareable page, public when the client agrees or private otherwise. The site now has `/designs/`, one page per design written from a descriptor file, and `scripts/design-file.mjs`, which writes the same design as one file that loads nothing from the internet, for private delivery. The rule stated on the site: a client's design is private by default and public only by the client's written agreement; parcel lines and owners' names are never on a public page. The two designs published are Viridis examples built only from public layers: the Mad River watershed in Vermont, and a tallgrass prairie unit in Kansas (USGS unit 1107020302, Diamond Creek-Cottonwood River), the second real landscape run through the engine and the first that is not forest. Both are marked drafts on test widths, not reviewed or signed.

Checked after the swap, on the live site: both design pages draw their 3D model with no script errors, the list and the mapping page carry the new wording; VergeCommon `/healthz` ok at `5be33c6`, untouched.

## Follow-up the same day: standard corridor widths, version 1

**Site container swapped an eighth time at 21:48 UTC**, from `jdhart81/hdfm-framework` `b8f8d26e294e3093f5216772953c066e1aa556ae` ([PR #122](https://github.com/jdhart81/hdfm-framework/pull/122)); image `dendriticforest-site:20261224T214418Z-dfm-site`, `sha256:6a75726482b3980fc1bc2bbf2301e33b9b4f5b2c9d9bc3b31f344a6ef5df580b`; previous image `20261224T201000Z` kept. Same script, same flags, trial passed before the swap.

Owner decision, Justin Hart: adopt the corridor-widths memo as written. `docs/CORRIDOR_WIDTHS.md` in hdfm-framework records "DFM standard widths, temperate forest, version 1" with its terms and sources. The Mad River design is relabelled "Draft on standard widths, version 1" and says a corridor at these widths is mostly edge; it is still not reviewed or signed. The Kansas prairie design stays "Draft on test widths", because version 1 covers temperate forest only. Pricing stays two tiers.

Checked after the swap, on the live site: both design pages carry their labels and the mapping page links the widths record; VergeCommon `/healthz` ok, untouched.

## 25 December: the ground view, drawn from bioregion research

Site container swap from `jdhart81/hdfm-framework` `e54166e4cc749e1d97f00ad23053454b06d1efbe` ([PR #123](https://github.com/jdhart81/hdfm-framework/pull/123)), swapped 25 December at 14:46 UTC with the same script and flags; image `dendriticforest-site:20261225T144225Z-dfm-site`, `sha256:c74bdf4db3bccaa567454311eebf068779e9f7cc6d0df3dddbb876ee0da788a5`; previous image `20261224T214418Z` kept. Checked on the live site: the Mad River page shows the section, its table and image; the Kansas page says the research is not done; VergeCommon `/healthz` ok, untouched.

Owner direction, Justin Hart, 25 December: a drawing of what a corridor looks like on the ground and grown old must rest on research, for the design's own bioregion, into what the traditional old growth was, what the projected mix is under climate change, and what second old growth after even-aged regrowth would hold. Built to that: `docs/FOREST_TRAJECTORY.md` (the research every design needs), `apps/site/tools/ground_view.py` (refuses to draw without it), and a section on each design page showing a recorded past, the present inventory and one labelled scenario, with sources and what was read only by abstract. Researched for the Mad River design (eleven sources, five by abstract only). The Kansas prairie design says the research is not done.

**Site container swapped again 25 December at 15:15 UTC**, from `jdhart81/hdfm-framework` `6370daaebd10b95800f9e93077248445cba1ce1e` ([PR #124](https://github.com/jdhart81/hdfm-framework/pull/124)); image `dendriticforest-site:20261225T151103Z-dfm-site`, `sha256:be309a5aa901ca143491b24da4f3d3de71463c765619d664f5f7d73a0c13d16b`; previous image `20261225T144225Z` kept. Owner request: more rendering in the 2D ground views. Drawing detail only, and a corridor cross-section added to the design page; shares and sources unchanged. Checked on the live site: both images served and the cross-section is on the Mad River page; VergeCommon `/healthz` ok, untouched.

**Site container swapped 25 December at 15:41 UTC**, from `jdhart81/hdfm-framework` `5d48fab284d84127337be0c4155303eb644fac1a` ([PR #125](https://github.com/jdhart81/hdfm-framework/pull/125)); image `dendriticforest-site:20261225T153650Z-dfm-site`, `sha256:6f862c696967fb5fd7c474fcc22f1a753e17ee448fea759102774f93191863c4`; previous image `20261225T151103Z` kept. Owner request: show how the system works in a rotation woodlot, in the same 2D style. The Mad River design page now shows two working stands harvested 30 years apart either side of the corridor at years 0, 20, 40 and 60, with the example arithmetic and a statement that no growth gain from shelter is counted. Checked on the live site: the image is served and the section is on the page; VergeCommon `/healthz` ok, untouched.

**Site container swapped 25 December 2026, 16:23 UTC.** hdfm-framework main `d041f0931810565056a38114d6599ea7f921cc36` (PR #126): ground views drawn against the design's own skyline (GV5) and a sourced income comparison on the Mad River design page (DS6). Image `dendriticforest-site:20261225T161844Z-dfm-site` (`sha256:979f25037443…`); previous image `20261225T153650Z-dfm-site` kept. Checked after the swap: the design page serves the income section with its "not an offer, a valuation or a forecast of income" line, the income chart and the redrawn cross-section load, the Flint Hills page carries no income section, and VergeCommon `/healthz` answers ok. Proxy, Caddyfile, DNS, firewall and VergeCommon production were not touched. Not checked: Firefox, Safari, a real phone.

**Site container swapped 25 December 2026, 16:54 UTC.** hdfm-framework main `d9be2bca7b3f00934f948ca1b354b62dce942cbf` (PR #127): payments for ecological services added to the income comparison on the Mad River design page (LI6). Image `dendriticforest-site:20261225T164956Z-dfm-site` (`sha256:fdf992c2a87f…`); previous image `20261225T161844Z-dfm-site` kept. Checked after the swap: the page serves the new section with "not a price anyone has offered", the income chart loads, and VergeCommon `/healthz` answers ok. Proxy, Caddyfile, DNS, firewall and VergeCommon production were not touched. Not checked: Firefox, Safari, a real phone.

**Site container swapped 25 December 2026, 22:50 UTC.** hdfm-framework main `64f094d004b3e0fb0db4abb716b9172ea20717dd` (PR #129): the premium target for a reserved acre on the Mad River design page (LI7). Image `dendriticforest-site:20261225T224540Z-dfm-site` (`sha256:c9c1ebcecf44…`); previous image `20261225T164956Z-dfm-site` kept. Checked after the swap: the page serves the new section with "payment anyone has agreed to make", and VergeCommon `/healthz` answers ok. Proxy, Caddyfile, DNS, firewall and VergeCommon production were not touched. Not checked: Firefox, Safari, a real phone.

**Site container swapped 25 December 2026, 23:28 UTC.** hdfm-framework main `3ce0cf62e8c97c2670b81854560280ef3f9e8689` (PR #130, dfm-core 0.4.17): the site's engine bundle now carries `connectedArea`. No page changed. Image `dendriticforest-site:20261225T232339Z-dfm-site` (`sha256:6b347002d52e…`); previous image `20261225T224540Z-dfm-site` kept. Checked after the swap: `/vendor/dfm-engine.js` holds `dfm-connected-0.1.0`, the Mad River design page answers 200, and VergeCommon `/healthz` answers ok. Proxy, Caddyfile, DNS, firewall and VergeCommon production were not touched. VergeCommon itself still vendors engine 0.4.15. Not checked: any page in a browser after this swap.

**Site container swapped 26 December 2026 at 12:53:19 UTC** to hdfm-framework `main` at `88636faf9e67055c969b5bbfe87bebfb4ddf82f6` ([hdfm-framework #131](https://github.com/jdhart81/hdfm-framework/pull/131)): the Mad River design page gains "Closing the gap: what a reserve is paid for beyond carbon" (rule LI8), which names the three measures a reviewed reserve record states (connected area, a biodiversity score from 0 to 100, years held), shows where the valley stands on each (the score is shown as not yet measured), and says no pool pays on them today; one card on `/why/` links to it. Image `dendriticforest-site:20261226T124852Z-dfm-site` (`sha256:709e330fb84e6ba5d55eebbf69f338e3b1a5c59d5bd33462ee995825d79dba2c`); previous image `dendriticforest-site:20261225T232339Z-dfm-site` kept. Checked after the swap: the design page serves the section and "Not yet measured here", `/why/` serves the card, the prairie design has no such section, `/` returned 200, and VergeCommon `/healthz` reported ok. Not opened in a browser after the swap. Proxy, Caddyfile, DNS, firewall and secrets not touched. Done by Claude in the owner's DFM project on his instruction ("biodiversity score makes sense update our descriptions as needed").

**Site container swapped 26 December 2026 at 13:46:48 UTC** to hdfm-framework `main` at `12753f956dedc4ea3fe6e2f4b2ced7db5afc487f` ([hdfm-framework #132](https://github.com/jdhart81/hdfm-framework/pull/132)): the Mad River design page now shows a measured biodiversity score, 64 of 100, read 26 December 2026 by version 0.1 of a rule written at Viridis, beside Harvard Forest (64) and Bartlett (61) read the same way, with its four parts and its limits (unreviewed; not shown to rise as a forest grows old; scores a few points apart read as the same). Image `dendriticforest-site:20261226T134209Z-dfm-site` (`sha256:01b77cf803032f221ebb9449b18fcd484afe649828916192f76b13f6b3cf6bb6`); previous image `dendriticforest-site:20261226T124852Z-dfm-site` kept. Checked after the swap: the design page serves "64 of 100" and the limits sentence, `/` and `/why/` returned 200, and VergeCommon `/healthz` reported ok. Not opened in a browser after the swap. Proxy, Caddyfile, DNS, firewall and secrets not touched. Done by Claude in the owner's DFM project on his decision to publish the score.

**Site container swapped 26 December 2026 at 14:49:36 UTC** to hdfm-framework `main` at `5ee422dea4cc759ee053ec6444893ba2a7bf877c` ([hdfm-framework #134](https://github.com/jdhart81/hdfm-framework/pull/134); the commit also carries #133, a publish workflow added by another session, which changes no page): the Mad River biodiversity score is now version 0.2, 73 of 100, with canopy read from Vermont's 2023 lidar and the variety part dropped, beside three Vermont circles read the same way (Killington area 70, Groton State Forest area 69, Middlebury area 64). The page says the two versions cannot be compared and prints the rule's limits. Image `dendriticforest-site:20261226T144451Z-dfm-site` (`sha256:a69012f53ea0dbc1734c1ef0de8c111c227bb8bf3a25375392fc8c84d1f80fc3`); previous image `dendriticforest-site:20261226T134209Z-dfm-site` kept. Checked after the swap: the design page serves "73 of 100" and the three reference places, `/`, `/why/` and `/designs/` returned 200, and VergeCommon `/healthz` reported ok. Not opened in a browser after the swap. Proxy, Caddyfile, DNS, firewall and secrets not touched. Done by Claude in the owner's DFM project on his instruction ("ok continue as needed").
- 26 December 2026, 16:17:07 UTC: site swapped to hdfm-framework `f4dc060298a52d51598e067b4e494ddd8a7f0e9e` (PR #135: the Mad River design page gains "How it was checked": its connected area worked out again with SciPy, Shapely, Makurhini 3.0 and grainscape 1.0.0, all within 1%; the corridor laid over Vermont Conservation Design layers; what was not checked. The home page no longer calls the widths test widths). Image `dendriticforest-site:20261226T161203Z-dfm-site` (sha256:53a7f7dc…); previous image `20261226T144451Z` kept. After the swap the live page served the new section and its figures; `/`, `/why/`, `/designs/` and `/mapping/` returned 200 and VergeCommon `/healthz` was ok. Not checked: the live page in a browser after the swap; Firefox, Safari or a real phone. Proxy, Caddyfile, DNS, firewall and secrets untouched. Server disk 82%.
