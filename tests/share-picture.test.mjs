// "Share the picture" (lib/share-picture.mjs):
//  SP1 the software posts nothing; SP2 made only from the records-based scene;
//  SP3 nothing identifies land or people, and the co-op's name appears only when it is public;
//  SP4 no claim about wildlife, carbon, money, genetics or old-growth condition; the caption is carried;
//  SP5 the link is the public page or the front page, never an invitation; archived shares nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PICTURE_CAPTION, PICTURE_SIZE, pictureSvg, shareWords } from '../lib/share-picture.mjs';
import { landScene } from '../lib/living-land.mjs';

const view = (extra = {}) => ({
  name: 'PRIVATE NAME Co-op', region: 'PRIVATE VALLEY', summary: 'PRIVATE SUMMARY', visibility: 'private',
  members: [{ id: 'a', status: 'active', displayName: 'PRIVATE PERSON' }, { id: 'b', status: 'active' }, { id: 'c', status: 'left' }],
  parcels: [{ id: 'p', name: 'PRIVATE FIELD', mine: true }],
  corridorProgress: { w1: { woodlots: 3, joined: 2 } },
  fieldDesigns: [{ id: 'd', shared: true, label: 'PRIVATE LABEL', links: [{ type: 'hedgerow' }], mode: 'perimeter_hedge' }],
  invitations: [{ id: 'i', label: 'PRIVATE REMINDER' }],
  ...extra,
});
const at = { coopId: 'coop-1', origin: 'https://vergecommon.com' };

await test('SP2 the words are the living picture\'s own totals', () => {
  const words = shareWords(view(), at), scene = landScene(view());
  assert.deepEqual(words.facts, ['2 neighbors', '2 of 3 woodlots joined', '1 hedge planned']);
  assert.equal(scene.totals.members, 2);
  assert.equal(words.headline, 'Our land is growing back together');
  const bare = shareWords({ visibility: 'private', members: [{ status: 'active' }] }, at);
  assert.equal(bare.headline, 'We are starting a conservation co-op');
  assert.deepEqual(bare.facts, ['1 neighbor']);
  assert.doesNotMatch(JSON.stringify(words) + JSON.stringify(bare), /point|badge|level|streak|rank/i);
});

await test('SP3 a private co-op shares no name, place or person; a public one shares only its name', () => {
  const hidden = shareWords(view(), at);
  assert.doesNotMatch(JSON.stringify(hidden), /PRIVATE/);
  assert.equal(hidden.title, 'Our conservation co-op');
  const open = shareWords(view({ visibility: 'public' }), at);
  assert.equal(open.name, 'PRIVATE NAME Co-op');
  assert.doesNotMatch(JSON.stringify(open).replaceAll('PRIVATE NAME Co-op', ''), /PRIVATE/);
  const svg = pictureSvg('<svg viewBox="0 0 720 260"><path d="M0 0h10"/></svg>', hidden);
  assert.doesNotMatch(svg, /PRIVATE/);
});

await test('SP4 the words claim nothing, and the picture carries its caption', () => {
  for (const v of [view(), view({ visibility: 'public' }), { visibility: 'private', members: [] }]) {
    const words = shareWords(v, at);
    assert.doesNotMatch(`${words.text} ${words.headline}`, /wildlife|species|carbon|credit|earn|income|pay|genetic|old.growth|certif|guarantee|proven/i);
    assert.equal(words.caption, PICTURE_CAPTION);
  }
  assert.match(PICTURE_CAPTION, /Not a count or sighting of wildlife/);
  const svg = pictureSvg('<path d="M0 0"/>', shareWords(view(), at));
  assert.ok(svg.includes('Not a count or sighting of wildlife'));
  assert.ok(svg.startsWith(`<svg xmlns="http://www.w3.org/2000/svg" width="${PICTURE_SIZE.width}" height="${PICTURE_SIZE.height}"`));
});

await test('SP5 the link is the public page or the front page, never an invitation', () => {
  assert.equal(shareWords(view(), at).url, 'https://vergecommon.com/');
  assert.equal(shareWords(view({ visibility: 'public' }), at).url, 'https://vergecommon.com/network/?coop=coop-1');
  assert.equal(shareWords(view({ visibility: 'archived' }), at), null);
  assert.equal(shareWords(undefined, at), null);
  assert.throws(() => shareWords(view(), { coopId: 'x', origin: 'http://vergecommon.com' }), /https/);
  for (const v of [view(), view({ visibility: 'public' })]) assert.doesNotMatch(shareWords(v, at).url, /join|invitation|#/);
});

await test('SP3 the image escapes its words and holds drawing only', () => {
  const words = { ...shareWords(view({ visibility: 'public', name: 'A & B <Co-op>' }), at) };
  const svg = pictureSvg('<circle r="4"/>', words);
  assert.ok(svg.includes('A &amp; B &lt;Co-op&gt;'));
  assert.ok(!svg.includes('<Co-op>'));
  for (const bad of ['<script>x</script>', '<a href="https://x">y</a>', '<g onclick="x()"/>', '<foreignObject/>']) assert.throws(() => pictureSvg(bad, words), /drawing only/);
});

await test('SP1 the screen shares through the device or saves the image, and sends nothing', () => {
  const card = readFileSync(new URL('../components/share-picture.tsx', import.meta.url), 'utf8');
  assert.match(card, /navigator\.share/);
  assert.match(card, /download/);
  assert.doesNotMatch(card, /fetch\(|XMLHttpRequest|sendBeacon|mailto:|sms:/);
});
