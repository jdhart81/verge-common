import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { STORES } from '../lib/app-stores.mjs';

void test('AS1 the store links name this app, with nothing that follows a person', async () => {
  const [apple, google] = STORES.map((s) => new URL(s.url));
  assert.equal(apple.host, 'apps.apple.com');
  assert.match(apple.pathname, /\/id6852456807$/);
  assert.equal(apple.search, '');
  assert.equal(google.host, 'play.google.com');
  assert.deepEqual([...google.searchParams.keys()], ['id']);
  const gradle = await readFile(new URL('../android/app/build.gradle.kts', import.meta.url), 'utf8');
  assert.ok(gradle.includes(`applicationId = "${google.searchParams.get('id')}"`));
});
void test('AS2 the app page shows both stores and still offers the browser', async () => {
  const page = await readFile(new URL('../app/app/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /STORES\.map/);
  assert.match(page, /\/landscape\//);
  assert.match(page, /home screen/);
});
