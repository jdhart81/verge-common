# Worldwide adoption

Verge Common is open-source infrastructure for locally governed conservation groups anywhere. No US address or legal entity is assumed. Each co-op chooses a country or territory and accounting currency; local organizers supply the applicable legal and ecological rules.

## Organizer path

1. Create a co-op with your country, region, currency, and member name.
2. Add a project and use the Start checklist. Projects may be member-only or public; parcel records remain private.
3. Search for organizations by country or region. Search links are external; the US land trust directory is explicitly regional. Listed organizer profiles are self-reported, not verified partners.
4. Generate single-use invitations and share them privately yourself. They expire in seven days, can be revoked, and create pending membership requests. Participants create their own hosted account; stewards approve co-op access separately.
5. Enter each parcel in hectares, acres, or square metres. Conversion rounds to the nearest whole square metre; this is recorded area, not a surveyed boundary or carbon estimate.
6. Record a selected program and methodology version, official reference, documented area threshold, compatibility assessment, and unresolved requirements. Only reviewed parcels enter this snapshot. A second steward reviews it. New land or rules require a new assessment.
7. Use the payout illustration to discuss member shares, stewardship costs, and reserves. Enter the agreed policy in a proposal and hold a member vote. Actual allocations use adopted policy and reviewed settlement records.

## What works where

A co-op, its members, projects, events, votes, parcel records, outlines drawn on the street map, woods and hedge sketches, corridor maps drawn by hand, and satellite searches through Copernicus work for land anywhere in the world. Four things use United States public data and reach no further yet. The app says so at the point of use and sends nothing (`lib/coverage.mjs`, CV1 to CV6):

| Feature | Reach today | Elsewhere |
| ------- | ----------- | --------- |
| Scored field and yard plans | The contiguous United States, with plant lists for three regions (Northeast, Central Plains, Northern Rockies valleys) | The choice explains this and cannot be started; woods sketches are offered instead |
| Aerial photo under an outline | United States, from the US Geological Survey | The street map; the photo button says why |
| Public stream lines for a corridor map | United States, from the US Geological Survey | **Read streams from elevation** drafts them from public terrain tiles, between 80° north and south; a steward checks them on the ground, or draws them by hand |
| Figures in a scored plan | Acres, feet and US dollars | Not shown, since scored plans are not made |

Sizes are given in hectares first outside the United States and in acres first inside, always with both. A member who starts with land outside the United States gets a co-op whose country and currency come from their browser's region when it names another country; otherwise both are left for the member to set under the co-op's settings.

Reaching further needs worldwide sources in the planning engine (elevation, climate, soil) and plant lists for each new region, reviewed by someone who knows that region. That is engine work in [contour-alley-designer](https://github.com/viridisconservation/contour-alley-designer), not a setting here.

## Currency and legal boundaries

Each co-op has one accounting currency. Supported currencies come from the runtime's internationalization data. Zero, two, three, and other supported decimal precisions use integer minor units. Historical schema names such as `cents` and `grossCents` mean minor units of the co-op currency; for legacy co-ops the currency is USD. Currency becomes immutable after the first settlement, including rejected records. No FX conversion, mixed-currency aggregation, bank transfer, or tax calculation is performed.

Legal entity, easement, tenure, customary rights, consent, credit ownership, taxation, and distribution rules vary by jurisdiction. The open templates are review aids. They are not universal legal instruments. Organizers must obtain applicable local review and external execution.

Pooling acreage alone is insufficient for carbon eligibility. See [Verra's grouped-project process](https://verra.org/programs/verified-carbon-standard/grouped-projects/) for an example requiring eligibility criteria, geographic boundaries, validation, and verification. The software does not encode every methodology or certify compliance.

## Run it from GitHub

`npm run launch` installs locked dependencies, applies local migrations, and starts a local trial. Never expose that development service to the public. Stop with Ctrl+C; local records remain on the device under the ignored `.wrangler` folder.

The live service uses the bundled Node account gateway, SQLite and private evidence storage behind Caddy on a dedicated server. Follow the [single-server operator guide](../self-hosted/README.md) to run that path. The alternate Cloudflare/Sites path uses a Worker-compatible host, D1, private R2 storage and its trusted identity dispatcher. GitHub hosts source and collaboration; GitHub Pages alone cannot run the shared database, private uploads, or membership system. Deployment and account provisioning still require the operator's configuration; this release does not claim a universal one-click production installer.

## Localization and adoption limits

The interface is currently English. Names, regions, organization text, and project records accept Unicode. Number and date displays use the browser locale. Translation packs, right-to-left interface testing, localized legal templates, low-bandwidth/offline synchronization, verified organization claims and multi-region data residency are future work. Gateway rate limits are implemented; operators still need incident response and abuse monitoring. Hosting in one region is not a promise of local data residency worldwide.

Start with actual local organizers and shareable project activity. Public availability, installations, and invitations are not evidence of active stewardship, retained membership, or viral growth.
