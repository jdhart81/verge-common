# Growing one valley at a time

VergeCommon grows from local, connected groups of neighbors, not from advertising. A co-op starts in one valley, a steward posts once in the town's own forum and holds a walk, members draw their woods, and the gaps in the corridor become personal invitations to the neighbors who own them. A second valley starts when the first runs without its founder in every conversation.

The software supports that loop with these pieces. None of them tracks a person.

| Piece | What it does | Rules |
| --- | --- | --- |
| Short link | A steward gives a public co-op a short address, such as `vergecommon.com/v/mad-river`, to type from a post, a notice or a card | `lib/valley-link.mjs`, VL1 to VL6 |
| Printed invitation card | After making a single-use invitation, a member prints it as a card with a scan code, to hand over or leave in a mailbox | `lib/print-card.mjs`, PC1, PC3, PC4 |
| Printed notice | From the public page, anyone prints a notice for a library or store board: the co-op's name, introduction, next public event and link | PC2 to PC4 |
| Weekly counts | The operator reads eight totals from the server each week | `self-hosted/weekly-counts.mjs`, WC1 to WC4 |
| Open joins | A public co-op's stewards can let neighbors join straight away instead of approving each request. At most 20 open joins a day; past that, requests wait. Stewards are told who joined and can remove anyone. Private co-ops always ask | `lib/join-policy.mjs`, OJ1 to OJ11 |
| Invite on join | Right after joining a public co-op, a member's next step is to invite the neighbors next to their land, with a ready message, the short link, the share sheet and a printable card. When their own outline and the corridor map are reviewed, the card says which sides of their land the corridor runs on past | `lib/next-step.mjs` WJ1, `lib/neighbor-invite.mjs` WJ2 and WJ3, `lib/corridor-sides.mjs` WJ4 |
| Member card | Any member of a public co-op prints a card: the co-op's name, one line, the short link and a scan code | `lib/print-card.mjs`, PC5 |
| Town post | Any member of a public co-op copies a ready post for their own town forum, made from the public page and the short link. The member posts it under their own name; the app posts nothing | `lib/town-post.mjs`, TP1 to TP4 |
| Try from a co-op page | Every public co-op page offers "Try it on your woods". A visitor sketches their woods with no account, then "Join <co-op> with this land" takes them through sign-up and into the co-op with the outline ready | `lib/viral-loop.mjs`, VG1, VG2, VG4 |
| Show a neighbor | After any sketch, ready words and a link send the next neighbor to the same two-minute try. The visitor shares it; the app posts nothing | `lib/viral-loop.mjs`, VG3 |
| Try counts | Tries per day, how many came from a shared link and how many from a co-op page, in the weekly counts as `tries`. One number per kind per day; no cookie, address or person | `lib/viral-loop.mjs`, VG5 |
| An open door | Anyone sees what public co-ops chose to show, before an account, and can join without land | `lib/commons-feed.mjs`; [OPEN_DOOR.md](OPEN_DOOR.md) |
| Home | The first page a member sees, on the website and in the apps: posts with photos, thanks, coming events, new neighbors, one next step, and the words for inviting a neighbor | `lib/social-feed.mjs`, `lib/post-photo.mjs`; [SOCIAL_CORE.md](SOCIAL_CORE.md) |
| The valley | The whole valley in 3D with its reviewed corridor; a person finds their land and taps the pieces they are open to adding, before any account | `lib/valley-part.mjs`, `lib/open-part.mjs`; [PICK_YOUR_PART.md](PICK_YOUR_PART.md) |
| Map | A member's own land and their neighbors' shown land on one live map, on the website and in the apps, and land added by tapping its corners or walking its edge | `lib/land-map.mjs`, `lib/walk-land.mjs`; [LAND_MAP.md](LAND_MAP.md) |
| Links that open the app | On a phone with the app, a co-op's short link or public page opens that co-op in the app; without it, the website as before. Invitations and sign-ins always open in the browser | `lib/app-links.mjs`, AL1 to AL3 |
| News on the phone | A member can ask their phone to tell them about replies, new posts, neighbors who join and events they are going to | `lib/news.mjs`, NW1 to NW5; NT1 to NT5 below |
| Progress picture | Any member makes a picture of their co-op's own totals and shares it wherever they like. The app posts nothing | `lib/share-picture.mjs`, SP1 to SP5 |
| Agents | An agent asking what VergeCommon can do is given the try page as the next step for a landowner | `lib/viral-loop.mjs`, VG6 |

A landowner's own plan stays theirs: a steward sees and reviews the land, but sees a plan only once the landowner shares it, and cannot remove one that is not shared (FD12).

## The short link

- Set under the co-op's profile, by a steward. Three to forty lowercase letters, digits and single hyphens; a few words the site keeps for itself are refused. One co-op per link.
- It opens only while the co-op is public and not restricted. Anything else under `/v/` gets the same "not found" page.
- Each visit adds one to a count for that link and that day. No cookie is set or read; no address, browser or person is kept.

## Links that open the app

The two store apps open `/v/<link>` and `/network/?coop=<id>` themselves. The website names the apps at `/.well-known/apple-app-site-association` and `/.well-known/assetlinks.json`, from `content/app-links.json`; both answer only on vergecommon.com. The Android file names every certificate Google Play signs with (Play Console, App signing) as well as our upload certificate. If Google's key is ever changed there, add the new one here, or links from a Play install open the browser. A short link is asked of the website before it opens, so its visit is counted as always (VL5).

## News on the phone

- **NT1** It is off until the person turns on **Tell me what's new** and allows notifications. It belongs to that sign-in: signing out, or another person signing in, turns it off and takes back what is still showing.
- **NT2** Each piece of news is told once.
- **NT3** What Home has already shown is not told again.
- **NT4** The phone asks `/api/news` itself and writes the notification itself. There is no push service, key or device list. The phone decides when it looks, at most once an hour and usually a few times a day, so news can be hours late. Nothing here is for anything urgent.
- **NT5** A notification says who, what kind and which co-op. It never holds the words of a post, a place or how to find a meeting (NW3).

## The weekly counts

Run on the server:

```
docker exec vergecommon-app node self-hosted/weekly-counts.mjs            # all co-ops
docker exec vergecommon-app node self-hosted/weekly-counts.mjs <co-op id> # one co-op
```

It opens the database read-only and prints totals for the seven days before the run and in all: visits per short link, accounts, land drawn, invitations made and accepted, active members, woodlots joined to a corridor (the corridor's own test), and Pro members. It prints no names and no records of any person.

## Posting in a town forum

Where a town has its own neighborhood forum, the post comes from a member who lives there, under their own name, and asks for one small thing: come to a walk, or draw your woods. It links to the co-op's short link, never to a price, and it is not repeated. Each forum has its own rules; read them first.

## Growing without the founder in every step

A co-op stops depending on one person when the people already in it bring the next ones. Stewards can choose **Who can join**: a steward approves each request (the default, and the only choice for a private co-op), or anyone can join straight away. Either way the founding steward can appoint co-stewards, and any steward can approve or remove ordinary members.

The words a member sends always say which it is: "you can join straight away" or "a steward approves each request". The corridor-sides line on a member's card reads only the reviewed corridor map and that member's own outline, so it never shows where anyone else's land is or where the open stretches are; those stay with stewards.

## The neighbor-to-neighbor loop

A corridor exists only when the land next door joins, so every landowner has a reason to bring in particular neighbors. The loop puts that reason in front of each visitor:

1. A neighbor hears about the co-op (a town post, a printed notice, a shared link) and opens its page.
2. They try it on their woods: two minutes, no account, nothing about the land sent.
3. They join the co-op with that land, or show the next neighbor the same try.
4. Inside, their next step is to invite the neighbors next to their land (WJ1).

**The number to watch is new members per member.** It is the people who joined after a shared try or an invitation, divided by the members who were there to share. Above one, a valley grows without the founder; below one, it needs more posts and notices. The weekly counts give the parts: `tries.fromShare`, `tries.fromCoopPage`, accounts and invitations accepted.

## The second neighbor

A co-op with one person in it has to become a co-op with two, then three. These rules are in `lib/second-neighbor.mjs`.

- **SN1** A co-op's short link opens its landscape for a person in a browser, with one thing to do: **Add my land**. The co-op's public page is one link away. The phone apps already out read where the link leads, so they, and anything that is not a person's browser, are still sent to the public page. A new app opens the landscape itself.
- **SN2** Progress is told from the first neighbor ("1 of 3 neighbors. 2 more to go."). Below three it counts only members, which the public page already says. It never says or hints how many have added a part.
- **SN3** A steward hears who added a part, because a steward sees the part anyway (OP4). Everyone else hears only that the landscape grew, at 3, 5, 10, 25, 50 and 100 neighbors, with no name or size, and not before the day after. Nobody is told of their own part.
- **SN4** The page made for a town has a way for its reader to ask about the full plan. It is an email the person sends themselves, and it names no price.
- **SN5** The website's main links are Home, Landscape, Find a co-op, My co-ops and Get the app. A person's own map stays on Home and on the landscape page.
- **SN6** The number in SN3 is never more than the landscape page itself counts. A part that is out of date, because its outline or the plan changed, is in neither until its owner picks again (OP6). Without the co-op's plan nothing is told.

## Every landowner can start their town's co-op

A landowner who comes alone used to end in a private co-op that nobody else could find or join. The short start now asks one question, with neither answer picked for them: **start a public co-op for my town or valley**, or **keep it to myself for now**. Choosing public makes "<Town> Woods", public, open to neighbors straight away, with a short link `/v/<town>-woods` when that name is free; their land and name stay private exactly as for any member. Their next step is to invite the neighbors next to their land, so the loop above starts from the first visitor instead of from a founder Viridis has to find.

A member who joined an existing co-op is never asked; they add land to that co-op as before.

## Seeing each other's land

A neighbor joining is the moment the network begins, so both people should see it. The members already there get "Ed joined your co-op" as their next step (NS6, `lib/next-step.mjs`). The co-op map shows the pieces of land side by side. A steward sees every piece, as before; other members see a piece only when its owner has pressed "Show its outline to members", and otherwise learn how many are not shown (SL5 and SL6, `lib/shared-land.mjs`). The short link, the invitation and the public page show none of it.

## Being found without anyone posting

Each public co-op page has its own title and description (its name, region and introduction; nothing else) so a search for woods in that town can land on it, and `/sitemap-coops.xml` lists every public co-op whose profile passed moderation and that has no operator restriction. `robots.txt` and `llms.txt` point to it, and `llms.txt` tells agents that a landowner's first step is the no-account try.
