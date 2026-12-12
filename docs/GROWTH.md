# Growing one valley at a time

VergeCommon grows from local, connected groups of neighbors, not from advertising. A co-op starts in one valley, a steward posts once in the town's own forum and holds a walk, members draw their woods, and the gaps in the corridor become personal invitations to the neighbors who own them. A second valley starts when the first runs without its founder in every conversation.

The software supports that loop with these pieces. None of them tracks a person.

| Piece | What it does | Rules |
| --- | --- | --- |
| Short link | A steward gives a public co-op a short address, such as `vergecommon.com/v/mad-river`, to type from a post, a notice or a card | `lib/valley-link.mjs`, VL1 to VL6 |
| Printed invitation card | After making a single-use invitation, a member prints it as a card with a scan code, to hand over or leave in a mailbox | `lib/print-card.mjs`, PC1, PC3, PC4 |
| Printed notice | From the public page, anyone prints a notice for a library or store board: the co-op's name, introduction, next public event and link | PC2 to PC4 |
| Weekly counts | The operator reads eight totals from the server each week | `self-hosted/weekly-counts.mjs`, WC1 to WC4 |
| Open joins (not yet deployed) | A public co-op's stewards can let neighbors join straight away instead of approving each request. At most 20 open joins a day; past that, requests wait. Stewards are told who joined and can remove anyone. Private co-ops always ask | `lib/join-policy.mjs`, OJ1 to OJ11 |
| Invite on join (not yet deployed) | Right after joining a public co-op, a member's next step is to invite the neighbors next to their land, with a ready message, the short link, the share sheet and a printable card. When their own outline and the corridor map are reviewed, the card says which sides of their land the corridor runs on past | `lib/next-step.mjs` WJ1, `lib/neighbor-invite.mjs` WJ2 and WJ3, `lib/corridor-sides.mjs` WJ4 |
| Member card (not yet deployed) | Any member of a public co-op prints a card: the co-op's name, one line, the short link and a scan code | `lib/print-card.mjs`, PC5 |
| Town post (not yet deployed) | Any member of a public co-op copies a ready post for their own town forum, made from the public page and the short link. The member posts it under their own name; the app posts nothing | `lib/town-post.mjs`, TP1 to TP4 |

A landowner's own plan stays theirs: a steward sees and reviews the land, but sees a plan only once the landowner shares it, and cannot remove one that is not shared (FD12).

## The short link

- Set under the co-op's profile, by a steward. Three to forty lowercase letters, digits and single hyphens; a few words the site keeps for itself are refused. One co-op per link.
- It opens only while the co-op is public and not restricted. Anything else under `/v/` gets the same "not found" page.
- Each visit adds one to a count for that link and that day. No cookie is set or read; no address, browser or person is kept.

## The weekly counts

Run on the server:

```
docker exec vergecommon-app node self-hosted/weekly-counts.mjs            # all co-ops
docker exec vergecommon-app node self-hosted/weekly-counts.mjs <co-op id> # one co-op
```

It opens the database read-only and prints totals for the seven days before the run and in all: visits per short link, accounts, land drawn, invitations made and accepted, active members, woodlots joined to a corridor (the corridor's own test), and Pro members. It prints no names and no records of any person.

## Posting in a town forum

Where a town has its own neighborhood forum, the post comes from a member who lives there, under their own name, and asks for one small thing: come to a walk, or draw your woods. It links to the co-op's short link, never to a price, and it is not repeated. Each forum has its own rules; read them first.

## Growing without the founder in every step (not yet deployed)

A co-op stops depending on one person when the people already in it bring the next ones. Stewards can choose **Who can join**: a steward approves each request (the default, and the only choice for a private co-op), or anyone can join straight away. Either way the founding steward can appoint co-stewards, and any steward can approve or remove ordinary members.

The words a member sends always say which it is: "you can join straight away" or "a steward approves each request". The corridor-sides line on a member's card reads only the reviewed corridor map and that member's own outline, so it never shows where anyone else's land is or where the open stretches are; those stay with stewards.
