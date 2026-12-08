
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const sitemap = readFileSync(
  new URL('../public/sitemap.xml', import.meta.url),
  'utf8',
);

const robots = readFileSync(
  new URL('../public/robots.txt', import.meta.url),
  'utf8',
);

const publicPaths = new Set([
  '/',
  '/network/',
  '/demo/',
  '/try/',
  '/woodland/',
  '/privacy/',
  '/terms/',
  '/llms.txt',
]);

const disallowedPaths = [
  '/api/',
  '/workspace',
  '/join',
];

await test('sitemap contains only approved public pages', () => {
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)]
    .map((match) => new URL(match[1]));

  assert.equal(urls.length, publicPaths.size);

  for (const url of urls) {
    assert.equal(url.origin, 'https://vergecommon.com');
    assert.ok(
      publicPaths.has(url.pathname),
      `Unexpected sitemap path: ${url.pathname}`,
    );

    for (const path of disallowedPaths) {
      assert.ok(
        !url.pathname.startsWith(path),
        `Private path found in sitemap: ${url.pathname}`,
      );
    }
  }

  assert.deepEqual(
    new Set(urls.map((url) => url.pathname)),
    publicPaths,
    'Sitemap must contain every approved public page',
  );
});

await test('robots.txt blocks private paths and points to the sitemap', () => {
  // The co-op directory at /network/ is a public page: it shows only what public co-ops chose
  // to share. Search engines may index it (owner decision, 6 December 2026).
  assert.ok(!/Disallow: \/network/.test(robots), 'the public co-op directory is not blocked');
  for (const path of disallowedPaths) {
    assert.ok(
      robots.includes(`Disallow: ${path}`),
      `Missing robots.txt rule for ${path}`,
    );
  }

  assert.ok(
    robots.includes('Sitemap: https://vergecommon.com/sitemap.xml'),
  );
});
