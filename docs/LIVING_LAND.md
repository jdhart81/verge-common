# The living picture

At the top of every co-op page is one drawing of what the co-op is building: woods, the hedges
between them, a stream, alley rows and homes, with the plants and animals a hedge and an old
wood are for. It is drawn from the co-op's records and from nothing else
(`lib/living-land.mjs`, `components/living-land.tsx`).

| | Rule |
|---|---|
| LL1 | Every element stands for a record the viewer may already see: a home per active member, a wood per mapped woodlot (drawn full once its owner has joined), a hedge per shared plan with a hedge, alley rows when a shared plan has them, a stream once the corridor map is reviewed. |
| LL2 | Plants and animals are illustration. They belong to the kind of element: a hedge is always drawn in flower, a joined wood always with a bird. They never appear because of a link or a count, and the picture always says it is not a count or sighting of wildlife. |
| LL3 | The picture places nothing. Elements sit in fixed slots; no boundary, name or location of any member's land is used. |
| LL4 | The same records give the same picture, for every member. |
| LL5 | At most 4 woods, 3 hedges and 6 homes are drawn. The numbers beside the picture always give the true totals. |
| LL6 | The picture has a text equivalent that states the same totals. |

The picture is not a map and makes no claim about species movement, habitat condition or
ecological outcome. Corridor checks remain structural connectivity only.

## One next step

Under the picture, one card says what to do next (`lib/next-step.mjs`,
`components/next-step-card.tsx`).

| | Rule |
|---|---|
| NS1 | There is one step or none, read from the co-op's records in a fixed order: your land, a second neighbour, a first project, then the crew. |
| NS2 | A step names a kind of thing to do. It never names a person, a business or a place. |
| NS3 | An archived co-op has no next step. |
| NS4 | A step only opens a tab. Following it changes nothing by itself. |
