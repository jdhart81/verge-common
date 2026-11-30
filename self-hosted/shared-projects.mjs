// Shared projects: read-only project pages opened from a private link, no account.
//
// Invariants (tests/shared-projects.test.mjs):
//   I1 No account: the page, its images, its PDF and its manifest need no cookie or token.
//   I2 Dormant: with no <VERGE_DATA_DIR>/shared-projects folder every /share/ path is 404.
//   I3 Private by default: a project is served only while project.json says "shared": true.
//   I4 One 404: bare /share/, a bad or unknown token, an unlisted file and any traversal all
//      get the same plain 404 with no listing.
//   I5 Every /share/ response carries SHARE_HEADERS.
//   I6 Every project.json value is HTML-escaped; the page has no scripts and no outside sources.
//   I8 Zoom is never blocked; the PDF is an attachment; the manifest is scoped to the project.
//
// The gateway never forwards these paths to the app and never reads or sets a cookie here.
// Project files live only on the server. Nothing about a real project belongs in this repository.
import { randomBytes } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  lstat,
  mkdir,
  open,
  readFile,
  readdir,
  realpath,
  rename,
  copyFile,
  writeFile,
  rm,
} from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';

export const SHARE_PREFIX = '/share/';
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{22,64}$/;
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_PROJECT_JSON_BYTES = 256 * 1024;
const FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}$/;
const IMAGE_TYPES = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};
const MANIFEST_NAME = 'manifest.webmanifest';
export const SOURCE_REPOSITORY = 'https://github.com/jdhart81/verge-common';
export const MAP_YOUR_OWN_PATH = '/woodland/';
// The same wording rule as the rest of VergeCommon: mapping is never described this way.
const BANNED_WORD = /certifie[d]/i;

export const SHARE_HEADERS = Object.freeze({
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Cache-Control': 'private, max-age=300',
  'Content-Security-Policy':
    "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
});

export const sharedProjectsRoot = (dataDir) =>
  resolve(dataDir, 'shared-projects');

export const newToken = () => randomBytes(16).toString('base64url');

/** True for any request path the share handler owns, before or after URL normalisation. */
export function isSharePath(rawUrl, normalisedPath) {
  const raw = String(rawUrl ?? '').split(/[?#]/)[0];
  return [raw, String(normalisedPath ?? '')].some(
    (path) => path === '/share' || path.startsWith(SHARE_PREFIX),
  );
}

export const escapeHtml = (value) =>
  String(value ?? '').replace(
    /[&<>"'`]/g,
    (c) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
        '`': '&#96;',
      })[c],
  );

const extension = (name) => name.slice(name.lastIndexOf('.') + 1).toLowerCase();
const isName = (name) =>
  typeof name === 'string' && FILE_NAME.test(name) && !name.includes('..');

function httpsUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

/**
 * Checks a parsed project.json (schema 1) and returns a clean copy holding only known fields.
 * Throws an Error whose message names the first problem. Unknown fields are ignored.
 */
export function validateProject(input) {
  const fail = (message) => {
    throw new Error(`project.json: ${message}`);
  };
  if (!input || typeof input !== 'object' || Array.isArray(input))
    fail('must be a JSON object.');
  if (input.schema !== 1) fail('"schema" must be 1.');
  if (input.shared !== undefined && typeof input.shared !== 'boolean')
    fail('"shared" must be true or false.');
  const text = (value, name, max, required = false) => {
    if (value === undefined || value === null || value === '') {
      if (required) fail(`"${name}" is required.`);
      return '';
    }
    if (typeof value !== 'string') fail(`"${name}" must be text.`);
    const trimmed = value.trim();
    if (trimmed.length > max)
      fail(`"${name}" is longer than ${max} characters.`);
    if (BANNED_WORD.test(trimmed))
      fail(`"${name}" uses a word VergeCommon never applies to mapping.`);
    if (required && !trimmed) fail(`"${name}" is required.`);
    return trimmed;
  };
  const list = (value, name, max) => {
    if (value === undefined || value === null) return [];
    if (!Array.isArray(value)) fail(`"${name}" must be a list.`);
    if (value.length > max) fail(`"${name}" has more than ${max} entries.`);
    return value.map((item, i) => {
      if (!item || typeof item !== 'object' || Array.isArray(item))
        fail(`"${name}[${i}]" must be an object.`);
      return item;
    });
  };
  const link = (value, name) => {
    if (value === undefined || value === null || value === '') return '';
    const href = typeof value === 'string' ? httpsUrl(value.trim()) : null;
    if (!href || href.length > 500) fail(`"${name}" must be an https:// link.`);
    return href;
  };
  const project = {
    schema: 1,
    shared: input.shared === true,
    title: text(input.title, 'title', 160, true),
    subtitle: text(input.subtitle, 'subtitle', 240),
    preparedFor: text(input.preparedFor, 'preparedFor', 200) || null,
    date: text(input.date, 'date', 10),
    summary: text(input.summary, 'summary', 4000),
    caveat: text(input.caveat, 'caveat', 2000),
    stats: list(input.stats, 'stats', 12).map((s, i) => ({
      value: text(s.value, `stats[${i}].value`, 40, true),
      label: text(s.label, `stats[${i}].label`, 120, true),
    })),
    findings: list(input.findings, 'findings', 20).map((f, i) => ({
      q: text(f.q, `findings[${i}].q`, 300, true),
      a: text(f.a, `findings[${i}].a`, 2000, true),
    })),
    images: list(input.images, 'images', 12).map((image, i) => {
      if (!isName(image.file) || !IMAGE_TYPES[extension(image.file)])
        fail(`"images[${i}].file" must be a plain jpg, png or webp file name.`);
      return {
        file: image.file,
        alt: text(image.alt, `images[${i}].alt`, 400),
        caption: text(image.caption, `images[${i}].caption`, 600),
      };
    }),
    document: null,
    mappedBy: null,
    method: null,
  };
  if (project.date && !/^\d{4}-\d{2}-\d{2}$/.test(project.date))
    fail('"date" must be YYYY-MM-DD.');
  if (project.date && Number.isNaN(Date.parse(`${project.date}T00:00:00Z`)))
    fail('"date" is not a real date.');
  if (input.document !== undefined && input.document !== null) {
    const d = input.document;
    if (typeof d !== 'object' || Array.isArray(d))
      fail('"document" must be an object.');
    if (!isName(d.file) || extension(d.file) !== 'pdf')
      fail('"document.file" must be a plain pdf file name.');
    project.document = {
      file: d.file,
      label: text(d.label, 'document.label', 80) || 'Download the PDF',
    };
  }
  if (input.mappedBy !== undefined && input.mappedBy !== null) {
    const m = input.mappedBy;
    if (typeof m !== 'object' || Array.isArray(m))
      fail('"mappedBy" must be an object.');
    const email = text(m.email, 'mappedBy.email', 200);
    if (email && !/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email))
      fail('"mappedBy.email" must be an email address.');
    const mappedBy = {
      name: text(m.name, 'mappedBy.name', 120),
      service: text(m.service, 'mappedBy.service', 160),
      email,
      url: link(m.url, 'mappedBy.url'),
    };
    if (Object.values(mappedBy).some(Boolean)) project.mappedBy = mappedBy;
  }
  if (input.method !== undefined && input.method !== null) {
    const m = input.method;
    if (typeof m !== 'object' || Array.isArray(m))
      fail('"method" must be an object.');
    const method = {
      text: text(m.text, 'method.text', 1000),
      url: link(m.url, 'method.url'),
    };
    if (method.text || method.url) project.method = method;
  }
  const names = [
    ...project.images.map((image) => image.file),
    ...(project.document ? [project.document.file] : []),
  ];
  if (new Set(names.map((n) => n.toLowerCase())).size !== names.length)
    fail('two entries name the same file.');
  return project;
}

/** The files a project may serve, each with its content type. */
export function projectFiles(project) {
  const files = new Map();
  for (const image of project.images)
    files.set(image.file, { type: IMAGE_TYPES[extension(image.file)] });
  if (project.document)
    files.set(project.document.file, {
      type: 'application/pdf',
      attachment: true,
    });
  return files;
}

const MAGIC = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  'image/png': (b) =>
    b
      .subarray(0, 8)
      .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  'image/webp': (b) =>
    b.subarray(0, 4).toString('latin1') === 'RIFF' &&
    b.subarray(8, 12).toString('latin1') === 'WEBP',
  'application/pdf': (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
};

/** Confirms a file on disk is a regular file of the stated type within the size limit. */
export async function checkFile(path, type) {
  const info = await lstat(path);
  if (!info.isFile()) throw new Error('is not a regular file.');
  if (info.size === 0) throw new Error('is empty.');
  if (info.size > MAX_FILE_BYTES) throw new Error('is larger than 25 MB.');
  const handle = await open(path, 'r');
  try {
    const head = Buffer.alloc(12);
    await handle.read(head, 0, 12, 0);
    if (!MAGIC[type](head)) throw new Error(`is not a real ${type} file.`);
  } finally {
    await handle.close();
  }
  return info.size;
}

async function readProjectJson(folder) {
  const path = join(folder, 'project.json');
  const info = await lstat(path);
  if (!info.isFile() || info.size > MAX_PROJECT_JSON_BYTES)
    throw new Error('project.json is missing or too large.');
  return JSON.parse(await readFile(path, 'utf8'));
}

const formatDate = (date) =>
  date
    ? new Date(`${date}T12:00:00Z`).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        timeZone: 'UTC',
      })
    : '';

const STYLE = `
:root{color-scheme:light dark;--bg:#f7f9f6;--card:#ffffff;--ink:#142d24;--soft:#4c6258;--line:#d5ded8;--accent:#17513b;--on-accent:#ffffff;--note-bg:#fff6dc;--note-line:#d9a514;--note-ink:#4a3800}
@media (prefers-color-scheme:dark){:root{--bg:#0f1714;--card:#17221d;--ink:#e8f0eb;--soft:#a9bbb1;--line:#2c3b34;--accent:#8fd3ae;--on-accent:#0c2118;--note-bg:#2e2710;--note-line:#c9a227;--note-ink:#f4e6b3}}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:17px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;overflow-wrap:anywhere}
main{max-width:960px;margin:0 auto;padding:calc(20px + env(safe-area-inset-top)) calc(18px + env(safe-area-inset-right)) calc(32px + env(safe-area-inset-bottom)) calc(18px + env(safe-area-inset-left))}
h1{font-size:clamp(1.6rem,5.2vw,2.5rem);line-height:1.15;margin:0 0 6px;letter-spacing:-.01em}
h2{font-size:1.2rem;line-height:1.3;margin:36px 0 12px}
p{margin:0 0 12px}
.sub{font-size:1.1rem;color:var(--soft);margin:0 0 10px}
.meta{color:var(--soft);font-size:.95rem;margin:0 0 4px}
.summary{font-size:1.08rem;margin:20px 0 0;white-space:pre-line}
.note{background:var(--note-bg);color:var(--note-ink);border:1px solid var(--note-line);border-left-width:5px;border-radius:10px;padding:14px 16px;margin:20px 0 0;white-space:pre-line}
.note strong{display:block;font-size:.8rem;letter-spacing:.06em;text-transform:uppercase;margin-bottom:4px}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;padding:12px 22px;margin:22px 0 0;background:var(--accent);color:var(--on-accent);border-radius:10px;font-weight:650;text-decoration:none;max-width:100%}
.btn:focus-visible,a:focus-visible{outline:3px solid var(--note-line);outline-offset:3px}
figure{margin:28px 0 0}
figure a{display:block;min-height:44px;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--card)}
figure img{display:block;width:100%;height:auto}
figcaption{color:var(--soft);font-size:.95rem;margin-top:8px}
.hint{font-size:.85rem;color:var(--soft);margin-top:4px}
.stats{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:28px 0 0;padding:0;list-style:none}
@media (min-width:760px){.stats{grid-template-columns:repeat(4,minmax(0,1fr))}}
.stats li{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px}
.stats b{display:block;font-size:clamp(1.3rem,4.6vw,1.75rem);line-height:1.15}
.stats span{display:block;color:var(--soft);font-size:.9rem;margin-top:4px}
dl{margin:0}
dt{font-weight:650;margin-top:16px}
dd{margin:4px 0 0;color:var(--soft);white-space:pre-line}
.method{margin-top:32px;padding-top:18px;border-top:1px solid var(--line);color:var(--soft)}
a{color:var(--accent)}
.method a,footer a{display:inline-block;min-height:44px;padding:12px 0;font-weight:600}
.cta{margin-top:36px;padding:22px 18px;background:var(--card);border:1px solid var(--line);border-radius:14px;text-align:center}
.cta .btn{margin:0;font-size:1.05rem}
.cta .row{display:flex;flex-wrap:wrap;justify-content:center;gap:10px 14px;margin-top:14px}
.btn2{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:9px 18px;border:1.5px solid var(--accent);border-radius:10px;color:var(--accent);font-weight:600;text-decoration:none}
.a2hs{margin:16px 0 0;font-size:.9rem;color:var(--soft)}
@media (display-mode:standalone){.a2hs{display:none}}
footer{margin-top:24px;color:var(--soft);font-size:.82rem;text-align:center}
footer .sep{padding:0 4px}
`.replace(/\n/g, '');

/** The whole page as a string. Every value from project.json passes through escapeHtml. */
export function renderProjectPage(project, { pageUrl = '' } = {}) {
  const e = escapeHtml;
  const part = (condition, html) => (condition ? html : '');
  const date = formatDate(project.date);
  const m = project.mappedBy;
  // A small credit only: the name (and service, when given), linked when the project gave a link.
  const credit = m ? [m.name, m.service].filter(Boolean).join(' · ') : '';
  const footer = m
    ? [
        part(
          credit,
          m.url
            ? `<a href="${e(m.url)}" rel="noopener noreferrer">${e(credit)}</a>`
            : `<span>${e(credit)}</span>`,
        ),
        part(
          m.email,
          `<a href="mailto:${e(encodeURIComponent(m.email).replace(/%40/g, '@'))}">${e(m.email)}</a>`,
        ),
        part(
          m.url && !credit,
          `<a href="${e(m.url)}" rel="noopener noreferrer">${e(m.url)}</a>`,
        ),
      ].filter(Boolean)
    : [];
  // Sharing without a script: a mail link carrying this page's own address.
  const shareHref = pageUrl
    ? `mailto:?subject=${encodeURIComponent(project.title)}&body=${encodeURIComponent(`${project.title}\n${pageUrl}`)}`
    : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#17513b" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#0f1714" media="(prefers-color-scheme: dark)">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="${e(project.title.slice(0, 40))}">
<meta name="format-detection" content="telephone=no">
<link rel="manifest" href="${MANIFEST_NAME}">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<link rel="icon" type="image/png" sizes="32x32" href="/icons/favicon-32.png">
<title>${e(project.title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<header>
<h1>${e(project.title)}</h1>
${part(project.subtitle, `<p class="sub">${e(project.subtitle)}</p>`)}
${part(project.preparedFor, `<p class="meta">Prepared for ${e(project.preparedFor)}</p>`)}
${part(date, `<p class="meta"><time datetime="${e(project.date)}">${e(date)}</time></p>`)}
</header>
${part(project.summary, `<p class="summary">${e(project.summary)}</p>`)}
${part(project.caveat, `<aside class="note" aria-label="What this map does and does not show"><strong>Please note</strong>${e(project.caveat)}</aside>`)}
${part(project.document, `<a class="btn" href="${e(project.document?.file)}" download>${e(project.document?.label)}</a>`)}
${project.images
  .map(
    (image) =>
      `<figure><a href="${e(image.file)}" target="_blank" rel="noopener" aria-label="Open the full-size image"><img src="${e(image.file)}" alt="${e(image.alt)}" loading="lazy" decoding="async"></a>${part(image.caption, `<figcaption>${e(image.caption)}</figcaption>`)}<p class="hint">Tap the image to open it full size, then pinch to zoom.</p></figure>`,
  )
  .join('\n')}
${part(
  project.stats.length,
  `<ul class="stats" aria-label="Key figures">${project.stats
    .map((s) => `<li><b>${e(s.value)}</b><span>${e(s.label)}</span></li>`)
    .join('')}</ul>`,
)}
${part(
  project.findings.length,
  `<section aria-labelledby="findings"><h2 id="findings">Findings</h2><dl>${project.findings
    .map((f) => `<dt>${e(f.q)}</dt><dd>${e(f.a)}</dd>`)
    .join('')}</dl></section>`,
)}
${part(
  project.method,
  `<p class="method">${e(project.method?.text)}${part(project.method?.url, ` <a href="${e(project.method?.url)}" rel="noopener noreferrer">How the mapping works</a>`)}</p>`,
)}
<section class="cta" aria-label="Map your own land">
<a class="btn" href="${MAP_YOUR_OWN_PATH}">Map your own land free with VergeCommon</a>
<div class="row">
${part(shareHref, `<a class="btn2" href="${e(shareHref)}">Share this page</a>`)}
<a class="btn2" href="${SOURCE_REPOSITORY}" rel="noopener noreferrer">Open-source code</a>
</div>
<p class="a2hs">On iPhone or iPad: tap the Share button in Safari, then “Add to Home Screen” to keep this project as an app.</p>
</section>
${part(
  footer.length,
  `<footer>Mapped by ${footer.join('<span class="sep" aria-hidden="true">·</span>')}</footer>`,
)}
</main>
</body>
</html>
`;
}

export function projectManifest(token, project) {
  const path = `${SHARE_PREFIX}${token}/`;
  return {
    id: path,
    name: project.title,
    short_name: project.title.slice(0, 24),
    lang: 'en',
    start_url: path,
    scope: path,
    display: 'standalone',
    background_color: '#f7f9f6',
    theme_color: '#17513b',
    icons: [
      {
        src: '/icons/app-192.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/app-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icons/maskable-512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

/** A shared project by token, or null when it is absent, private, invalid or outside the root. */
async function loadShared(root, token) {
  if (!TOKEN_PATTERN.test(token)) return null;
  try {
    const realRoot = await realpath(root);
    const folder = await realpath(join(realRoot, token));
    if (folder !== join(realRoot, token)) return null;
    const project = validateProject(await readProjectJson(folder));
    return project.shared ? { folder, project } : null;
  } catch {
    return null;
  }
}

/**
 * The gateway's handler for every /share/ path. It always answers the request itself.
 * `root` is <VERGE_DATA_DIR>/shared-projects; when it does not exist every path is 404.
 */
export function createSharedProjects({ root, origin = '' }) {
  const notFound = (req, res) => {
    const body = 'Not found.\n';
    res.writeHead(404, {
      ...SHARE_HEADERS,
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  };
  const send = (req, res, type, body, extra = {}) => {
    const bytes = Buffer.from(body);
    res.writeHead(200, {
      ...SHARE_HEADERS,
      'Content-Type': type,
      'Content-Length': bytes.length,
      ...extra,
    });
    res.end(req.method === 'HEAD' ? undefined : bytes);
  };
  async function handle(req, res) {
    if (!['GET', 'HEAD'].includes(req.method)) return notFound(req, res);
    // Match the path exactly as sent. Anything encoded, dotted, doubled or nested fails here,
    // before the disk is touched.
    const raw = String(req.url ?? '').split(/[?#]/)[0];
    const match =
      /^\/share\/([A-Za-z0-9_-]{22,64})\/([A-Za-z0-9][A-Za-z0-9._-]{0,99})?$/.exec(
        raw,
      );
    if (!match) return notFound(req, res);
    const [, token, name] = match;
    const found = await loadShared(root, token);
    if (!found) return notFound(req, res);
    const { folder, project } = found;
    if (!name)
      return send(
        req,
        res,
        'text/html; charset=utf-8',
        renderProjectPage(project, {
          pageUrl: `${origin}${SHARE_PREFIX}${token}/`,
        }),
      );
    if (name === MANIFEST_NAME)
      return send(
        req,
        res,
        'application/manifest+json; charset=utf-8',
        JSON.stringify(projectManifest(token, project)),
      );
    const file = projectFiles(project).get(name);
    if (!file) return notFound(req, res);
    let path;
    let size;
    try {
      path = await realpath(join(folder, name));
      if (path !== join(folder, name) || !path.startsWith(folder + sep))
        return notFound(req, res);
      size = await checkFile(path, file.type);
    } catch {
      return notFound(req, res);
    }
    res.writeHead(200, {
      ...SHARE_HEADERS,
      'Content-Type': file.type,
      'Content-Length': size,
      ...(file.attachment
        ? { 'Content-Disposition': `attachment; filename="${name}"` }
        : {}),
    });
    if (req.method === 'HEAD') return res.end();
    const stream = createReadStream(path);
    stream.once('error', () => res.destroy());
    stream.pipe(res);
  }
  return {
    async handle(req, res) {
      try {
        await handle(req, res);
      } catch {
        if (res.headersSent) res.destroy();
        else notFound(req, res);
      }
    },
  };
}

// Host-side management, used by self-hosted/share-project.mjs. There is no HTTP admin route.

/** Validates a source folder and copies it into a new private (not shared) project. */
export async function addProject({ root, source }) {
  const from = await realpath(resolve(source));
  const project = validateProject(await readProjectJson(from));
  const files = projectFiles(project);
  for (const [name, file] of files) {
    try {
      const path = await realpath(join(from, name));
      if (path !== join(from, name))
        throw new Error('is not inside the folder.');
      await checkFile(path, file.type);
    } catch (error) {
      throw new Error(
        `${name} ${error.code === 'ENOENT' ? 'is named in project.json but missing.' : error.message}`,
      );
    }
  }
  await mkdir(root, { recursive: true, mode: 0o750 });
  const token = newToken();
  const staging = join(root, `.adding-${token}`);
  await mkdir(staging, { mode: 0o750 });
  try {
    for (const name of files.keys())
      await copyFile(join(from, name), join(staging, name));
    await writeFile(
      join(staging, 'project.json'),
      `${JSON.stringify({ ...project, shared: false }, null, 2)}\n`,
      { mode: 0o640 },
    );
    await rename(staging, join(root, token));
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
  return { token, project };
}

/** Turns sharing on or off for one project. Returns the stored project. */
export async function setShared({ root, token, shared }) {
  if (!TOKEN_PATTERN.test(String(token)))
    throw new Error('That is not a project token.');
  const folder = join(root, token);
  let project;
  try {
    project = validateProject(await readProjectJson(folder));
  } catch (error) {
    throw new Error(
      error.code === 'ENOENT' ? 'No project has that token.' : error.message,
    );
  }
  const next = { ...project, shared: shared === true };
  const temporary = join(folder, `.project.json.${newToken()}`);
  await writeFile(temporary, `${JSON.stringify(next, null, 2)}\n`, {
    mode: 0o640,
  });
  await rename(temporary, join(folder, 'project.json'));
  return next;
}

export async function listProjects({ root }) {
  let names;
  try {
    names = await readdir(root);
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
  const projects = [];
  for (const token of names
    .filter((name) => TOKEN_PATTERN.test(name))
    .sort((a, b) => (a < b ? -1 : 1))) {
    try {
      const project = validateProject(await readProjectJson(join(root, token)));
      projects.push({ token, shared: project.shared, title: project.title });
    } catch (error) {
      projects.push({
        token,
        shared: false,
        title: null,
        problem: error.message,
      });
    }
  }
  return projects;
}
