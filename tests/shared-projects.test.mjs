// Shared projects: read-only project pages by private link.
// Every file here is synthetic. No real project is ever committed.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { deflateSync, crc32 } from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import {
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAuth } from '../self-hosted/auth.mjs';
import { createGateway } from '../self-hosted/server.mjs';
import {
  SHARE_HEADERS,
  TOKEN_PATTERN,
  newToken,
  validateProject,
} from '../self-hosted/shared-projects.mjs';
import { run as cli } from '../self-hosted/share-project.mjs';

const origin = 'https://vergecommon.test';
// Built from two halves so that this file never holds the word it checks for (I7).
const BANNED = new RegExp(['certi', 'fied'].join(''), 'i');

/** A small real PNG: a pale field with a darker branching line, so screenshots show a map. */
export function syntheticPng(width = 640, height = 400) {
  const row = width * 3 + 1;
  const raw = Buffer.alloc(row * height);
  for (let y = 0; y < height; y++) {
    raw[y * row] = 0;
    for (let x = 0; x < width; x++) {
      const spine = Math.abs(y - (height / 2 + 60 * Math.sin(x / 70))) < 7;
      const branch = x % 160 > 150 && y > height / 4 && y < (3 * height) / 4;
      const [r, g, b] =
        spine || branch ? [23, 81, 59] : [214 + ((x + y) % 9), 228, 205];
      raw.set([r, g, b], y * row + 1 + x * 3);
    }
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(crc32(body) >>> 0, body.length + 4);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}
const syntheticPdf = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Count 0/Kids[]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
  'latin1',
);

export const fixtureProject = {
  schema: 1,
  shared: true,
  title: 'Sample Hollow corridor <script>alert(1)</script>',
  subtitle: 'A synthetic example & nothing more',
  preparedFor: 'Example Town Conservation "Commission"',
  date: '2026-12-01',
  summary:
    'This synthetic page shows how a shared project reads on a phone.\nIt describes no real place.',
  caveat:
    'Structural connectivity only. Not a claim about species movement, genetics, regulatory compliance or old-growth condition. <img src=x onerror=alert(1)>',
  stats: [
    { value: '12.4 km', label: 'Corridor length' },
    { value: '31', label: 'Parcels touched' },
    { value: '86%', label: 'Already forested' },
    { value: '4', label: 'Gaps to close' },
  ],
  findings: [
    {
      q: 'Where does the corridor run?',
      a: 'Along the synthetic ridge <b>bold</b>.',
    },
    { q: 'What is the biggest gap?', a: 'A 140 m field crossing.' },
  ],
  images: [
    {
      file: 'map.png',
      alt: 'Synthetic corridor map',
      caption: 'Synthetic map — not a real place.',
    },
    { file: 'detail.png', alt: 'Synthetic detail', caption: '' },
  ],
  document: { file: 'sample-corridor.pdf', label: 'Download the PDF' },
  mappedBy: {
    name: 'Example Mapper',
    service: 'Example Mapping Service',
    email: 'mapper@example.org',
    url: 'https://example.org/',
  },
  method: {
    text: 'Mapped with the open VergeCommon woodland method.',
    url: 'https://vergecommon.com/woodland/',
  },
};

/** Writes the synthetic fixture into `folder` as a source folder for the CLI. */
export async function writeFixture(folder, project = fixtureProject) {
  await mkdir(folder, { recursive: true });
  await writeFile(join(folder, 'project.json'), JSON.stringify(project));
  await writeFile(join(folder, 'map.png'), syntheticPng());
  await writeFile(join(folder, 'detail.png'), syntheticPng(480, 320));
  await writeFile(join(folder, 'sample-corridor.pdf'), syntheticPdf);
  await writeFile(join(folder, 'unlisted.png'), syntheticPng(8, 8));
  await writeFile(join(folder, 'notes.txt'), 'never served');
}

const listen = async (server) => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return server.address().port;
};
const close = (server) =>
  new Promise((resolve) => {
    server.closeAllConnections();
    server.close(resolve);
  });

// The raw client keeps the Host header and sends the path exactly as written (no
// dot-segment or percent normalisation), which the traversal checks need.
const rawRequest = (port, path, { method = 'GET', headers = {} } = {}) =>
  new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method,
        headers: { host: new URL(origin).host, ...headers },
      },
      (res) => {
        const chunks = [];
        res.on('data', (c) => chunks.push(c));
        res.once('error', reject);
        res.once('end', () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks),
          }),
        );
      },
    );
    req.once('error', reject);
    req.end();
  });

async function gateway(t, { withFolder = true } = {}) {
  const work = await mkdtemp(join(tmpdir(), 'vc-share-'));
  const root = join(work, 'data', 'shared-projects');
  if (withFolder) await mkdir(root, { recursive: true });
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  const auth = createAuth(db, Date.now, {});
  const seen = [];
  const upstream = http.createServer((req, res) => {
    seen.push(req.url);
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`app:${req.url}`);
  });
  const upstreamPort = await listen(upstream);
  const { server } = createGateway({
    origin,
    upstreamPort,
    auth,
    sharedProjectsDir: root,
    updatesEnv: {},
    buildCommit: 'test',
  });
  const port = await listen(server);
  t.after(async () => {
    await close(server);
    await close(upstream);
    db.close();
    await rm(work, { recursive: true, force: true });
  });
  const lines = [];
  return {
    work,
    root,
    seen,
    lines,
    get: (path, options) => rawRequest(port, path, options),
    cli: (...argv) =>
      cli(argv, { root, origin, out: (line) => lines.push(line) }),
  };
}

async function sharedFixture(t) {
  const g = await gateway(t);
  const source = join(g.work, 'source');
  await writeFixture(source);
  const token = await g.cli('add', source);
  await g.cli('share', token);
  return { ...g, token, base: `/share/${token}/` };
}

const assertShareHeaders = (response, label) => {
  for (const [name, value] of Object.entries(SHARE_HEADERS))
    assert.equal(
      response.headers[name.toLowerCase()],
      value,
      `${label}: ${name}`,
    );
  assert.equal(
    response.headers['set-cookie'],
    undefined,
    `${label}: sets no cookie`,
  );
};
const assertPlain404 = (response, label) => {
  assert.equal(response.status, 404, `${label}: status`);
  assert.equal(response.body.toString(), 'Not found.\n', `${label}: body`);
  assert.equal(
    response.headers['content-type'],
    'text/plain; charset=utf-8',
    label,
  );
  assertShareHeaders(response, label);
};

await test('I1: the page, an image, the PDF and the manifest need no account', async (t) => {
  const g = await sharedFixture(t);
  for (const [path, type] of [
    ['', 'text/html; charset=utf-8'],
    ['map.png', 'image/png'],
    ['detail.png', 'image/png'],
    ['sample-corridor.pdf', 'application/pdf'],
    ['manifest.webmanifest', 'application/manifest+json; charset=utf-8'],
  ]) {
    const r = await g.get(g.base + path);
    assert.equal(r.status, 200, path);
    assert.equal(r.headers['content-type'], type, path);
    assert.equal(Number(r.headers['content-length']), r.body.length, path);
    const head = await g.get(g.base + path, { method: 'HEAD' });
    assert.equal(head.status, 200, `HEAD ${path}`);
    assert.equal(head.body.length, 0, `HEAD ${path}`);
    assert.equal(head.headers['content-length'], r.headers['content-length']);
  }
  assert.deepEqual((await g.get(g.base + 'map.png')).body, syntheticPng());
  // A stale or hostile cookie or token changes nothing and is never checked.
  const withJunk = await g.get(g.base, {
    headers: {
      cookie: 'vc_session=not-a-session',
      authorization: 'Bearer nope',
    },
  });
  assert.equal(withJunk.status, 200);
  assert.deepEqual(g.seen, [], 'nothing under /share/ reaches the app');
});

await test('I2: with no data folder /share/ is 404 and the rest of the gateway is unchanged', async (t) => {
  const dormant = await gateway(t, { withFolder: false });
  const active = await sharedFixture(t);
  for (const path of [
    '/share/',
    `/share/${newToken()}/`,
    active.base,
    '/share',
  ])
    assertPlain404(await dormant.get(path), `dormant ${path}`);
  assert.deepEqual(dormant.seen, []);
  for (const path of [
    '/healthz',
    '/',
    '/woodland/',
    '/mcp',
    '/.well-known/mcp.json',
  ]) {
    const [a, b] = [await dormant.get(path), await active.get(path)];
    assert.equal(a.status, b.status, path);
    assert.deepEqual(a.body, b.body, path);
    assert.equal(a.headers['cache-control'], b.headers['cache-control'], path);
    assert.equal(a.headers['x-robots-tag'], undefined, path);
    assert.equal(a.headers['referrer-policy'], 'same-origin', path);
  }
  assert.equal((await dormant.get('/healthz')).status, 200);
  assert.deepEqual(dormant.seen, ['/', '/woodland/']);
  assert.equal((await dormant.get('/')).body.toString(), 'app:/');
});

await test('I3: a project is private until shared, and revoking closes the link', async (t) => {
  const g = await gateway(t);
  const source = join(g.work, 'source');
  await writeFixture(source);
  const token = await g.cli('add', source);
  assert.match(token, TOKEN_PATTERN);
  assert.equal(g.lines.at(-1), `${origin}/share/${token}/`);
  const base = `/share/${token}/`;
  const stored = JSON.parse(
    await readFile(join(g.root, token, 'project.json'), 'utf8'),
  );
  assert.equal(
    stored.shared,
    false,
    'add stores the project private even if the source said shared',
  );
  assert.deepEqual(
    (await readdir(join(g.root, token))).sort((a, b) => a.localeCompare(b)),
    ['detail.png', 'map.png', 'project.json', 'sample-corridor.pdf'],
    'only project.json and the files it names are copied',
  );
  for (const path of [
    '',
    'map.png',
    'sample-corridor.pdf',
    'manifest.webmanifest',
  ])
    assertPlain404(await g.get(base + path), `private ${path}`);

  await g.cli('share', token);
  assert.equal((await g.get(base)).status, 200);
  assert.deepEqual(
    (await g.cli('list')).map((p) => [p.token, p.shared]),
    [[token, true]],
  );

  await g.cli('revoke', token);
  for (const path of [
    '',
    'map.png',
    'sample-corridor.pdf',
    'manifest.webmanifest',
  ])
    assertPlain404(await g.get(base + path), `revoked ${path}`);

  // "shared" missing counts as private.
  const { shared: _dropped, ...withoutFlag } = stored;
  await writeFile(
    join(g.root, token, 'project.json'),
    JSON.stringify(withoutFlag),
  );
  assertPlain404(await g.get(base), 'no shared flag');

  await assert.rejects(g.cli('share', 'short'), /not a project token/);
  await assert.rejects(g.cli('share', newToken()), /No project has that token/);
  await assert.rejects(
    g.cli('share', '../../etc/passwd-padding-xx'),
    /not a project token/,
  );
});

await test('I3: the CLI refuses a folder it cannot serve safely', async (t) => {
  const g = await gateway(t);
  const bad = async (name, change, pattern) => {
    const folder = join(g.work, name);
    await writeFixture(folder);
    await change(folder);
    await assert.rejects(g.cli('add', folder), pattern, name);
  };
  await bad(
    'missing',
    (f) => rm(join(f, 'map.png')),
    /map\.png is named in project\.json but missing/,
  );
  await bad(
    'fake',
    (f) => writeFile(join(f, 'map.png'), '<svg onload=alert(1)>'),
    /not a real image\/png/,
  );
  await bad(
    'fakepdf',
    (f) => writeFile(join(f, 'sample-corridor.pdf'), '<html>'),
    /not a real application\/pdf/,
  );
  await bad(
    'big',
    (f) =>
      writeFile(
        join(f, 'sample-corridor.pdf'),
        Buffer.concat([syntheticPdf, Buffer.alloc(25 * 1024 * 1024)]),
      ),
    /larger than 25 MB/,
  );
  await bad(
    'link',
    async (f) => {
      await rm(join(f, 'map.png'));
      await symlink(join(f, 'unlisted.png'), join(f, 'map.png'));
    },
    /map\.png/,
  );
  const invalid = (change, pattern) =>
    assert.throws(
      () => validateProject({ ...fixtureProject, ...change }),
      pattern,
    );
  invalid({ schema: 2 }, /"schema" must be 1/);
  invalid({ title: '' }, /"title" is required/);
  invalid({ date: '12/01/2026' }, /YYYY-MM-DD/);
  invalid({ images: [{ file: '../map.png' }] }, /plain jpg, png or webp/);
  invalid({ images: [{ file: 'map.svg' }] }, /plain jpg, png or webp/);
  invalid({ images: [{ file: 'project.json' }] }, /plain jpg, png or webp/);
  invalid({ document: { file: 'x.html' } }, /plain pdf/);
  invalid(
    { method: { text: 'x', url: 'javascript:alert(1)' } },
    /https:\/\/ link/,
  );
  invalid({ mappedBy: { url: 'http://example.org/' } }, /https:\/\/ link/);
  invalid({ mappedBy: { email: 'a@b.c"><script>' } }, /email address/);
  invalid(
    { summary: ['Certi', 'fied old growth'].join('') },
    /never applies to mapping/,
  );
  // mappedBy is optional, so anyone can share a project without branding.
  const plain = validateProject({ schema: 1, title: 'Bare project' });
  assert.equal(plain.mappedBy, null);
  assert.equal(plain.shared, false);
  assert.deepEqual(await g.cli('list'), []);
});

await test('I4: bad tokens, bare /share/, traversal and unlisted files all get the same 404', async (t) => {
  const g = await sharedFixture(t);
  await writeFile(join(g.root, g.token, 'unlisted.png'), syntheticPng(8, 8));
  await writeFile(join(g.root, 'outside.png'), syntheticPng(8, 8));
  await symlink(
    join(g.root, 'outside.png'),
    join(g.root, g.token, 'detail.png.lnk'),
  );
  const other = newToken();
  const paths = [
    '/share',
    '/share/',
    '/share/?list=1',
    `/share/${g.token}`, // no trailing slash
    '/share/AAAAAAAAAAAAAAAAAAAAAA/', // well-formed, unknown
    `/share/${other}/map.png`,
    '/share/short/',
    `/share/${'A'.repeat(21)}/`,
    `/share/${'A'.repeat(65)}/`,
    `/share/${g.token.slice(0, -1)}!/`,
    `/share/${g.token}/unlisted.png`,
    `/share/${g.token}/notes.txt`,
    `/share/${g.token}/project.json`,
    `/share/${g.token}/detail.png.lnk`,
    `/share/${g.token}/.`,
    `/share/${g.token}/..`,
    `/share/${g.token}/../${g.token}/`,
    `/share/${g.token}/../outside.png`,
    `/share/${g.token}/%2e%2e/outside.png`,
    `/share/${g.token}/..%2foutside.png`,
    `/share/${g.token}/%2e%2e%2f%2e%2e%2fvergecommon.sqlite`,
    `/share/${g.token}/map.png/`,
    `/share/${g.token}//map.png`,
    `/share/${g.token}/sub/map.png`,
    `/share/${g.token}/map.png%00.txt`,
    `/share/${g.token}/MAP.PNG`,
    `/share/%2e%2e/healthz`,
    `/share/../healthz`,
    `/share/..%2f..%2fetc%2fpasswd`,
    `/share/${g.token}\\map.png`,
    `/x/../share/${g.token}/`,
  ];
  for (const path of paths) assertPlain404(await g.get(path), path);
  for (const method of ['POST', 'PUT', 'DELETE', 'OPTIONS'])
    assert.equal((await g.get(g.base, { method })).status, 404, method);
  // A listed name whose file is a symlink out of the project is refused too.
  await rm(join(g.root, g.token, 'detail.png'));
  await symlink(
    join(g.root, 'outside.png'),
    join(g.root, g.token, 'detail.png'),
  );
  assertPlain404(await g.get(g.base + 'detail.png'), 'symlinked listed file');
  // A project folder that is itself a symlink is refused.
  const linked = newToken();
  await symlink(join(g.root, g.token), join(g.root, linked));
  assertPlain404(await g.get(`/share/${linked}/`), 'symlinked project folder');
  assert.deepEqual(g.seen, [], 'none of these reach the app');
});

await test('I5: the privacy and security headers are on every 200 and 404', async (t) => {
  const g = await sharedFixture(t);
  for (const path of [
    '',
    'map.png',
    'sample-corridor.pdf',
    'manifest.webmanifest',
  ])
    for (const method of ['GET', 'HEAD']) {
      const r = await g.get(g.base + path, { method });
      assert.equal(r.status, 200);
      assertShareHeaders(r, `${method} ${path}`);
    }
  assertPlain404(await g.get('/share/'), '/share/');
  assertPlain404(await g.get(g.base + 'nope.png'), 'unlisted');
  assert.equal(
    SHARE_HEADERS['Content-Security-Policy'],
    "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; manifest-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  );
  assert.equal(SHARE_HEADERS['X-Robots-Tag'], 'noindex, nofollow, noarchive');
  assert.equal(SHARE_HEADERS['Cache-Control'], 'private, max-age=300');
});

await test('I6: project text is escaped, with no scripts and no outside sources', async (t) => {
  const g = await sharedFixture(t);
  const html = (await g.get(g.base)).body.toString();
  assert.ok(!/<script/i.test(html), 'no script element');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(html.includes('&lt;b&gt;bold&lt;/b&gt;'));
  assert.ok(html.includes('Conservation &quot;Commission&quot;'));
  assert.ok(html.includes('A synthetic example &amp; nothing more'));
  // Every element in the page is one the template wrote.
  const tags = new Set(
    [...html.matchAll(/<([a-z][a-z0-9]*)/gi)].map((m) => m[1].toLowerCase()),
  );
  const allowed =
    'html head meta link title style body main header h1 h2 p time aside strong a figure img figcaption ul li b span section div dl dt dd footer';
  for (const tag of tags)
    assert.ok(allowed.split(' ').includes(tag), `unexpected <${tag}>`);
  // Sources are same-folder files or the site's own /icons/; nothing loads from another host.
  for (const [, value] of html.matchAll(/\ssrc="([^"]*)"/g))
    assert.match(value, /^[A-Za-z0-9][A-Za-z0-9._-]*$/, `src ${value}`);
  for (const [, rel, value] of html.matchAll(
    /<link rel="([^"]*)"[^>]*href="([^"]*)"/g,
  ))
    assert.match(
      value,
      /^(manifest\.webmanifest|\/icons\/[a-z0-9.-]+)$/,
      `${rel} ${value}`,
    );
  assert.ok(!/url\(/i.test(html), 'no CSS url()');
  assert.ok(!/@import/i.test(html));
  // Outbound links are only the ones the project named.
  const links = [...html.matchAll(/<a [^>]*href="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(
    links.filter((l) => /^[a-z]+:/i.test(l)).sort((a, b) => (a < b ? -1 : 1)),
    [
      'https://example.org/',
      'https://github.com/jdhart81/verge-common',
      'https://vergecommon.com/woodland/',
      `mailto:?subject=${encodeURIComponent(fixtureProject.title)}&amp;body=${encodeURIComponent(`${fixtureProject.title}\n${origin}${g.base}`)}`,
      'mailto:mapper@example.org',
    ],
  );
  // The call to action, the share link, the repository link and the home-screen hint.
  assert.ok(
    html.includes(
      '<a class="btn" href="/woodland/">Map your own land free with VergeCommon</a>',
    ),
  );
  assert.ok(html.includes('>Share this page</a>'));
  assert.ok(
    html.includes(
      '<a class="btn2" href="https://github.com/jdhart81/verge-common" rel="noopener noreferrer">Open-source code</a>',
    ),
  );
  assert.ok(html.includes('Add to Home Screen'));
  assert.match(
    html,
    /@media \(display-mode:standalone\)\{\.a2hs\{display:none\}\}/,
  );
  // The page itself never shows a price.
  assert.ok(
    !/[$€£]\s?\d|\bUSD\b|\bprice|\bpricing|\bquote\b/i.test(html),
    'no prices',
  );
  // A small footer credit, linked to the address the project gave.
  assert.ok(
    html.includes(
      '<footer>Mapped by <a href="https://example.org/" rel="noopener noreferrer">Example Mapper · Example Mapping Service</a>',
    ),
  );
  assert.ok(html.includes('Prepared for Example Town'));
  assert.ok(html.includes('December 1, 2026'));
  // No mappedBy: no footer, no branding from the code.
  const bare = join(g.work, 'bare');
  await writeFixture(bare, {
    schema: 1,
    title: 'Bare project',
    images: [{ file: 'map.png' }],
  });
  const token = await g.cli('add', bare);
  await g.cli('share', token);
  const barePage = (await g.get(`/share/${token}/`)).body.toString();
  assert.ok(!barePage.includes('Mapped by'));
  assert.ok(!/viridis/i.test(barePage), 'no Viridis branding in code');
});

await test('I7: the banned word is in neither the page nor the new code', async (t) => {
  const g = await sharedFixture(t);
  assert.ok(!BANNED.test((await g.get(g.base)).body.toString()));
  assert.ok(
    !BANNED.test(
      (await g.get(g.base + 'manifest.webmanifest')).body.toString(),
    ),
  );
  for (const file of [
    '../self-hosted/shared-projects.mjs',
    '../self-hosted/share-project.mjs',
    '../docs/SHARED_PROJECTS.md',
    './shared-projects.test.mjs',
  ]) {
    const source = await readFile(new URL(file, import.meta.url), 'utf8');
    assert.ok(!BANNED.test(source), file);
    if (file.startsWith('../self-hosted/'))
      assert.ok(
        !/viridis/i.test(source),
        `${file}: branding lives in data, not code`,
      );
  }
});

await test('I8: zoom is allowed, the PDF downloads, and the manifest is scoped to the project', async (t) => {
  const g = await sharedFixture(t);
  const html = (await g.get(g.base)).body.toString();
  const viewport = /<meta name="viewport" content="([^"]*)"/.exec(html)[1];
  assert.match(viewport, /width=device-width/);
  assert.ok(
    !/user-scalable|maximum-scale|minimum-scale/i.test(viewport),
    viewport,
  );
  assert.ok(!/touch-action/i.test(html));
  assert.ok(html.includes('<link rel="manifest" href="manifest.webmanifest">'));
  assert.ok(
    html.includes(
      '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
    ),
  );
  assert.ok(
    html.includes('<meta name="apple-mobile-web-app-capable" content="yes">'),
  );
  assert.match(
    html,
    /<meta name="apple-mobile-web-app-title" content="Sample Hollow corridor &lt;script&gt;[^"]*">/,
  );
  assert.match(html, /<meta name="theme-color" content="#[0-9a-f]{6}"/);
  // Each image is full width and opens the full-size file.
  assert.ok(html.includes('<a href="map.png" target="_blank" rel="noopener"'));
  assert.ok(html.includes('<img src="map.png" alt="Synthetic corridor map"'));
  assert.match(html, /figure img\{display:block;width:100%/);
  assert.match(html, /\.btn\{[^}]*min-height:48px/);
  assert.match(html, /\.stats\{display:grid;grid-template-columns:repeat\(2,/);
  assert.match(
    html,
    /@media \(min-width:760px\)\{\.stats\{grid-template-columns:repeat\(4,/,
  );
  assert.match(html, /prefers-color-scheme:dark/);

  const pdf = await g.get(g.base + 'sample-corridor.pdf');
  assert.equal(pdf.headers['content-type'], 'application/pdf');
  assert.equal(
    pdf.headers['content-disposition'],
    'attachment; filename="sample-corridor.pdf"',
  );
  assert.deepEqual(pdf.body, syntheticPdf);
  assert.equal(
    (await g.get(g.base + 'map.png')).headers['content-disposition'],
    undefined,
  );

  const manifest = JSON.parse(
    (await g.get(g.base + 'manifest.webmanifest')).body.toString(),
  );
  assert.equal(manifest.id, g.base);
  assert.equal(manifest.start_url, g.base);
  assert.equal(manifest.scope, g.base);
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.name, fixtureProject.title);
  assert.deepEqual(
    manifest.icons.map((icon) => icon.src),
    ['/icons/app-192.png', '/icons/app-512.png', '/icons/maskable-512.png'],
  );
});

await test('shared projects are never advertised by the site', async () => {
  const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');
  for (const file of [
    '../public/robots.txt',
    '../public/sitemap.xml',
    '../public/llms.txt',
  ]) {
    const text = await read(file).catch(() => '');
    assert.ok(!text.includes('/share/'), `${file} must not mention /share/`);
  }
  // sw.js is unchanged and only ever answers its four app pages.
  const worker = await read('../public/sw.js');
  assert.ok(worker.includes("['/', '/network', '/workspace', '/app']"));
  assert.ok(!worker.includes('/share'));
});
