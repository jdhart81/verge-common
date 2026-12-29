import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const project = await readFile(new URL('../ios/VergeCommon.xcodeproj/project.pbxproj', import.meta.url), 'utf8');
const app = project.split('\n').filter((l) => l.includes('XCBuildConfiguration') && l.includes('PRODUCT_BUNDLE_IDENTIFIER = org.vergecommon.app;'));

await test('the iPhone app looks for its libraries in its own Frameworks folder, or no real phone can open it', () => {
  assert.equal(app.length, 2, 'Debug and Release');
  for (const line of app) assert.match(line, /LD_RUNPATH_SEARCH_PATHS = "\$\(inherited\) @executable_path\/Frameworks";/);
});
await test('a store package is refused when a library cannot be found', async () => {
  const script = await readFile(new URL('../ios/archive.sh', import.meta.url), 'utf8');
  assert.ok(script.indexOf('REFUSED') > script.indexOf('-exportArchive') && script.indexOf('REFUSED') < script.indexOf('shasum'));
});
