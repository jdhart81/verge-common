# VergeCommon

[![Check](https://github.com/jdhart81/verge-common/actions/workflows/check.yml/badge.svg)](https://github.com/jdhart81/verge-common/actions/workflows/check.yml) [![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/jdhart81/verge-common/badge)](https://scorecard.dev/viewer/?uri=github.com/jdhart81/verge-common) [![VergeCommon MCP server on Glama](https://glama.ai/mcp/servers/jdhart81/verge-common/badges/score.svg)](https://glama.ai/mcp/servers/jdhart81/verge-common) [![VergeCommon hosted MCP connector on Glama](https://glama.ai/mcp/connectors/io.github.jdhart81/vergecommon/badges/score.svg)](https://glama.ai/mcp/connectors/io.github.jdhart81/vergecommon)

**Part of [Viridis Conservation](https://viridisconservation.com).** Read the research findings at [viridisconservation.com/findings](https://viridisconservation.com/findings). Viridis's [paid services](https://viridisconservation.com/services) are separate from this open project.

## What if conservation could be an open-source project?

**Enter VergeCommon: open tools for people caring for the places they share.**

Organize a local conservation project, document the work, and make decisions together. From hedgerows and woodlots to larger landscapes, communities should be able to inspect, adapt, and improve the tools they depend on.

**Early cooperative pilot.** The shared website is live with browser accounts, private co-ops and scoped agent access. The repository also includes the self-hosted account/storage runtime and native participation source. This is an invitation to build and test with us. Real partner adoption and verified environmental impact have not yet been demonstrated. See [current status](STATUS.md) and [service coverage](docs/SERVICE_COVERAGE.md) for what is live and what remains.

**Try it from your agent in one line.** The five public tools need no account or token: `claude mcp add --transport http vergecommon https://vergecommon.com/mcp`. Other MCP clients: [Try it from your agent](#try-it-from-your-agent).

## Find your first contribution

| You bring | Start here |
| --- | --- |
| Local conservation experience | Walk through one activity with synthetic records and report the first confusing step. |
| Field or research experience | Review the [monitoring workflow](docs/MONITORING.md) and identify missing evidence or uncertainty. |
| Design or accessibility skills | Try the planner with a keyboard or narrow screen; report a reproducible barrier. |
| Development skills | Run the project locally and choose a bounded task from [the contributor guide](CONTRIBUTING.md). |

[Quickstart](docs/QUICKSTART.md) · [Contribution guide](CONTRIBUTING.md) · [Roadmap](ROADMAP.md) · [Pilot checklist](docs/PILOT.md) · [Launch kit and release gates](docs/LAUNCH.md)

## Explore the project

[Website](https://vergecommon.com) · [Conservation network](https://vergecommon.com/network/) · [Member workspace](https://vergecommon.com/workspace/) · [Account and device access](https://vergecommon.com/account) · [Contribute](CONTRIBUTING.md)

`vergecommon.com` is the canonical service address. **For what is live, verified and still open right now, read [STATUS.md](STATUS.md).** The deployed service includes the launch foundation ([PR #2](https://github.com/jdhart81/verge-common/pull/2)) and the [conversation actions](docs/CONVERSATION_ACTIONS.md) and social sign-in work ([PR #3](https://github.com/jdhart81/verge-common/pull/3)). Dated deployment receipts and reviews live in [docs/history/](docs/history/). Co-op and project publication is opt-in; member records and private land evidence retain their server-side access rules.

## Start your own community

For the self-hosted application, use Node 24.19.0 and follow [the single-server operator guide](self-hosted/README.md). It includes browser accounts, SQLite, private evidence files, device tokens, hosted MCP, deployment configuration, and backup/restore procedures. Build and exercise an isolated local instance before publishing it.

The original Cloudflare/Sites development path remains available through `npm run launch` with Node.js 22.13+. Its identity is a development fixture; never expose that development server publicly. In either workflow, create a co-op and follow the **Start** checklist. See [Worldwide adoption](docs/WORLDWIDE.md) for regional setup.

## Woodland projects: the old-growth corridor

Map the corridor where the crown trees are never cut, so it can grow back into old growth, and plan every harvest in the woods around it so the corridor stays whole. The corridor is the old-growth spine: retained forest along streams, valleys and ridges, mapped whole and built woodlot by woodlot as owners consent. A plantation or a stand of introduced species is never projected as old growth, and a corridor is never replanted with introduced species. Structural connectivity only; not a claim about species movement, genetics, regulatory compliance or old-growth condition. Age is reported, never condition. See the [woodland guide](docs/WOODLAND.md) and [vergecommon.com/woodland](https://vergecommon.com/woodland/).

## Part of the Viridis open commons

VergeCommon is one of five open projects that build on each other. Each one is useful alone; together they carry a piece of land from a map to a verified result.

| Project | What it does | Where |
| --- | --- | --- |
| Dendritic Forest Management (DFM) | Lays out a connected, branching backbone of no-cut forest through a working landscape, and checks that it stays connected as harvests are planned. Streams are one source of a branch, not the rule ([what DFM is](https://github.com/jdhart81/hdfm-framework/blob/main/docs/DFM_DEFINITION.md)). MIT. | [hdfm-framework](https://github.com/jdhart81/hdfm-framework) · [dendriticforest.com](https://dendriticforest.com) |
| VergeCommon | Lets neighbours run a local conservation co-op: private mapping, parcel-by-parcel consent, evidence and shared decisions. Runs DFM inside its woodland projects. AGPL-3.0. | [verge-common](https://github.com/jdhart81/verge-common) · [vergecommon.com](https://vergecommon.com) |
| Global Soil Intelligence Project (GSIP) | Builds an open soil spectral reference library, with phone and web capture. MIT code, ODbL data. | [gsip](https://github.com/global-soil-intelligence/gsip) |
| ViridisOS | Turns verified results into recomputable conservation modules and certificates anyone can check. Apache-2.0. | [viridisos](https://github.com/jdhart81/viridisos) |
| Viridis Research | The public, machine-checked research record behind the methods. CC BY 4.0. | [viridis-research](https://github.com/jdhart81/viridis-research) |

How they connect: DFM finds where a corridor runs. The corridor almost always crosses property lines, so VergeCommon gives the neighbours along it a private place to organize and consent. GSIP adds soil evidence from the same ground. ViridisOS lets anyone recompute what was claimed, and Viridis Research holds the proofs those checks rest on. Viridis Conservation ([viridisconservation.com](https://viridisconservation.com)) offers professional old-growth corridor mapping for land trusts, towns and landowner groups, built on this same open engine.

Built something with one of these? Add the badge and tell us in an issue, so we can link back:

```markdown
[![Part of the Viridis open commons](https://img.shields.io/badge/Viridis-open%20commons-2e7d32)](https://github.com/jdhart81/hdfm-framework#part-of-the-viridis-open-commons)
```

## Agents and MCP

Agents learning about VergeCommon can start at [`llms.txt`](https://vergecommon.com/llms.txt) (source: [public/llms.txt](public/llms.txt)) and [AGENTS.md](AGENTS.md), which explain how to help a person start a co-op and how to contribute.

The [MCP server](mcp/README.md) supports local stdio and authenticated Streamable HTTP at `/mcp` in the self-hosted runtime. Local stdio offers public discovery and hypothetical pooling/allocation drafts. Hosted tokens with `mcp:read` can also read the owner's permitted workspaces; `mcp:write` adds bounded project, member-update, task and RSVP commands. App tokens and MCP tokens are separate scopes.

The five public discovery and planning tools work on the hosted endpoint without an account (rate limited). For private co-op tools, create a personal agent token from `/account`, store it in the client's secret settings, and revoke it when finished. Private access requires bearer support; OAuth is not implemented. Agents cannot approve legal/financial records, escalate membership, issue credits, execute payments, or publish public updates. The live endpoint passed initialization, private-read, bounded-write and denied-financial-command acceptance checks on September 19, 2026.

Listed on Glama: [VergeCommon MCP server](https://glama.ai/mcp/servers/jdhart81/verge-common) (this repository) and [VergeCommon hosted connector](https://glama.ai/mcp/connectors/io.github.jdhart81/vergecommon) (`https://vergecommon.com/mcp`).

### Try it in ChatGPT

Two related Viridis tools are published ChatGPT apps. Open one in ChatGPT, add it and ask in plain words; there is no account, key or setup, and the first 10 calls a day are free. They are separate hosted services, not part of this repository.

- [Viridis GHG Ledger](https://chatgpt.com/plugins/plugin_asdk_app_6aebb509f8d8819196202a14ab8627b5): Scope 1, 2 and 3 emissions from activity data such as kWh, therms or fuel, with the factor and source on every line. Try: `Calculate our 2025 footprint: 12,000 kWh purchased electricity in California (eGRID CAMX) and 800 therms of natural gas.`
- [Viridis Regulatory Radar](https://chatgpt.com/plugins/plugin_asdk_app_6aebb404b6c48191a42638fe14367e6b): which climate disclosure rules (California SB 253 and SB 261, EU CSRD, ISSB and others) may apply to an organization, with dates and official sources. Results are a screening, not a legal determination.

### Try it from your agent

The five public tools need no account or token. In Claude Code:

```sh
claude mcp add --transport http vergecommon https://vergecommon.com/mcp
```

Other MCP clients that take a JSON config can add it as a remote Streamable HTTP server with no headers (field names vary by client; some call the type `streamable-http`, some need only the `url`):

```json
{
  "mcpServers": {
    "vergecommon": {
      "type": "http",
      "url": "https://vergecommon.com/mcp"
    }
  }
}
```

Prompts to paste, which work without a token:

1. What can VergeCommon do for me without an account, and are there any public conservation co-ops I could look at?
2. Show me VergeCommon's example of how a conservation co-op pools its work and shares any income, and explain it in plain words.
3. Using VergeCommon, take the example pooling draft and recalculate it with member shares of 50, 30 and 20 percent and a 30 percent ecological reserve. What would each member's illustrative share be?

Limits: without a token you get only the five public tools (`vergecommon_capabilities`, `list_public_coops`, `get_public_coop`, `example_pooling_draft`, `prepare_pooling_draft`), rate limited to 60 requests a minute per client and 600 a minute in total. Private co-op tools need a personal agent token that you create on your [account page](https://vergecommon.com/account) and send as an `Authorization: Bearer` header.

## What is implemented

- Visible, online browser workspaces refresh every 30 seconds without discarding mounted drafts; permission-aware review reminders include monitoring and financial records.
- Stewardship and treasury receipts complement member payment receipts, with independent review, exact allocation reconciliation and project-bound evidence. These records do not send money.
- Guided co-op actions inside Discussion for private mapping, consent, evidence, partner participation, agreements, governance and external receipts, with role-aware choices and retained drafts. [Conversation actions](docs/CONVERSATION_ACTIONS.md).
- A single-server Node runtime with durable SQLite and private evidence files, an authenticated gateway, username/password accounts, recovery codes, account export/closure, and revocable device/agent tokens.
- Boundary-derived area estimates, overlap screening, reviewed parcel-specific consent, scoped agreement coverage, stale-record detection, and withdrawal/revocation history. [Pooling safeguards](docs/POOLING_SAFEGUARDS.md).
- iPhone/iPad source for authenticated member workspaces, member posts, explicit field-draft submission and deliberate photo/PDF/text evidence submission. A protected, account-bound queue retains exact retry requests through interrupted connections. Public discovery and the protected offline journal remain available; signing, device acceptance and Apple distribution are separate release steps.

- Exportable imagery jobs and an independent NDVI screening worker, with validated result imports and human review. [Worker instructions](workers/imagery/README.md).


- Private versioned GeoJSON boundaries, independent review, explicit external-search consent, Copernicus Sentinel-2 catalogue discovery, and reviewed field observations. See [Monitoring](docs/MONITORING.md).


- A member community board with shared events, capacity-aware RSVPs, private calendar downloads, project discussions, and steward moderation.


- A guided six-step co-op setup, local organization discovery links, and self-reported organization profiles.
- Single-use private invitations with expiry, revocation, and steward approval before record access.
- Country/territory and accounting currency settings, correct currency minor units, and hectares/acres/m² intake.
- Snapshot-based carbon pathway assessments with methodology references and independent human review.
- A worked payout preview before members propose and vote on their policy.
- Signed-in, durable co-op workspaces with steward/member roles and membership requests.
- Opt-in co-op/project discovery, general-region search, shareable links, updates and moderation.
- Projects, assigned conservation actions, completion records, and private parcel/consent intake.
- Private agreement submissions with independent review and externally executed instrument references.
- Private PDF/image/text uploads, SHA-256 file digests, evidence submissions and independent review; exact upload retries, cancellation, expiry and durable cleanup.
- Partner representative invitations, acceptance, own authority evidence, independent co-op review and withdrawal. This grants no extra permissions and does not independently verify an organization.
- Coarse capacity warnings and a finite reserve for authorized safety actions; ordinary additions pause before the hard limit.
- Versioned allocation-charter proposals with frozen electorates, member votes, quorum, and tallies.
- External legal authority, serialized credit holding, settlement, allocation, payment receipt, and retirement records.
- Two-person reviews, integer-cent allocations, per-co-op quantity caps, duplicate references, and linked audit history.
- Scoped JSON exports, membership removal, member exit, and workspace archival.
- The separate hypothetical `/coop/` calculator and device-local `/demo/` stewardship planner.

## What the system does not execute

Verge Common does not form legal co-ops, execute or record deeds, certify ecological measurements, issue or transfer registry credits, initiate sales, send payments, or independently validate bank/registry receipts. Authorized people and external institutions perform those actions. The system stores their supporting records and review decisions.

The cooperative preparation and operational record workflows are implemented; direct registry and payment-provider integrations are not. A `reviewed` receipt means another steward recorded a review, not that a bank or registry independently authenticated it to the software. See [OPERATIONS.md](docs/OPERATIONS.md) and [COOPERATIVE_SYSTEM.md](docs/COOPERATIVE_SYSTEM.md).

## Local development

For a local instance of the self-hosted production build, use Node 24.19.0:

```sh
npm ci
npm run build:selfhost
VERGE_DATA_DIR=/tmp/vergecommon-local-data npm run start:selfhost
```

Open the printed loopback URL and register a local account. Keep its recovery code privately. The data path is persistent; use a dedicated empty path for synthetic acceptance tests. Follow the [operator guide](self-hosted/README.md) for canonical origin, reverse proxy, durable volumes and production settings.

For the original Cloudflare/Sites development workflow, use Node.js 22.13+ and npm. This development-only sign-in server must stay local:

```sh
npm ci
npm run db:migrate:local
npm run dev
```

Open the printed local URL and use Sign in. Local data and files live under ignored `.wrangler/`. The default local identity is a development fixture, not a production account.

## Validation

For exact commands with expected output, including a woodland corridor check reproduced with the open DFM engine, see the [quickstart](docs/QUICKSTART.md). To cite VergeCommon, use [CITATION.cff](CITATION.cff).

```sh
npm test
npm run typecheck
npm run lint
npm run build:selfhost
```

With a local self-hosted production build running against dedicated synthetic data:

```sh
VERGE_TEST_ORIGIN=http://127.0.0.1:3100 python3 tests/selfhost_acceptance.py
```

This checks independent accounts, invitations and access boundaries, version conflicts/retries, evidence storage, token scopes/revocation, hosted MCP and account closure. The runner defaults to local services and requires explicit opt-in for private synthetic fixtures on the canonical production service. Check [feature acceptance](docs/FEATURE_ACCEPTANCE.md) and the [deployment receipt](docs/history/DEPLOYMENT_2026-09-19.md) for actual results.

With the original Cloudflare development server running, run its HTTP persistence/concurrency checks:

```sh
python3 tests/http_integration.py
```

Local tests use synthetic records and archive their workspaces. The separately authorized production acceptance run also used private synthetic records, archived its workspace and closed its test login accounts.

## Hosting and authentication

Two runtime paths share the same routes, SQL schema, co-op state transport and domain commands:

- **Self-hosted Node:** `npm run build:selfhost` builds the shared app for the bundled gateway. SQLite adapters replace D1 and private local evidence replaces R2. A single application process runs behind Caddy; the internal app listener is loopback-only. Browser accounts use salted scrypt password hashes and secure session cookies. Expiring device/agent tokens are stored hashed, checked on each request and revocable. Cookie writes require the canonical origin; verified bearer clients use their own scopes without copying browser cookies.
- **Cloudflare/Sites:** `npm run build` retains the Worker, D1 and R2 deployment. The Sites dispatcher supplies authenticated identity and strips caller identity headers. `.openai/hosting.json` retains the original hosting project ID; forks must use their own project and storage bindings.

Both paths enforce co-op membership and roles inside the private APIs. Never expose the internal application listener or trust caller-supplied identity headers. Self-hosted accounts use usernames and a one-time recovery code, with no email verification, email reset, MFA or OAuth provider. Save the recovery code securely. Password change/recovery revokes earlier sessions and tokens. See [Security](SECURITY.md), [architecture](docs/ARCHITECTURE.md) and [the operator guide](self-hosted/README.md).

The self-hosted adapter applies the existing initial SQL migration transactionally. It does not automatically copy data or identity from an existing Sites deployment. Preserve deployed migration history and rehearse any later schema or record migration with a backup.

## Data boundaries and operating limits

Public profiles show only explicitly public project summaries/updates, general regions, and active member counts. Agreements, land references and evidence are restricted to their submitters and stewards. Members can inspect co-op governance and financial records; payout bank details are not collected. Files download as attachments. Review the [privacy policy](PRIVACY.md).

The self-hosted runtime supports one application process and one local SQLite database; it is not a replicated/high-availability deployment. Daily local backups are active, staging and production restore verification passed, and an initial matching production archive was copied offhost. See the deployment receipt for the exact recovery results. A recurring encrypted offsite schedule and recovery-key custody still require operator configuration. Each co-op is an atomically versioned aggregate with a 750 KB hard application limit, 500 member records and 5,000 audit events. In the next candidate, ordinary growth pauses at 650 KB or 4,500 audit events to reserve finite space for authorized safety actions; a private capacity banner warns members. File storage is limited to 200 files per co-op, 4 MB each. This architecture favors correctness for initial partner co-ops; a normalized event/record store is required before larger deployment. Cross-co-op or cross-installation registry claims still need the external registry's authoritative duplicate/custody checks.

## Mission and sustainability

The platform takes no percentage of credit sales. Co-op-approved stewardship and treasury allocations remain co-op funds. Optional hosted operation/support may fund maintenance; no paid service or financial outcome is promised by this release.

The repository contains the clean public system. Separate private research, proof candidates, production records, and private pilot source were not published as a bulk release. No formal or ecological certification is claimed.

## Part of the Viridis open-source commons

Planning where forest stays, along streams, ridges or hedgerows? [DFM](https://github.com/jdhart81/hdfm-framework) produces retention options a co-op can review together, and [GSIP](https://github.com/global-soil-intelligence/gsip) adds soil observations. The handoff between them is manual today.

This project is one of a connected set of open tools from Viridis. Each stands on its own; together they run from field evidence to checked decisions.

**Conservation commons**

- **VergeCommon** (this repository): community conservation co-ops with consent-based land mapping, field evidence and group decisions
- [Dendritic Forest Management (DFM)](https://github.com/jdhart81/hdfm-framework): lay out and test a branching backbone of retained forest, with traceable inputs and portable reports
- [Global Soil Intelligence Project (GSIP)](https://github.com/global-soil-intelligence/gsip): contribute soil observations and explore open soil maps with explicit uncertainty

**Verifiable science**

- [Viridis Canon](https://github.com/jdhart81/viridis-canon): machine-checked Lean 4 mathematics for ecological decisions, with a DOI for every result
- [ViridisOS](https://github.com/jdhart81/viridisos): open reference runtime for DOI-backed decision modules and recomputable results
- [Viridis Research](https://github.com/jdhart81/viridis-research): the nightly public research record, each claim labeled by what a verifier actually checked
- [ProofLens](https://github.com/jdhart81/prooflens): see what a Lean statement means before reading the proof

**Agent tools**

- [Viridis Agent Fleet](https://github.com/jdhart81/viridis-agent-fleet): open-source MCP agents with deterministic, auditable cores
- [EnergyAI MCP](https://github.com/jdhart81/energyai-mcp): energy-planning estimates and incentive sources for AI agents

Browse every project on the [Viridis profile](https://github.com/jdhart81). If this one is useful to you, a star helps other people find it.

## License

Original code and original workflow templates: GNU AGPL v3.0 only. See [LICENSE](LICENSE), [NOTICE](NOTICE), and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Dependency code retains its own licenses. Forks are welcome; do not imply endorsement through the Verge Common name.

## Shared service and native app

The website and native client use this repository's co-op service. See [architecture and legacy reconciliation](docs/ARCHITECTURE.md), [iPhone/iPad build status](ios/README.md), [Android build status](android/README.md) and the [phone app release plan](docs/MOBILE_RELEASE.md). Native public discovery, personal-device authentication, member posts, private discussion replies with protected explicit retries, and explicit field observation submission are implemented against `https://vergecommon.com`. Advanced governance, invitations, mapping and financial workflows use the website. Physical-device acceptance, signing and TestFlight/App Store distribution remain release requirements; source implementation is not a distributed mobile release.

### Participation loop in v0.9.0

Share one public project, activity or progress page, with a social preview and QR code. A recipient previews the purpose before signing in, requests steward approval and returns to the same activity. Record actual attendance and completed work, obtain another steward’s review, then preview/publish or withdraw the public result. Precise meeting instructions, boundaries, member names and files stay private.

Open **Care & participation** inside a co-op to assign dated/recurring care and disturbance responses, submit supporting evidence, review completion, enable optional browser reminders and view the steward’s participant report. Mark test accounts appropriately before using that report; anonymous visitors and causal virality are not measured. See [service coverage](docs/SERVICE_COVERAGE.md), [privacy](PRIVACY.md) and the [operator recovery notes](self-hosted/README.md).
