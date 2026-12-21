# Release: member-pool shares drafted from the corridor each member carries — 20 December 2026

**Deployed 20 December 2026 at 23:57:50 UTC.** The deployed commit is `d1683fe72317c7aa3311e577cc3164883bfa1c79`, the merge of [PR #265](https://github.com/jdhart81/verge-common/pull/265) on `main`. Built, merged and deployed by Claude in the owner's DFM project session, on his standing instruction ("merge and deploy as needed keep building per spec").

## The decision this release rests on

Asked whether an owner's change to the landscape plan should ever lift the harvest protection on their own land, the owner answered on 20 December 2026: "leave it as is change should never lift protection the home owner should get a ecological asset payment from the coop carbon credits etc". So protection stays as the stewards reviewed it, whatever position an owner takes on the plan, and what the owner gets for carrying the corridor is a share of the co-op's programme income.

## What changed

- **A steward proposing an allocation charter can draft the member-pool shares from the corridor each member carries** (`lib/corridor-shares.mjs`, invariants EA1 to EA6; card `components/corridor-share-draft.tsx` above the charter form in Governance).
- **The basis:** hectares of reviewed retained corridor and core area on the woodlots each active member recorded, from the engine's shares analysis, counting only woodlots with a current reviewed consent. Shares are whole basis points that total exactly 100%. Woodlots without consent, and woodlots recorded by someone who is not an active member, are listed and counted as nothing.
- **Not the basis:** timber, value, what the landscape plan asks, or a branch an owner has left off. Protection does not depend on that position, so the share does not.
- **It is a draft.** It fills the charter form and writes the basis into the proposal's text so members see what they vote on. A steward may change anything. Adoption is the existing member vote; programme income then follows the existing holding, settlement, allocation and payment records.
- A steward's shares rows now carry the recording member's id (the co-op's member id, never an account id). Other members' rows are unchanged.
- The software moves no money, certifies no credit and does not say a woodlot is eligible for any programme.
- `lib/node-changes.mjs` (ND3) and `docs/WOODLAND.md` record the decision that a change never lifts protection.

No stored field, no SQL migration, no environment change. The version stays 0.11.0.

## What was checked

- CI on PR #265 passed. 969 tests passed locally; typecheck and lint pass.
- `tests/browser-woodland-spine.mjs` on a local self-hosted build: 20 checks pass, one new (a steward works out the shares, sees one row a member totalling 100% and the woodlots not counted, puts them in the proposal, and the form holds the title, the written basis and the same figures, with no vote opened).
- After the switch, from outside the server: `/healthz` reported the new commit on three consecutive requests; `/`, `/woodland/`, `/try/`, `/network/` and `/privacy/` answered 200.
- **Not checked:** a signed-in page on the production service; a charter proposed, voted and used for an allocation from a drafted set of shares end to end in a browser (the unit tests pass the draft through the charter's own arithmetic).

## Known and left

- Shares are not redrafted by themselves when layers or consents change; a new proposal and vote are needed, and the proposal's text says so.
- A member with no consented woodlot gets a zero share in the draft. Whether such members should have a floor is for each co-op to write into its proposal.
- Whether a co-op's land qualifies for any programme, and any payment, happen outside this software.

## Deployment receipt

| Item                | Value |
| ------------------- | ----- |
| Source commit       | `d1683fe72317c7aa3311e577cc3164883bfa1c79` on `main` |
| Previous production | `d2f6fe3d3098a91ce6c7ba21161146e69f5aceb4` on `main` |
| Source archive      | codeload tarball, SHA-256 `aa6e20fae356ad891cc90574b7f5bf356905c1575b073b8b2033f626cbe6a359`, computed independently and matched against the server's download before the image was built |
| Image               | `vergecommon:20261221-shares-d1683fe`, `sha256:d04e674a5c6452cff2e6393df458dc6f57db8963ea636c10d6bd2f8b6439a40d`, built on the server; the container was started from the image ID |
| Version reported    | `/healthz` reports `0.11.0` and commit `d1683fe72317c7aa3311e577cc3164883bfa1c79` |
| Stage               | Isolated stage passed before the switch |
| Switch              | New container started at 23:57:50 UTC; healthy at the new commit |
| Backups             | Before: `/backups/2026-12-20T23-51-55-512Z-eMu9nV`. After: `/backups/2026-12-20T23-59-09-021Z-RFJEZp`, restore check passed |
| Rollback            | Stopped copy `vergecommon-pre-shares-20261220T235154Z` kept on the server; `/root/v0176-shares.sh rollback 20261220T235154Z` |
| Not touched         | The proxy `vergecommon-web`, its Caddyfile, DNS, firewall and secrets |
