import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { newWorkspace, applyCommand, publicWorkspace, memberView } from '../lib/network.mjs';
import { DESIGN_REFUSED, PRIVATE_NOTE, cleanDesign, designWords, publicDesign } from '../lib/design-link.mjs';

// A made-up share name of the right shape (32 of a-z and 2-7); it opens nothing.
const SHAPE = 'abcdefghijklmnopqrstuvwxyz'.concat('234567');
const PUB = 'https://dendriticforest.com/designs/mad-river/';
const PRIV = `https://dendriticforest.com/s/${SHAPE}/`;
const coop = () => {
  let s = newWorkspace({ name: 'Test valley co-op', region: 'Test valley', summary: 'Synthetic test only', displayName: 'Steward' }, { id: 'owner' }, 1, 'coop');
  let n = 1;
  const run = (op, payload = {}, actor = { id: 'owner' }) => { s = applyCommand(s, actor, { op, payload }, 100 + n, `id-${n++}`); return s; };
  return { get s() { return s; }, run };
};

await test('DL2 only a design page or a private share on the DFM site is accepted, and it is stored rebuilt', () => {
  assert.deepEqual(cleanDesign(''), { design: null });
  assert.deepEqual(cleanDesign('  dendriticforest.com/designs/mad-river '), { design: { url: PUB, kind: 'public' } });
  assert.deepEqual(cleanDesign('https://DendriticForest.com/designs/mad-river/'), { design: { url: PUB, kind: 'public' } });
  assert.deepEqual(cleanDesign(`https://dendriticforest.com/s/${SHAPE}`), { design: { url: PRIV, kind: 'private' } });
  for (const bad of [
    'http://dendriticforest.com/designs/mad-river/', 'https://dendriticforest.com.evil.example/designs/mad-river/',
    'https://evil.example/designs/mad-river/', 'https://www.dendriticforest.com/designs/mad-river/',
    'https://user@dendriticforest.com/designs/mad-river/', 'https://dendriticforest.com:8443/designs/mad-river/',
    'https://dendriticforest.com/designs/mad-river/?next=https://evil.example', 'https://dendriticforest.com/designs/mad-river/#x',
    'https://dendriticforest.com/', 'https://dendriticforest.com/designs/', 'https://dendriticforest.com/studio/',
    'https://dendriticforest.com/designs/Mad_River/', 'https://dendriticforest.com/designs/a/b/',
    'https://dendriticforest.com/designs/../s/x/', `https://dendriticforest.com/s/${SHAPE}/index.html`,
    `https://dendriticforest.com/s/${SHAPE.toUpperCase()}/`, 'https://dendriticforest.com/s/short/',
    `https://dendriticforest.com/s/${SHAPE}x/`, 'javascript:alert(1)', 'data:text/html,x', '//evil.example/designs/x/',
    'https://dendriticforest.com\\@evil.example/designs/x/', 'dendriticforest.com/designs/x y/', 'x'.repeat(201),
  ]) assert.deepEqual(cleanDesign(bad), { error: DESIGN_REFUSED }, bad);
});

await test('DL1 a steward sets and clears it; a member cannot', () => {
  const f = coop();
  f.run('update_coop', { name: 'Test valley co-op', region: 'Test valley', summary: 'Synthetic test only', visibility: 'public' });
  f.run('set_design', { design: 'dendriticforest.com/designs/mad-river' });
  assert.deepEqual(f.s.design, { url: PUB, kind: 'public' });
  f.run('member_status', { id: f.run('request_membership', { name: 'Member' }, { id: 'member' }).audit.at(-1).id, status: 'active' });
  assert.throws(() => f.run('set_design', { design: PUB }, { id: 'member' }), /steward/i);
  assert.throws(() => f.run('set_design', { design: 'https://evil.example/x' }), /not a design address/);
  assert.deepEqual(f.s.design, { url: PUB, kind: 'public' }, 'a refused address changes nothing');
  f.run('set_design', { design: '' });
  assert.equal('design' in f.s, false);
});

await test('DL3 DL4 the public page carries a published design only; a private share stays with members', () => {
  const f = coop();
  f.run('update_coop', { name: 'Test valley co-op', region: 'Test valley', summary: 'Synthetic test only', visibility: 'public' });
  f.run('member_status', { id: f.run('request_membership', { name: 'Member' }, { id: 'member' }).audit.at(-1).id, status: 'active' });
  f.run('set_design', { design: PRIV });
  assert.equal('design' in publicWorkspace(f.s), false, 'a private share is never public');
  assert.equal(JSON.stringify(publicWorkspace(f.s)).includes(SHAPE), false);
  assert.deepEqual(memberView(f.s, 'member').state.design, { url: PRIV, kind: 'private' }, 'a member sees it');
  assert.throws(() => memberView(f.s, 'stranger'), /member/i, 'no one else gets the member view');
  f.run('set_design', { design: PUB });
  assert.equal(publicWorkspace(f.s).design, PUB);
  const restricted = structuredClone(f.s);
  restricted.operatorRestriction = { reason: 'review' };
  assert.equal('design' in publicWorkspace(restricted), false, 'not while the operator restricts the co-op');
  // A stored record that says "public" but holds anything else is not sent out.
  for (const url of [PRIV, 'https://evil.example/designs/x/', 'https://dendriticforest.com/designs/x']) {
    assert.equal(publicDesign({ url, kind: 'public' }), undefined, url);
    const forged = structuredClone(f.s);
    forged.design = { url, kind: 'public' };
    assert.equal('design' in publicWorkspace(forged), false, url);
  }
});

await test('DL5 the app says which kind it is, never writes a private address as text, and sends no referrer', async () => {
  assert.equal(designWords({ url: PUB, kind: 'public' }), 'dendriticforest.com/designs/mad-river/');
  assert.equal(designWords({ url: PRIV, kind: 'private' }).includes(SHAPE), false);
  assert.match(PRIVATE_NOTE, /members of this co-op only/);
  assert.match(PRIVATE_NOTE, /Anyone given the address can open it/);
  const app = await readFile(new URL('../components/network-app.tsx', import.meta.url), 'utf8');
  assert.equal(app.match(/data-design-link[\s\S]{0,260}?rel="noreferrer noopener"/g)?.length, 2, 'both links');
  assert.match(app, /mutate\('set_design', p\)/);
  assert.match(app, /state\.design\.kind === 'private' \? ` \$\{PRIVATE_NOTE\}`/);
  assert.match(app, /data-design-link="public"/);
});
