// Home, thanks and photos on posts (docs/SOCIAL_CORE.md).
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { applyCommand, memberView, newWorkspace, publicWorkspace } from '../lib/network.mjs';
import { feedPage, homeFeed, requireThankable, thanksFor, visiblePhoto, withThanks, FEED_KEYS, FEED_PAGE } from '../lib/social-feed.mjs';
import { cleanPhoto, isPostPhoto, photoName, PHOTO_BYTES, PHOTO_LIMIT } from '../lib/post-photo.mjs';
import { publicActivity } from '../lib/activity.mjs';
import { openDatabase, d1Adapter } from '../self-hosted/storage.mjs';
import { createAuth } from '../self-hosted/auth.mjs';
import { initializeErasure } from '../self-hosted/erasure.mjs';
import { saveUploadMetadata, WORKSPACE_FILE_LIMIT } from '../server/evidence-uploads.mjs';

const origin = 'https://vergecommon.test';
const NOW = 1_800_000_000_000, DAY = 86_400_000;
const ana = { id: 'ana' }, ben = { id: 'ben' }, cy = { id: 'cy' };
function coop(name = 'Example Woods') {
  let clock = NOW;
  const c = { s: newWorkspace({ name, region: 'A valley', summary: 'Neighbors', displayName: 'Ana' }, ana, NOW, randomUUID()) };
  c.do = (user, op, payload = {}, at = (clock += 1000)) => {
    c.s = applyCommand(c.s, user, { op, payload }, at, randomUUID());
    return c.s;
  };
  c.do(ana, 'update_coop', { name, region: 'A valley', summary: 'Neighbors', visibility: 'public' });
  c.join = (user, who) => {
    c.do(user, 'request_membership', { name: who });
    c.do(ana, 'member_status', { id: c.s.members.at(-1).id, status: 'active' });
  };
  c.post = (user, text, extra = {}, at) => c.do(user, 'post_update', { text, visibility: 'members', ...extra }, at).updates.at(-1).id;
  return c;
}
const feed = (user, coops, options = {}) => homeFeed(coops.map((c, i) => ({ state: c.s, version: i })), { userId: user.id, origin, now: NOW + DAY, ...options });
const asset = (id, uploaderId, filename = photoName('image/jpeg')) => ({ id, uploaderId, filename, contentType: 'image/jpeg' });

await test('SF1 SF2 the feed holds every co-op’s posts, newest first, and nothing hidden, blocked or foreign', () => {
  const one = coop('One'), two = coop('Two'), other = coop('Other');
  one.join(ben, 'Ben'); two.join(ben, 'Ben'); one.join(cy, 'Cy');
  one.post(ana, 'first', {}, NOW + 50_000);
  two.post(ana, 'second', {}, NOW + 60_000);
  other.post(ana, 'not for ben', {}, NOW + 70_000);
  const hidden = one.post(cy, 'hidden', {}, NOW + 80_000);
  one.do(ana, 'hide_update', { id: hidden });
  assert.deepEqual(feed(ben, [one, two, other]).items.filter((i) => i.kind === 'post').map((i) => i.text), ['second', 'first']);
  assert.ok(!JSON.stringify(feed(ben, [one, two, other])).includes('Other'));
  // a steward's Home leaves out what was hidden too
  assert.ok(!feed(ana, [one]).items.some((i) => i.text === 'hidden'));
  one.post(cy, 'from cy');
  assert.ok(feed(ben, [one]).items.some((i) => i.text === 'from cy'));
  one.do(ben, 'block_member', { id: one.s.members.find((m) => m.userId === 'cy').id });
  assert.ok(!feed(ben, [one]).items.some((i) => i.text === 'from cy' || i.author === 'Cy'));
  assert.ok(!feed(cy, [one]).items.some((i) => i.author === 'Ben'));
});

await test('SF2 a neighbor who joined after you is an item, for a month', () => {
  const c = coop(); c.join(ben, 'Ben'); c.join(cy, 'Cy');
  assert.deepEqual(feed(ben, [c]).items.filter((i) => i.kind === 'joined').map((i) => i.author), ['Cy']);
  assert.equal(feed(ben, [c], { now: NOW + 40 * DAY }).items.filter((i) => i.kind === 'joined').length, 0);
});

await test('SF3 coming events come soonest first, with your answer; ended and cancelled ones are gone', () => {
  const c = coop(); c.join(ben, 'Ben');
  c.do(ana, 'create_project', { name: 'Hedge', summary: 'A hedge', region: 'A valley', kind: 'ecohedge', visibility: 'members' });
  const projectId = c.s.projects[0].id;
  const event = (title, days) => c.do(ana, 'create_event', { projectId, title, summary: 'Walk', startsAt: NOW + days * DAY, endsAt: NOW + days * DAY + 3_600_000, timeZone: 'America/New_York', meetingDetails: 'The gate', capacity: 0, visibility: 'members' }).events.at(-1).id;
  event('later', 9); const soon = event('sooner', 3); const off = event('off', 4);
  c.do(ana, 'cancel_event', { id: off, reason: 'Snow' });
  c.do(ben, 'event_rsvp', { id: soon, response: 'going' });
  const { coming } = feed(ben, [c]);
  assert.deepEqual(coming.map((e) => [e.title, e.yourResponse, e.goingCount]), [['sooner', 'going', 1], ['later', '', 0]]);
  assert.deepEqual(feed(ben, [c], { now: NOW + 5 * DAY }).coming.map((e) => e.title), ['later']);
});

await test('SF4 the feed never reads or shows land', () => {
  const c = coop();
  c.do(ana, 'create_project', { name: 'Hedge', summary: 'A hedge', region: 'A valley', kind: 'ecohedge', visibility: 'members' });
  c.s.parcels.push({ id: randomUUID(), projectId: c.s.projects[0].id, name: 'SECRET FIELD', createdBy: 'ana', createdAt: NOW, status: 'active', boundaries: [{ id: randomUUID(), status: 'reviewed', geometry: { type: 'Polygon', coordinates: [[[-72.1234, 44.1], [-72.1, 44.1], [-72.1, 44.2], [-72.1234, 44.1]]] } }], consents: [] });
  const text = JSON.stringify(feed(ana, [c]));
  for (const word of ['SECRET', '72.12', 'coordinates', 'boundaries']) assert.ok(!text.includes(word), word);
  for (const key of ['woodlandLayers', 'planLines', 'contextParcels', 'keptGround', 'evidence', 'observations']) assert.ok(!FEED_KEYS.includes(key), key);
});

await test('SF5 someone waiting sees the name and that they are waiting, and nothing else', () => {
  const c = coop(); c.post(ana, 'members only');
  c.do(ben, 'request_membership', { name: 'Ben' });
  const f = feed(ben, [c]);
  assert.deepEqual(f.items, []); assert.deepEqual(f.coming, []); assert.equal(f.step, null);
  assert.equal(f.coops[0].status, 'pending'); assert.equal(f.coops[0].memberCount, 0);
  assert.equal(feed(ana, [c]).coops[0].waiting, 1);
  assert.equal(feed(ana, [c]).step.id, 'request');
  c.do(ana, 'member_status', { id: c.s.members.at(-1).id, status: 'rejected' });
  assert.deepEqual(feed(ben, [c]).coops, []);
});

await test('SF6 pages neither skip nor repeat, also when posts share a moment', () => {
  const c = coop();
  for (let i = 0; i < 45; i++) c.post(ana, `p${i}`, {}, NOW + 10_000 + Math.floor(i / 7));
  const seen = []; let page = { before: null, beforeId: null };
  for (let guard = 0; page && guard < 10; guard++) {
    const f = feed(ana, [c], page);
    assert.ok(f.items.length <= FEED_PAGE);
    seen.push(...f.items.map((i) => i.id)); page = f.next;
  }
  assert.equal(seen.length, 45); assert.equal(new Set(seen).size, 45);
  const read = (q) => feedPage(new URLSearchParams(q));
  assert.deepEqual(read(''), { before: null, beforeId: null });
  for (const wrong of ['before=x', 'before=-1', 'before=', 'beforeId=a', 'before=1&beforeId=zz']) assert.throws(() => read(wrong), /Invalid page/);
});

await test('the co-op card carries only the invitation words the co-op allows', () => {
  const c = coop(); c.join(ben, 'Ben');
  const invite = feed(ben, [c]).coops[0].invite;
  assert.equal(invite.invitation, false); assert.match(invite.message.text, /a steward approves each request/); assert.ok(invite.message.url.startsWith(origin));
  c.do(ana, 'update_coop', { name: 'Example Woods', region: 'A valley', summary: 'Neighbors', visibility: 'private' });
  assert.deepEqual(feed(ben, [c]).coops[0].invite, { invitation: false, publicPage: false, askSteward: true });
  assert.equal(feed(ana, [c]).coops[0].invite.invitation, true);
});

await test('TH1 thanks: not your own post, a hidden one, across a block, or from outside', () => {
  const c = coop(); c.join(ben, 'Ben'); c.join(cy, 'Cy');
  const id = c.post(ana, 'hello'), hers = c.post(cy, 'from cy');
  assert.equal(requireThankable(c.s, 'ben', id).id, id);
  assert.throws(() => requireThankable(c.s, 'ana', id), /neighbor/);
  assert.throws(() => requireThankable(c.s, 'stranger', id), /membership/);
  assert.throws(() => requireThankable(c.s, 'ben', randomUUID()), /not available/);
  c.do(ben, 'block_member', { id: c.s.members.find((m) => m.userId === 'cy').id });
  assert.throws(() => requireThankable(c.s, 'ben', hers), /not available/);
  c.do(ana, 'hide_update', { id });
  assert.throws(() => requireThankable(c.s, 'ben', id), /not available/);
});

await test('TH2 counts are of active members and name nobody', () => {
  const c = coop(); c.join(ben, 'Ben'); c.join(cy, 'Cy');
  const id = c.post(ana, 'hello');
  const rows = [{ post_id: id, user_id: 'ben' }, { post_id: id, user_id: 'cy' }, { post_id: id, user_id: 'gone' }];
  assert.deepEqual(thanksFor(c.s, 'ben', rows), { [id]: { count: 2, you: true } });
  const item = withThanks(feed(ana, [c]), [c.s], 'ana', rows).items.find((i) => i.id === id);
  assert.equal(item.thanks, 2); assert.equal(item.thanked, false); assert.ok(!JSON.stringify(item).includes('"ben"'));
});

await test('TH1 TH3 EP1 thanks live in their own table: one each, and they go with the account and the co-op', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'verge-social-'));
  const db = openDatabase(join(directory, 'v.sqlite')); createAuth(db); initializeErasure(db);
  t.after(() => { db.close(); rmSync(directory, { recursive: true, force: true }); });
  const user = randomUUID(), post = randomUUID(), space = randomUUID();
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(user, 'u', 'U', 'h', 'r', NOW);
  db.prepare('INSERT INTO workspaces VALUES (?,?,?,?,?,?,?,?,?,?)').run(space, user, 'n', 'r', 's', 'private', '{"members":[]}', 0, NOW, NOW);
  const give = (who) => db.prepare('INSERT OR IGNORE INTO post_thanks (workspace_id, post_id, user_id, created_at) VALUES (?,?,?,?)').run(space, post, who, NOW);
  const count = () => db.prepare('SELECT count(*) n FROM post_thanks').get().n;
  give(user); give(user); assert.equal(count(), 1);
  give('someone'); db.prepare('DELETE FROM users WHERE id=?').run(user); assert.equal(count(), 1);
  db.prepare('DELETE FROM workspaces WHERE id=?').run(space); assert.equal(count(), 0);
});

// Small real pictures with a place written into them.
const segment = (marker, body) => Buffer.concat([Buffer.from([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255]), body]);
const JPEG = Buffer.concat([
  Buffer.from([0xff, 0xd8]), segment(0xe0, Buffer.from('JFIF\0\x01\x01\0\0\x01\0\x01\0\0', 'latin1')),
  segment(0xe1, Buffer.from('Exif\0\0GPSLatitude 44.26')), segment(0xe1, Buffer.from('http://ns.adobe.com/xap/1.0/\0GPSLongitude')), segment(0xed, Buffer.from('Photoshop 3.0 GPS')),
  segment(0xfe, Buffer.from('comment GPS')), segment(0xc0, Buffer.from([8, 0, 4, 0, 6, 1, 1, 0x11, 0])),
  segment(0xda, Buffer.from([1, 1, 0, 0, 63, 0])), Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4]), Buffer.from([0xff, 0xd9]), Buffer.from('trailing GPS video'),
]);
const chunk = (type, body) => { const n = Buffer.alloc(4); n.writeUInt32BE(body.length); return Buffer.concat([n, Buffer.from(type), body, Buffer.alloc(4)]); };
const size = Buffer.alloc(13); size.writeUInt32BE(6, 0); size.writeUInt32BE(4, 4);
const PNG = Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', size), chunk('eXIf', Buffer.from('GPS')), chunk('tEXt', Buffer.from('GPS')), chunk('IDAT', Buffer.from([1, 2, 3])), chunk('IEND', Buffer.alloc(0)), Buffer.from('GPS after')]);
const riff = (type, body) => { const n = Buffer.alloc(4); n.writeUInt32LE(body.length); return Buffer.concat([Buffer.from(type), n, body, Buffer.alloc(body.length % 2)]); };
const x = Buffer.from([0x0c, 0, 0, 0, 5, 0, 0, 3, 0, 0]);
const webpOf = (...chunks) => { const body = Buffer.concat([Buffer.from('WEBP'), ...chunks]); const n = Buffer.alloc(4); n.writeUInt32LE(body.length); return Buffer.concat([Buffer.from('RIFF'), n, body]); };
const WEBP = webpOf(riff('VP8X', x), riff('VP8L', Buffer.from([0x2f, 5, 0xc0, 0, 0, 1])), riff('EXIF', Buffer.from('GPS')), riff('XMP ', Buffer.from('GPS ')));

await test('PH1 PH2 only the picture is kept: no place, no notes, nothing after its end', () => {
  for (const [input, type] of [[JPEG, 'image/jpeg'], [PNG, 'image/png'], [WEBP, 'image/webp']]) {
    const out = cleanPhoto(input);
    assert.equal(out.type, type); assert.deepEqual([out.width, out.height], [6, 4]);
    assert.ok(!Buffer.from(out.bytes).includes('GPS'), type); assert.ok(!Buffer.from(out.bytes).includes('Exif'), type);
    assert.deepEqual(Buffer.from(cleanPhoto(out.bytes).bytes), Buffer.from(out.bytes), 'cleaning twice changes nothing');
  }
  assert.ok(Buffer.from(cleanPhoto(JPEG).bytes).includes(Buffer.from([1, 2, 0xff, 0, 3, 0xff, 0xd0, 4])), 'the coded picture is untouched');
  assert.equal(cleanPhoto(WEBP).bytes[20] & 0x0c, 0);
  for (const wrong of [Buffer.from('hello'), Buffer.alloc(0), JPEG.subarray(0, 60), Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'), Buffer.from('GIF89a'), PNG.subarray(0, 40), webpOf(riff('ANIM', Buffer.alloc(6)))])
    assert.throws(() => cleanPhoto(wrong), /photo/i);
  assert.throws(() => cleanPhoto(Buffer.alloc(PHOTO_BYTES + 1)), /2 MB/);
});

await test('PH3 PH4 a post takes its author’s own post photo, once, and shows readers no file id', () => {
  const c = coop(); c.join(ben, 'Ben');
  const file = randomUUID();
  assert.throws(() => c.post(ben, 'x', { asset: asset(file, 'ana') }), /photo again/);
  assert.throws(() => c.post(ben, 'x', { asset: asset(file, 'ben', 'survey.jpg') }), /photo again/);
  const id = c.post(ben, 'a pool', { asset: asset(file, 'ben'), alt: ' A pool ' });
  assert.equal(c.s.updates.at(-1).photo.assetId, file);
  assert.throws(() => c.post(ben, 'again', { asset: asset(file, 'ben') }), /already/);
  assert.throws(() => c.post(ben, 'x', { asset: asset(randomUUID(), 'ben'), alt: 'a'.repeat(201) }), /200/);
  for (const seen of [memberView(c.s, 'ana').state.updates, feed(ana, [c]).items]) {
    assert.deepEqual(seen.find((u) => u.id === id).photo, { alt: 'A pool' });
    assert.ok(!JSON.stringify(seen).includes(file));
  }
  assert.ok(isPostPhoto({ filename: photoName('image/webp') })); assert.ok(!isPostPhoto({ filename: 'post_photo.jpg' }));
});

await test('PV1 GP8 a photo is seen exactly where its post is', () => {
  const c = coop(); c.join(ben, 'Ben'); c.join(cy, 'Cy');
  const publicUpdates = () => publicWorkspace(c.s).updates;
  const see = (user, id) => !!visiblePhoto(c.s, user, id, publicUpdates);
  const mine = c.post(ben, 'members', { asset: asset(randomUUID(), 'ben') });
  const open = c.post(ana, 'public', { visibility: 'public', asset: asset(randomUUID(), 'ana'), alt: 'Pool' });
  assert.deepEqual([see('ana', mine), see(null, mine), see('stranger', mine)], [true, false, false]);
  assert.deepEqual([see(null, open), see('stranger', open)], [true, true]);
  assert.deepEqual(publicUpdates()[0].photo, { alt: 'Pool' });
  c.do(cy, 'report_content', { kind: 'update', targetId: mine, reason: 'A person did not agree' });
  c.do(cy, 'block_member', { id: c.s.members.find((m) => m.userId === 'ben').id });
  assert.equal(see('cy', mine), false);
  c.do(ana, 'hide_update', { id: mine });
  assert.deepEqual([see('ana', mine), see('ben', mine)], [true, false], 'a steward can still review it');
  c.do(ana, 'update_coop', { name: 'Example Woods', region: 'A valley', summary: 'Neighbors', visibility: 'private' });
  assert.equal(see(null, open), false);
});

await test('RP1 a member takes their own post back; an open report keeps it for the stewards', () => {
  const c = coop(); c.join(ben, 'Ben');
  const id = c.post(ben, 'oops', { asset: asset(randomUUID(), 'ben') });
  assert.throws(() => c.do(ana, 'remove_own_update', { id }), /your own/);
  c.do(ben, 'remove_own_update', { id });
  assert.equal(c.s.updates.at(-1).text, ''); assert.equal(c.s.updates.at(-1).photo, undefined); assert.equal(c.s.updates.at(-1).hidden, true);
  const again = c.post(ben, 'bad', { asset: asset(randomUUID(), 'ben') });
  c.do(ana, 'report_content', { kind: 'update', targetId: again, reason: 'Review' });
  c.do(ben, 'remove_own_update', { id: again });
  assert.equal(c.s.updates.at(-1).text, 'bad'); assert.ok(c.s.updates.at(-1).photo); assert.ok(!feed(ana, [c]).items.some((i) => i.id === again));
});

await test('PH3 photos and evidence have separate limits', async (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'verge-photos-'));
  const db = openDatabase(join(directory, 'v.sqlite')); createAuth(db); initializeErasure(db);
  t.after(() => { db.close(); rmSync(directory, { recursive: true, force: true }); });
  const user = randomUUID(), space = randomUUID();
  db.prepare('INSERT INTO users VALUES (?,?,?,?,?,?)').run(user, 'u', 'U', 'h', 'r', NOW);
  db.prepare('INSERT INTO workspaces VALUES (?,?,?,?,?,?,?,?,?,?)').run(space, user, 'n', 'r', 's', 'private', JSON.stringify({ members: [{ userId: user, status: 'active' }] }), 0, NOW, NOW);
  const save = (filename) => { const id = randomUUID(); return saveUploadMetadata(d1Adapter(db), { id, workspaceId: space, uploaderId: user, objectKey: `private/${space}/${id}`, filename, contentType: 'image/jpeg', sha256: 'x', size: 1, createdAt: NOW }); };
  for (let i = 0; i < WORKSPACE_FILE_LIMIT; i++) await save('evidence.jpg');
  await assert.rejects(save('evidence.jpg'), /200-file/);
  for (let i = 0; i < PHOTO_LIMIT; i++) await save(photoName('image/jpeg'));
  await assert.rejects(save(photoName('image/jpeg')), /photo/);
});

await test('a public post for the whole co-op has a page of its own to share', () => {
  const c = coop();
  const id = c.post(ana, 'We begin', { visibility: 'public', asset: asset(randomUUID(), 'ana') });
  const page = publicActivity(c.s, 'update', id);
  assert.equal(page.title, 'Example Woods · Progress'); assert.deepEqual(page.record.photo, { alt: '' });
});

// Both phone apps read this same page in their own tests (ios/CoreTests, android/app/src/test).
// VERGE_WRITE_FIXTURE=1 writes it again after a deliberate change.
await test('the page the phone apps are tested on has the shape Home answers today', () => {
  const c = coop(); c.join(ben, 'Ben');
  c.do(ana, 'create_project', { name: 'Hedge', summary: 'A hedge', region: 'A valley', kind: 'ecohedge', visibility: 'members' });
  c.do(ana, 'create_event', { projectId: c.s.projects[0].id, title: 'Woods walk', summary: 'An easy hour', startsAt: NOW + 3 * DAY, endsAt: NOW + 3 * DAY + 3_600_000, timeZone: 'America/New_York', meetingDetails: 'The red gate', capacity: 0, visibility: 'members' });
  const id = c.post(ana, 'A vernal pool', { visibility: 'public', asset: asset(randomUUID(), 'ana'), alt: 'A small pool' });
  c.do(ben, 'post_comment', { updateId: id, text: 'We have one too' });
  c.join(cy, 'Cy');
  const other = coop('Waiting Woods'); other.do(ben, 'request_membership', { name: 'Ben' });
  for (let i = 0; i < FEED_PAGE; i++) c.post(ana, `Older ${i}`, {}, NOW + 1000 + i);
  const page = withThanks(feed(ben, [c, other]), [c.s, other.s], 'ben', [{ post_id: id, user_id: 'ben' }]);
  const shape = (value) => (Array.isArray(value) ? [...new Set(value.map((v) => JSON.stringify(shape(v))))].sort((a, b) => (a < b ? -1 : 1)) : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort((a, b) => (a < b ? -1 : 1)).map((k) => [k, shape(value[k])])) : value === null ? 'null' : typeof value);
  const file = new URL('../ios/CoreTests/Fixtures/home-feed.json', import.meta.url);
  if (process.env.VERGE_WRITE_FIXTURE) writeFileSync(file, `${JSON.stringify(page, null, 1)}\n`);
  assert.deepEqual(shape(JSON.parse(readFileSync(file, 'utf8'))), shape(page));
});
