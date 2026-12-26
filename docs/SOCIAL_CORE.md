# Home, thanks and photos

What a member sees first: everything happening in their co-ops, on the website and in both phone apps, from one answer (`GET /api/feed`). The rules are in the code that keeps them, and each has a test in `tests/social-core.test.mjs`.

| Part | What it does | Rules |
| --- | --- | --- |
| Home feed | Posts, neighbors who joined, and coming events from every co-op a person belongs to, newest first. Also one next step, the co-ops, and the words for inviting a neighbor | `lib/social-feed.mjs`, SF1 to SF6 |
| Thanks | One per member per post. A count, never a list of names | `lib/social-feed.mjs`, TH1 to TH3 |
| Photos on posts | One still photo on a post, with an optional description | `lib/post-photo.mjs`, PH1 to PH4 |

More rules:

- **PV1** `GET /api/photos?coop=&post=` answers only whoever may read the post: a member who can see it, or anyone when the post is on the public page. The file's own id is never shown, and everything else gets the same "not found".
- **RP1** A member can take their own post back. Its words and photo go, unless a report about it is still open; then a steward decides first.
- **EP1** Deleting an account deletes its thanks and its photos, also when a backup is restored.
- **GP8** A photo post can be reported and its author blocked, exactly like a post in words. A steward hides it.

## Limits

- A photo is at most 2 MB and 4,096 pixels on a side. The apps and the website make it smaller first (1,600 pixels).
- 500 photos on posts per co-op, apart from the 200 evidence files. Each person also has one 500 MB limit for all their files.
- Home reads the 100 co-ops a person belongs to that changed last.
- A co-op pauses new activity at 4,500 saved changes (`lib/workspace-capacity.mjs`). Thanks do not count toward it. Posts, replies and event answers do.

## Where a photo was taken

A phone writes the place into a photo. The apps and the website redraw the picture, which leaves that out, and the server removes it again from whatever arrives, before storing anything (PH1). What the picture itself shows is the member's choice, and the forms say so.
