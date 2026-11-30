# Shared projects

A shared project is one read-only page that anyone can open from a private link, with no account. It shows a corridor map, a short summary, key figures, findings and a PDF to download. It is built for a phone or tablet: you can open it in a meeting, hand the device over, and send the same link afterwards.

It is part of the self-hosted gateway only (`self-hosted/shared-projects.mjs`). The Cloudflare build does not have it.

## What to know before sharing

- **Anyone holding the link can open the page.** There is no sign-in and no per-person access. Treat the link like the document itself.
- The link is long and random (at least 128 bits), is never listed anywhere on the site, and every response tells search engines not to index it. `/share/` is deliberately *not* in `robots.txt`: a crawler has to be able to read the page to see the "noindex" instruction.
- A project is **private when you add it**. Nothing is reachable until you run `share`.
- `revoke` closes the link at once on the server. A browser that already opened the page may keep its copy for up to 5 minutes, and anything already downloaded stays downloaded.
- **Keep your originals.** Project files live in `<VERGE_DATA_DIR>/shared-projects/` (`/data/shared-projects/` in the container). That folder is **not** part of the nightly backup, which covers the database, evidence files and the deletion ledger only.
- If the `shared-projects` folder does not exist, every `/share/` path returns 404 and nothing else about the site changes.

## Project folder format

Make a folder holding `project.json` and the files it names:

```
my-project/
  project.json
  map.jpg
  my-report.pdf
```

`project.json` (schema 1). Every field is plain text and is HTML-escaped when shown. Only `schema` and `title` are required.

```json
{
  "schema": 1,
  "shared": true,
  "title": "",
  "subtitle": "",
  "preparedFor": null,
  "date": "YYYY-MM-DD",
  "summary": "",
  "caveat": "",
  "stats": [{ "value": "", "label": "" }],
  "findings": [{ "q": "", "a": "" }],
  "images": [{ "file": "map.jpg", "alt": "", "caption": "" }],
  "document": { "file": "x.pdf", "label": "Download the PDF" },
  "mappedBy": { "name": "", "service": "", "email": "", "url": "" },
  "method": { "text": "", "url": "https://vergecommon.com/woodland/" }
}
```

| Field | Notes |
| --- | --- |
| `shared` | Ignored by `add`, which always stores the project private. `share` and `revoke` set it. |
| `caveat` | Shown in a highlighted box under the summary. Say what the map does not claim. |
| `stats` | Up to 12. Two columns on a phone, four on a wide screen. |
| `findings` | Up to 20 question-and-answer pairs. |
| `images` | Up to 12 `.jpg`, `.jpeg`, `.png` or `.webp` files. Each is shown full width; tapping it opens the full-size file, where pinch zoom works. Write a real `alt` description. |
| `document` | One `.pdf`. It downloads as an attachment and is the offline copy. |
| `mappedBy` | Optional. Shown as one small credit at the foot of the page, "Mapped by name", linked to `url` when you give one. `service` and `email` are added only if you fill them in. Leave `mappedBy` out and there is no credit. Any branding lives here, in your data, never in the code. |
| `method` | Optional line and link about how the mapping was done. |

Rules the tool enforces:

- File names are plain names (letters, digits, `.`, `_`, `-`), in the same folder, no sub-folders.
- Each file is at most 25 MB and must really be the type its name says.
- Links (`mappedBy.url`, `method.url`) must start with `https://`.
- Only `project.json` and the files it names are copied. Anything else in the folder is left behind and can never be served.
- Unknown fields are ignored.

## What every page shows

Below the project's own content, every shared page ends with the same block:

- a main button, **Map your own land free with VergeCommon**, which opens `/woodland/`;
- **Share this page**, a mail link that puts the project title and its link into a new message (the page has no scripts, so this is a plain link, not the phone's share sheet);
- **Open-source code**, a link to the VergeCommon repository;
- a short "Add to Home Screen" hint, hidden once the page is opened from the home screen.

The page template shows no prices. Keep prices out of `project.json` and out of the PDF if the page should carry none.

## Commands

There is no web admin page. Run the tool on the server, inside the app container:

```sh
# 1. Put the folder where the container can read it (the data volume is /data inside).
scp -r my-project <server>:/opt/vergecommon/data/incoming/

# 2. Add it. This prints the link. The project is still private.
docker exec vergecommon-app node self-hosted/share-project.mjs add /data/incoming/my-project

# 3. Turn the link on.
docker exec vergecommon-app node self-hosted/share-project.mjs share <token>

# Turn it off again.
docker exec vergecommon-app node self-hosted/share-project.mjs revoke <token>

# See every project and whether it is shared.
docker exec vergecommon-app node self-hosted/share-project.mjs list
```

After `add`, delete the copy in `incoming/`; the server keeps its own copy under `shared-projects/<token>/`. To remove a project completely, `revoke` it and then delete that folder on the server.

To change a project, add the corrected folder as a new project, share the new link and revoke the old one.

## On a phone or tablet

Open the link in Safari, tap Share, then **Add to Home Screen**. The icon opens that one project full-screen. Each project has its own web app manifest scoped to its own link, so two projects give two separate icons. The page needs a connection; the PDF download is the offline copy. A native App Store app is a later step.

## What the gateway does

- Handles every path under `/share/` itself, after the per-client request limit and before any sign-in handling. Nothing is forwarded to the app, and no cookie is read or set.
- Serves only: the page at `/share/<token>/`, `/share/<token>/manifest.webmanifest`, and the files named in `project.json`.
- Returns one identical plain 404 for everything else: bare `/share/`, a malformed or unknown token, a private or revoked project, an unlisted file, and any encoded or dotted path. There is no listing.
- Sends these headers on every response, including the 404:

  ```
  X-Robots-Tag: noindex, nofollow, noarchive
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Cache-Control: private, max-age=300
  Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  ```

- The page is server-rendered HTML with no scripts and system fonts, in light and dark.

Tests: `tests/shared-projects.test.mjs` (synthetic fixture only; no real project is ever committed).
