# Neighbour invitations along a corridor (proposal)

Status: the general invitation card below is built. The corridor-frontier flow further down is still a proposal. Nothing here sends a message.

## Built: Bring in a neighbor (IV1-IV4)

The Members tab opens with one card, **Bring in a neighbor** (`lib/neighbor-invite.mjs`, `components/invite-neighbor.tsx`, tests in `tests/neighbor-invite.test.mjs`).

- IV1. The software sends nothing and looks nobody up. The member shares the link through their own device's share sheet or by copying the message.
- IV2. A member is offered only what the co-op allows. A steward makes a single-use invitation (seven days, and a steward still approves the request). Any member of a public co-op can share its public page. In a private co-op, a member who is not a steward is told to ask one.
- IV3. The message holds the co-op's name and the link, and says truthfully what the link does. It holds nothing about land, members or place. The steward's private reminder is never part of it.
- IV4. An archived co-op invites nobody.
- WJ2. Every member of a public co-op gets a ready message, a copy button, the share sheet and a printable card, all with the co-op's short link when it has one (not yet deployed).
- WJ3. The message says truthfully how joining works in this co-op: straight away, or a steward approves each request (not yet deployed).
- WJ4. When a member's own outline and the corridor map are reviewed, the card can say which sides of their land the corridor runs on past. It is worked out in their browser from those two shapes only, so it shows nothing of anyone else's land and nothing of the open stretches (not yet deployed).

## Why

A forest corridor almost never fits inside one property. When a woodland co-op drafts its old-growth spine, **Find the next woodlots** (`buildOutFrontier`) already lists the recorded woodlots without current consent whose spine touches the committed spine, and the links each would complete. That list is the co-op's natural next conversation. Today a steward has to leave the app to act on it. This proposal closes that gap so each committed woodlot can lead, with consent, to the next one.

## Invariants

1. VergeCommon never looks up, scrapes or infers who owns land. A holder is reached only through a person who already knows them.
2. The app never sends an invitation by itself. A member hands over a private link or printed QR code in person or through their own channel.
3. An invitation grants nothing until a steward approves the request, unless the co-op's stewards chose open joins (OJ1-OJ6, `lib/join-policy.mjs`) ([PILOT.md](PILOT.md)).
4. Joining never implies consent. A woodlot counts as committed only after its holder's pooling consent is recorded and another steward reviews it ([POOLING_SAFEGUARDS.md](POOLING_SAFEGUARDS.md)).
5. Non-steward members keep today's privacy: they see the build-out only as a co-op total, never which woodlots have or have not consented ([WOODLAND.md](WOODLAND.md#privacy-ws8)).
6. Every invitation created from the frontier is recorded in the audit history with who created it and which frontier row it came from, without the holder's name or contact details.

## Flow

1. A steward runs **Find the next woodlots**.
2. Beside each row, the steward chooses **Prepare an invitation**. The app creates an ordinary expiring co-op invitation and shows:
   - the private link and a printable QR card;
   - a short plain-language note the member can adapt: what the co-op is, what the corridor would connect, and that joining commits nothing;
   - the public `/woodland/` explainer.
3. The steward or the member who recorded that woodlot hands the link over themselves.
4. The holder signs in, requests to join and is approved by a steward. Mapping their own boundary and any consent follow the existing reviewed workflows.
5. When the woodlot's consent is reviewed, the co-op's public progress page (if the co-op has chosen to publish one) shows the larger committed share, which is what the next neighbour sees.

## What to measure

- Invitations prepared from the frontier, requests received, members approved, consents reviewed.
- The share of new woodlots that arrived through a frontier invitation (the co-op's own growth rate).
- Time from invitation to reviewed consent.

Counts are software records, not verified attendance or environmental impact.

## Open questions

- Should a member who is not a steward be able to prepare an invitation for a woodlot they recorded themselves?
- Should the printable card carry the co-op's public progress page, or only the `/woodland/` explainer, for co-ops that publish nothing?
- How long should frontier invitations last? Today's default lifetime may be short for a neighbour met at a town meeting.

## Where to invite next (stewards)

Built 6 December 2026 (`lib/open-stretches.mjs`, tests OS1 to OS5 in `tests/open-stretches.test.mjs`).

On the "Bring in a neighbor" card a steward sees the co-op's mapped corridor network with the stretches that no member's land lies on yet, numbered largest first, and the size of each.

- It reads only the latest reviewed corridor layers and the reviewed outlines of recorded land. A draft map is never used.
- It is worked out in the steward's browser. Nothing is stored or sent. Members who are not stewards do not see it, because where the open stretches are shows where neighbors' land is.
- Places, never people. A stretch has a number, a size and a shape. The app holds no list of owners and looks nobody up; the steward knows their neighbors.
- "Largest" means the largest piece of mapped corridor without member land. It is not a judgment of the land or of anyone's willingness, and the standing limit applies: structural connectivity only.
- A steward making an invitation may tick "Say why". The message then carries one fixed sentence: part of the corridor has no member's land on it yet, the neighbor's land may help join it, their land stays theirs and each owner agrees only for their own plot. It names no place, size or person.

Not done: ranking a stretch by which links it would complete (the engine ranks recorded woodlots, in "Find the next woodlots"); an invitation made from one parcel; the same card in the iOS app.

## The corridor map an invitation can carry

A steward making a single-use invitation can choose to let that neighbor see the co-op's mapped corridor before joining. The choice is off unless the steward ticks it, and it is offered only once a second steward has reviewed a corridor map. The invited neighbor opens the link, draws the edges of their woods, and sees them against the corridor, with the share that lies on it and the ready corridor sketches. Rules are `IM1` to `IM7` in `lib/invitation-map.mjs`, tested in `tests/invitation-map.test.mjs`.

- What is sent to the neighbor is the corridor shapes of the latest reviewed map and nothing else: no member, no parcel, no outline of anyone's land, no name and no draft map.
- Only a live invitation opens it. A revoked, expired or used invitation, a wrong link, an invitation made without the choice and a co-op with no reviewed map all get the same answer.
- The neighbor's outline stays in their browser. It is measured there and never sent, so looking tells the co-op nothing about where the neighbor's land is. They can keep the outline in the browser tab, and it is offered once when they add their land after joining.
- Looking does not use the invitation up. This is the one request a signed-out visitor may post to the API; it writes nothing and is limited per visitor.
- The words carry the standing limit: structural connectivity only, not a claim about wildlife movement.
