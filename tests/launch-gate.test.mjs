import test from 'node:test';
import assert from 'node:assert/strict';
import { runChecks, PUBLIC_ROUTES, CONTACT } from '../scripts/launch-gate.mjs';

const origin = 'https://vergecommon.test';
const commit = 'a'.repeat(40);
const signIn = `<form><input type="hidden" name="provider" value="google"><button>Continue with Google</button></form>`;
const register = `<label><input type="checkbox" name="acceptTerms" value="yes" required> Terms</label>`;

function site(overrides = {}) {
  const pages = Object.fromEntries(
    PUBLIC_ROUTES.map((p) => [
      p,
      `<p>Contact ${CONTACT}. The platform does not issue credits.</p>`,
    ]),
  );
  pages['/account'] = signIn;
  pages['/account?mode=register'] = register;
  Object.assign(pages, overrides.pages ?? {});
  return async (url, init = {}) => {
    const u = new URL(url);
    const path = u.pathname + u.search;
    const headers = new Headers({
      'strict-transport-security': 'max-age=31536000',
    });
    if (path === '/healthz')
      return new Response(
        JSON.stringify({
          status: 'ok',
          commit: overrides.commit ?? commit,
          ...(overrides.apple ? { appleClientSecret: overrides.apple } : {}),
        }),
        { status: 200, headers },
      );
    if (path === '/auth/social/start' && init.method === 'POST') {
      headers.set(
        'location',
        overrides.redirect ??
          'https://project.supabase.co/auth/v1/authorize?provider=google',
      );
      return new Response('', { status: 303, headers });
    }
    if (path in pages)
      return new Response(pages[path], { status: 200, headers });
    return new Response('missing', { status: 404, headers });
  };
}
const run = (fetchImpl, extra = {}) =>
  runChecks({
    origin,
    expectCommit: commit,
    fetchImpl,
    now: Date.parse('2026-09-28T00:00:00Z'),
    tlsExpiry: '2026-12-18T00:00:00Z',
    securityPolicy: `Report to ${CONTACT}`,
    ...extra,
  });
const failures = (results) =>
  results.filter((r) => r.status === 'FAIL').map((r) => `${r.gate} ${r.name}`);

await test('a healthy soft-launch site passes every automated gate', async () => {
  const results = await run(site());
  assert.deepEqual(failures(results), []);
  assert.equal(results.filter((r) => r.status === 'MANUAL').length, 9);
});

await test('each broken invariant is reported as a failure', async () => {
  const results = await run(
    site({
      commit: 'unknown',
      apple: { status: 'failing', error: 'Apple rejected the new secret' },
      redirect: 'https://evil.example/',
      pages: {
        '/account':
          signIn + '<button disabled>Apple <small>Coming soon</small></button>',
        '/terms/': 'Contact other@example.com',
        '/': 'Get paid for your land! Download on the App Store.',
        '/account?mode=register': '<form></form>',
      },
    }),
    { tlsExpiry: '2026-10-01T00:00:00Z' },
  );
  const f = failures(results).join('\n');
  for (const expected of [
    'BL-01 build commit',
    'BL-02 no placeholder sign-in buttons',
    'BL-02 google sign-in redirect',
    'BL-08 TLS certificate',
    'BL-08 Apple client secret',
    'BL-11 single contact address',
    'BL-15 no unbuilt promises in public copy',
    'BL-09 terms required at sign-up',
  ])
    assert.match(f, new RegExp(expected), expected);
});

await test('a missing public route fails BL-17', async () => {
  const fetchImpl = site();
  const results = await run(async (url, init) =>
    new URL(url).pathname === '/demo/'
      ? new Response('x', { status: 500 })
      : fetchImpl(url, init),
  );
  assert.deepEqual(failures(results), ['BL-17 route /demo/']);
});

await test('BL-01 rejects absent, short, malformed and wrong expected/live revisions', async () => {
  for (const expected of [
    null,
    undefined,
    '',
    'unknown',
    commit.slice(0, 7),
    123,
    'g'.repeat(40),
    'b'.repeat(40),
  ]) {
    const results = await run(site(), { expectCommit: expected });
    assert.deepEqual(failures(results), ['BL-01 build commit']);
    assert.equal(results.filter((r) => r.status === 'MANUAL').length, 9);
  }
  // A matching prefix is insufficient: altered suffixes and abbreviated
  // health revisions must fail just as unknown/malformed revisions do.
  for (const live of [
    '',
    'unknown',
    commit.slice(0, 7),
    commit.slice(0, 7) + 'b'.repeat(33),
    123,
    'g'.repeat(40),
  ]) {
    const results = await run(site({ commit: live }));
    assert.deepEqual(failures(results), ['BL-01 build commit']);
    assert.equal(results.filter((r) => r.status === 'MANUAL').length, 9);
  }
});

await test('BL-01 with the receipt-derived expectation: passes on that build, fails on any other', async () => {
  const { selectLatestDeployment } =
    await import('../scripts/production-baseline.mjs');
  const live = 'ba98a1de5fc5cc41a860cd8c81f1de68cf59368d';
  const stale = 'e3ed64867a06fb8c824fff8c23ac3b1d8bffc3a3';
  const undeployed = 'd2f6fe3d3098a91ce6c7ba21161146e69f5aceb4';
  const row = (sha) => `| Source commit | \`${sha}\` on \`main\` |`;
  const expected = selectLatestDeployment([
    {
      path: 'docs/history/RELEASE_PHONE_DRAW_2026-12-14.md',
      text: `**Deployed 14 December 2026 at 23:38:08 UTC**\n\n${row(stale)}\n`,
    },
    {
      path: 'docs/history/RELEASE_CONTEXT_PARCELS_2026-12-20.md',
      text: `**Deployed 20 December 2026 at 20:16:14 UTC.**\n\n${row(live)}\n`,
    },
  ]).sourceCommit;
  assert.equal(expected, live);
  // Live build is the expected one: BL-01 passes.
  let results = await run(site({ commit: live }), { expectCommit: expected });
  assert.deepEqual(failures(results), []);
  // Live build is not the expected one (older, or merged but undeployed): BL-01 fails.
  for (const other of [stale, undeployed]) {
    results = await run(site({ commit: other }), { expectCommit: expected });
    assert.deepEqual(failures(results), ['BL-01 build commit']);
    assert.match(
      results.find((r) => r.gate === 'BL-01').detail,
      new RegExp(`running ${other}, expected ${live}`),
    );
  }
});

const appleButton = `<input type="hidden" name="provider" value="apple">`;
const freshApple = {
  status: 'ok',
  renewedAt: '2026-09-27T12:00:00.000Z',
  expiresAt: '2027-03-26T12:00:00.000Z',
  checkedAt: '2026-09-27T20:00:00.000Z',
};
const appleRow = (results) =>
  results.find((r) => r.gate === 'BL-08' && r.name === 'Apple client secret');

await test('BL-08 passes on a fresh, Apple-verified automatic renewal', async () => {
  const results = await run(
    site({ pages: { '/account': signIn + appleButton }, apple: freshApple }),
  );
  assert.deepEqual(failures(results), []);
  assert.equal(appleRow(results).status, 'PASS');
  assert.match(appleRow(results).detail, /renewed automatically/);
});

await test('BL-08 skips Apple when Apple sign-in is not offered and unreported', async () => {
  assert.equal(appleRow(await run(site())).status, 'SKIP');
});

await test('BL-08 fails when Apple is offered but renewal is missing, failing, overdue or stalled', async () => {
  const cases = [
    [undefined, /does not report automatic Apple secret renewal/],
    [
      { status: 'failing', error: 'Supabase Management API PATCH HTTP 401' },
      /renewal failing: Supabase/,
    ],
    [
      {
        status: 'unconfigured',
        error: 'VERGE_SUPABASE_MANAGEMENT_TOKEN_FILE is not configured',
      },
      /renewal unconfigured/,
    ],
    [
      { ...freshApple, expiresAt: '2027-01-20T00:00:00.000Z' },
      /renewal is overdue/,
    ],
    [{ ...freshApple, expiresAt: 'not a date' }, /renewal is overdue/],
    [
      { ...freshApple, checkedAt: '2026-09-25T00:00:00.000Z' },
      /renewal checks have stopped/,
    ],
    [
      { ...freshApple, checkedAt: '2026-10-01T00:00:00.000Z' },
      /renewal checks have stopped/,
    ],
  ];
  for (const [apple, reason] of cases) {
    const results = await run(
      site({ pages: { '/account': signIn + appleButton }, apple }),
    );
    assert.deepEqual(failures(results), ['BL-08 Apple client secret']);
    assert.match(appleRow(results).detail, reason);
  }
});
