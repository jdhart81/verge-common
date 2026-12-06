import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import {
  APPLE_MAX_LIFETIME_SECONDS,
  APPLE_SECRET_LIFETIME_SECONDS,
  RENEW_BELOW_DAYS,
  createAppleSecretRenewal,
  mintAppleClientSecret,
  renewalSettings,
} from '../self-hosted/apple-secret-renewal.mjs';

const { privateKey, publicKey } = generateKeyPairSync('ec', {
  namedCurve: 'P-256',
});
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const TOKEN = 'sbp_test_management_token_value';
const settings = {
  clientId: 'com.vergecommon.web',
  teamId: 'TEAM123456',
  keyId: 'KEY1234567',
  privateKeyFile: '/keys/AuthKey.p8',
  projectRef: 'tizcemlockjetjaqnnlt',
  managementTokenFile: '/keys/supabase-management-token',
};
const DAY = 86400000;
const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString());

// A fake Apple + Supabase. `apple` decides how Apple answers a probe.
function world({
  apple = () => 'invalid_grant',
  config = {
    external_apple_enabled: true,
    external_apple_client_id: 'com.vergecommon.web,org.vergecommon.app',
  },
  patchStatus = 200,
  afterPatch = null,
} = {}) {
  const calls = [];
  let saved = null;
  let current = { ...config };
  const fetchImpl = async (url, init = {}) => {
    const u = String(url);
    if (u === 'https://appleid.apple.com/auth/token') {
      const body = new URLSearchParams(String(init.body));
      calls.push({ to: 'apple', secret: body.get('client_secret') });
      return Response.json({ error: apple(body.get('client_secret')) }, { status: 400 });
    }
    assert.equal(
      u,
      'https://api.supabase.com/v1/projects/tizcemlockjetjaqnnlt/config/auth',
    );
    assert.equal(init.headers.authorization, `Bearer ${TOKEN}`);
    calls.push({ to: 'supabase', method: init.method, body: init.body });
    if (init.method === 'PATCH') {
      if (patchStatus !== 200) return new Response('no', { status: patchStatus });
      saved = JSON.parse(init.body);
      if (afterPatch) current = { ...current, ...afterPatch };
      return Response.json(current);
    }
    return Response.json(current);
  };
  return { fetchImpl, calls, saved: () => saved };
}
const files = {
  '/keys/AuthKey.p8': pem,
  '/keys/supabase-management-token': `${TOKEN}\n`,
};
const quietLog = () => {
  const lines = [];
  return {
    lines,
    log: { log: (l) => lines.push(l), error: (l) => lines.push(l) },
  };
};
function make(w, { now = () => Date.parse('2026-12-07T00:00:00Z'), files: f = files } = {}) {
  const out = quietLog();
  const renewal = createAppleSecretRenewal({
    settings,
    fetchImpl: w.fetchImpl,
    now,
    readText: async (path) => {
      if (!(path in f)) throw new Error('ENOENT');
      return f[path];
    },
    log: out.log,
  });
  return { renewal, lines: out.lines };
}

await test('the minted secret is a valid ES256 Apple client secret within Apple limits (R2)', () => {
  const now = Date.parse('2026-12-07T00:00:00Z');
  const { secret, expiresAt } = mintAppleClientSecret(settings, pem, now);
  const [h, p, s] = secret.split('.');
  assert.deepEqual(decode(h), { alg: 'ES256', kid: 'KEY1234567' });
  const payload = decode(p);
  assert.equal(payload.iss, 'TEAM123456');
  assert.equal(payload.sub, 'com.vergecommon.web');
  assert.equal(payload.aud, 'https://appleid.apple.com');
  assert.equal(payload.exp - payload.iat, APPLE_SECRET_LIFETIME_SECONDS);
  assert.ok(APPLE_SECRET_LIFETIME_SECONDS < APPLE_MAX_LIFETIME_SECONDS);
  assert.equal(expiresAt, payload.exp * 1000);
  assert.ok(
    verify(
      'sha256',
      Buffer.from(`${h}.${p}`),
      { key: publicKey, dsaEncoding: 'ieee-p1363' },
      Buffer.from(s, 'base64url'),
    ),
  );
});

await test('startup renews: probe with Apple first, then save only the secret (R1, R3, R5)', async () => {
  const w = world();
  const { renewal } = make(w);
  const snap = await renewal.check();
  assert.equal(snap.status, 'ok');
  assert.equal(snap.expiresAt, '2027-06-05T00:00:00.000Z');
  assert.deepEqual(
    w.calls.map((c) => c.to + (c.method ? ' ' + c.method : '')),
    ['apple', 'supabase GET', 'supabase PATCH', 'supabase GET'],
  );
  assert.deepEqual(Object.keys(w.saved()), ['external_apple_secret']);
  assert.equal(w.saved().external_apple_secret, w.calls[0].secret);
});

await test('Apple rejecting a new secret means nothing is saved and status fails loudly (R1, R7)', async () => {
  const w = world({ apple: () => 'invalid_client' });
  const { renewal, lines } = make(w);
  const snap = await renewal.check();
  assert.equal(snap.status, 'failing');
  assert.match(snap.error, /invalid_client/);
  assert.equal(w.calls.filter((c) => c.to === 'supabase').length, 0);
  assert.ok(lines.some((l) => l.startsWith('ALERT ')));
});

await test('an unexpected Apple answer is a failure, not a pass', async () => {
  const w = world({ apple: () => 'server_error' });
  const snap = await make(w).renewal.check();
  assert.equal(snap.status, 'failing');
  assert.equal(w.saved(), null);
});

await test('Supabase must show Apple enabled for this Services ID before and after (R5)', async () => {
  for (const config of [
    { external_apple_enabled: false, external_apple_client_id: 'com.vergecommon.web' },
    { external_apple_enabled: true, external_apple_client_id: 'com.other.web' },
    { external_apple_enabled: true, external_apple_client_id: 'com.vergecommon.webx' },
  ]) {
    const w = world({ config });
    const snap = await make(w).renewal.check();
    assert.equal(snap.status, 'failing');
    assert.equal(w.saved(), null);
  }
  const w = world({ afterPatch: { external_apple_enabled: false } });
  const snap = await make(w).renewal.check();
  assert.equal(snap.status, 'failing');
  assert.match(snap.error, /changed unexpectedly/);
});

await test('a failed save is reported and retried on the next check', async () => {
  const w = world({ patchStatus: 401 });
  const { renewal } = make(w);
  assert.match((await renewal.check()).error, /PATCH HTTP 401/);
  assert.match((await renewal.check()).error, /PATCH HTTP 401/);
  assert.equal(w.calls.filter((c) => c.method === 'PATCH').length, 2);
});

await test('later checks re-probe; renew when Apple rejects or the margin runs low (R3, R4)', async () => {
  let t = Date.parse('2026-12-07T00:00:00Z');
  let rejectOld = false;
  let first = null;
  const w = world({
    apple: (secret) => {
      first ??= secret;
      return rejectOld && secret === first ? 'invalid_client' : 'invalid_grant';
    },
  });
  const { renewal } = make(w, { now: () => t });
  await renewal.check();
  const patches = () => w.calls.filter((c) => c.method === 'PATCH').length;
  t += 6 * 3600000;
  assert.equal((await renewal.check()).status, 'ok');
  assert.equal(patches(), 1, 'a healthy secret is only re-probed');
  rejectOld = true;
  assert.equal((await renewal.check()).status, 'ok');
  assert.equal(patches(), 2, 'an Apple rejection triggers a renewal');
  t += (180 - RENEW_BELOW_DAYS + 1) * DAY;
  const snap = await renewal.check();
  assert.equal(patches(), 3, 'low margin triggers a renewal');
  assert.ok(Date.parse(snap.expiresAt) - t > (RENEW_BELOW_DAYS + 25) * DAY);
});

await test('missing configuration is reported, never silent', async () => {
  const w = world();
  const out = quietLog();
  const renewal = createAppleSecretRenewal({
    settings: { ...settings, managementTokenFile: '' },
    fetchImpl: w.fetchImpl,
    log: out.log,
  });
  const snap = await renewal.check();
  assert.equal(snap.status, 'unconfigured');
  assert.match(snap.error, /MANAGEMENT_TOKEN_FILE/);
  assert.equal(w.calls.length, 0);
  const noToken = make(world(), {
    files: { '/keys/AuthKey.p8': pem },
  });
  assert.match((await noToken.renewal.check()).error, /token file is unreadable/);
});

await test('no key, secret or token ever reaches logs, errors or health output (R6)', async () => {
  for (const w of [world(), world({ patchStatus: 500 }), world({ apple: () => 'invalid_client' })]) {
    const { renewal, lines } = make(w);
    const snap = await renewal.check();
    await renewal.check();
    const secrets = w.calls.filter((c) => c.secret).map((c) => c.secret);
    const text = JSON.stringify(snap) + lines.join('\n');
    for (const s of [...secrets, TOKEN, pem.split('\n')[1]])
      assert.ok(!text.includes(s), 'leaked a credential');
    for (const s of secrets) assert.ok(!text.includes(s.split('.')[2]));
  }
});

await test('renewal applies only to Apple with the Supabase backend', () => {
  assert.equal(renewalSettings({ VERGE_APPLE_ENABLED: '1' }), null);
  assert.equal(
    renewalSettings({ VERGE_SOCIAL_BACKEND: 'supabase' }),
    null,
  );
  const s = renewalSettings({
    VERGE_APPLE_ENABLED: '1',
    VERGE_SOCIAL_BACKEND: 'supabase',
    VERGE_SUPABASE_URL: 'https://tizcemlockjetjaqnnlt.supabase.co',
    VERGE_APPLE_CLIENT_ID: 'com.vergecommon.web',
  });
  assert.equal(s.projectRef, 'tizcemlockjetjaqnnlt');
  assert.equal(s.clientId, 'com.vergecommon.web');
  assert.equal(s.managementTokenFile, '');
});

await test('concurrent checks share one run', async () => {
  const w = world();
  const { renewal } = make(w);
  await Promise.all([renewal.check(), renewal.check(), renewal.check()]);
  assert.equal(w.calls.filter((c) => c.method === 'PATCH').length, 1);
});
