import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { newWorkspace, applyCommand, memberView } from '../lib/network.mjs';
import { coopNetwork } from '../lib/woodlot-network.mjs';
import { woodlotOptions } from '../lib/woodlot-options.mjs';
import {
  invitationMap,
  liveInvitation,
  readMap,
  invitedView,
  mapDrawing,
  mapCentre,
  invitedWords,
  MAP_REFUSED,
  MAP_CHOICE,
  MAP_INTRO,
  MAP_PRIVATE,
  MAP_LIMIT,
  MAX_MAP_FEATURES,
} from '../lib/invitation-map.mjs';

// A synthetic corridor about 2.2 km long and 110 m wide, at no real place.
const box = (x0, y0, x1, y1) => ({ type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] });
const corridor = box(10.0, 50.0, 10.03, 50.001);
const draftOnly = box(11.0, 51.0, 11.03, 51.001);
const feature = (geometry, properties = {}) => ({ type: 'Feature', properties, geometry });
const layers = (status, geometry, id = status) => ({ id, projectId: 'w1', status, createdBy: 'member-secret', layers: { retained: [feature(geometry, { note: 'Secret note', owner: 'Secret owner' })], coreAreas: [] } });
const HASH = 'a'.repeat(64);
const state = ({ invitation = {}, versions = [layers('reviewed', corridor)], visibility = 'private' } = {}) => ({
  visibility,
  members: [{ id: 'm1', userId: 'u1', name: 'Secret member', status: 'active' }],
  parcels: [{ id: 'p1', name: 'Secret parcel', boundaries: [{ geometry: box(10.004, 49.999, 10.008, 50.002) }] }],
  invitations: [{ id: 'i1', label: 'Secret label', tokenHash: HASH, expiresAt: 1000, revoked: false, map: true, ...invitation }],
  woodlandLayers: versions,
});
const woods = [[10.01, 49.9995], [10.012, 49.9995], [10.012, 50.0015], [10.01, 50.0015]];

await test('IM1 the map travels only with an invitation whose steward chose it', async () => {
  assert.equal(invitationMap(state(), HASH, 500).shared, true);
  assert.deepEqual(invitationMap(state({ invitation: { map: false } }), HASH, 500), MAP_REFUSED);
  assert.deepEqual(invitationMap(state({ invitation: { map: undefined } }), HASH, 500), MAP_REFUSED);
  assert.deepEqual(invitationMap(state({ invitation: { map: 'yes' } }), HASH, 500), MAP_REFUSED, 'only a true choice counts');
  // through the real command: off unless asked for, and only a steward makes one
  const owner = { id: 'owner' };
  let s = newWorkspace({ name: 'Test co-op', region: 'Test region', summary: 'Synthetic', displayName: 'Steward' }, owner, 1, 'coop');
  s = applyCommand(s, owner, { op: 'create_invitation', payload: { label: 'One', tokenHash: HASH } }, 100, 'r1');
  s = applyCommand(s, owner, { op: 'create_invitation', payload: { label: 'Two', tokenHash: 'b'.repeat(64), map: true } }, 100, 'r2');
  s = applyCommand(s, owner, { op: 'create_invitation', payload: { label: 'Three', tokenHash: 'c'.repeat(64), map: 'true' } }, 100, 'r3');
  assert.deepEqual(s.invitations.map((i) => i.map), [false, true, false]);
  assert.deepEqual(memberView(s, owner.id).state.invitations.map((i) => i.map), [false, true, false], 'a steward sees which invitations show the map');
  const screen = await readFile(new URL('../components/invite-neighbor.tsx', import.meta.url), 'utf8');
  assert.match(screen, /const \[showMap, setShowMap\] = useState\(false\)/, 'the choice starts off');
  assert.match(MAP_CHOICE, /never anyone's land/);
});

await test('IM2 only a live invitation opens it, and every refusal reads the same', () => {
  const refused = [
    invitationMap(state(), 'b'.repeat(64), 500),
    invitationMap(state(), 'not-a-hash', 500),
    invitationMap(state(), undefined, 500),
    invitationMap(state({ invitation: { revoked: true } }), HASH, 500),
    invitationMap(state(), HASH, 1000),
    invitationMap(state(), HASH, 5000),
    invitationMap(state({ invitation: { usedBy: 'someone' } }), HASH, 500),
    invitationMap(state({ versions: [] }), HASH, 500),
    invitationMap(state({ visibility: 'archived' }), HASH, 500),
    invitationMap(null, HASH, 500),
  ];
  for (const answer of refused) assert.deepEqual(answer, { shared: false });
  assert.equal(liveInvitation(state(), HASH, 999).id, 'i1');
  assert.equal(liveInvitation(state(), HASH, 1000), null);
});

await test('IM3 what is sent is the reviewed corridor shapes and nothing else', () => {
  const s = state({ versions: [layers('reviewed', corridor, 'v1'), { ...layers('draft', draftOnly, 'v2'), projectId: 'w2' }] });
  const answer = invitationMap(s, HASH, 500);
  assert.deepEqual(Object.keys(answer).sort(), ['features', 'shared']);
  assert.equal(answer.features.length, 1);
  assert.deepEqual(answer.features[0], { type: 'Feature', properties: {}, geometry: corridor });
  const text = JSON.stringify(answer);
  assert.doesNotMatch(text, /Secret|member|parcel|label|createdBy|tokenHash|11\.0/, 'no name, member, parcel, label or draft shape');
  assert.deepEqual(answer.features.map((f) => f.geometry), coopNetwork(s).features.map((f) => f.geometry), 'the same network a member is shown (ON1)');
  const many = state({ versions: [{ ...layers('reviewed', corridor), layers: { retained: Array.from({ length: MAX_MAP_FEATURES + 1 }, () => feature(corridor)), coreAreas: [] } }] });
  assert.deepEqual(invitationMap(many, HASH, 500), MAP_REFUSED, 'an oversized map is not sent');
});

await test('IM4 the outline stays in the browser: the request carries the invitation alone', async () => {
  const screen = await readFile(new URL('../components/invitation-map.tsx', import.meta.url), 'utf8');
  const sends = screen.match(/fetch\([\s\S]*?\}\)/g) ?? [];
  assert.equal(sends.length, 1, 'one request');
  assert.match(sends[0], /body: JSON\.stringify\(\{ id, token \}\)/);
  assert.doesNotMatch(sends[0], /outline|\bring\b/);
  assert.match(screen, /\[invite\]\);/, 'asked again only when the invitation changes, never when the outline does');
  assert.match(MAP_PRIVATE, /stays in this browser/);
  assert.match(MAP_PRIVATE, /not sent/);
});

await test('IM5 looking writes nothing and does not use the invitation up', async () => {
  const s = state();
  const before = JSON.stringify(s);
  invitationMap(s, HASH, 500);
  invitationMap(s, HASH, 500);
  assert.equal(JSON.stringify(s), before);
  assert.equal(invitationMap(s, HASH, 500).shared, true, 'still opens after being looked at');
  const route = await readFile(new URL('../app/api/invitation-map/route.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(route, /command\(|authenticated\(|\.run\(|UPDATE|INSERT/, 'the route saves nothing and needs no account');
  assert.match(route, /guardOrigin\(request\)/);
  const gateway = await readFile(new URL('../self-hosted/server.mjs', import.meta.url), 'utf8');
  assert.match(gateway, /req\.method === 'POST' && url\.pathname === '\/api\/invitation-map'/, 'the one signed-out API post');
  assert.match(gateway, /isInvitationMap && !auth\.rateLimit\(`invmap:\$\{client\}`, 30, 10 \* 60000\)/, 'limited per visitor');
  assert.match(gateway, /isWrite && isApi && !principal && !isInvitationMap\)\s+return json\(401/, 'every other signed-out write is still refused');
});

await test('IM6 the words say what was measured and carry the standing limit', () => {
  const view = invitedView(invitationMap(state(), HASH, 500).features);
  const made = woodlotOptions(woods, coopNetwork(view));
  assert.equal(made.network.state, 'on');
  assert.match(made.network.words, /of your woods lies on the corridor network/);
  const away = woodlotOptions(woods.map(([x, y]) => [x + 1, y + 1]), coopNetwork(view));
  assert.equal(away.network.state, 'off');
  assert.match(MAP_LIMIT, /structural connectivity only/);
  assert.match(made.network.words, /structural connectivity only/);
  assert.doesNotMatch(invitedWords(`${made.network.words} ${made.options.map((o) => o.title + o.summary).join(' ')}`), /your co-op/i, 'a neighbor who has not joined is not told it is their co-op');
  assert.match(invitedWords(made.network.words), /this co-op has mapped/);
  for (const words of [MAP_CHOICE, MAP_INTRO, MAP_PRIVATE, MAP_LIMIT]) assert.doesNotMatch(words, /certif|proven|old-growth condition|habitat for/i);
});

await test('IM7 the picture is drawn from the shapes, framed on the neighbor\'s woods', () => {
  const features = invitationMap(state(), HASH, 500).features;
  const near = mapDrawing(features, woods);
  assert.equal(near.near, true);
  assert.match(near.network, /^M[\d. L-]+Z$/);
  assert.match(near.land, /^M[\d. L]+Z$/);
  const points = near.land.slice(1, -1).split('L').map((p) => p.split(' ').map(Number));
  for (const [x, y] of points) assert.ok(x > 0 && x < near.width && y > 0 && y < near.height, 'the woods are inside the frame');
  const ys = points.map((p) => p[1]);
  assert.ok(Math.max(...ys) - Math.min(...ys) > near.height / 5, 'the woods are not shrunk to a dot by a long corridor');
  const far = mapDrawing(features, woods.map(([x, y]) => [x + 1, y + 1]));
  assert.equal(far.near, false);
  assert.equal(far.network, '');
  assert.deepEqual(mapCentre(features).map((n) => Math.round(n * 1e4) / 1e4), [10.015, 50.0005], 'the map opens on the corridor');
  assert.equal(mapCentre([]), null);
  assert.equal(mapDrawing(features, [[1, 2]]), null);
  assert.equal(mapDrawing(features, [[1, 2], [NaN, 2], [2, 3]]), null);
});

await test('what the browser keeps of an answer is polygons with finite corners only', () => {
  assert.equal(readMap({ shared: false }), null);
  assert.equal(readMap(null), null);
  assert.equal(readMap({ shared: true, features: 'x' }), null);
  const kept = readMap({ shared: true, features: [feature(corridor, { script: '<b>' }), { geometry: { type: 'Point', coordinates: [1, 2] } }, { geometry: { type: 'Polygon', coordinates: [[['a', 'b']]] } }, null] });
  assert.equal(kept.length, 1);
  assert.deepEqual(kept[0].properties, {});
});
