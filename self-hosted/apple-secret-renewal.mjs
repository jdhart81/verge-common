// Keeps the Sign in with Apple client secret saved in Supabase Auth valid,
// with no manual rotation.
//
// Why this exists: with VERGE_SOCIAL_BACKEND=supabase, Supabase exchanges the
// Apple authorization code itself and only accepts a static client secret.
// Apple caps that secret (an ES256 JWT signed with the .p8 key) at six months.
// This module mints a fresh secret from the key the server already holds and
// saves it through the Supabase Management API, so it never lapses.
//
// Invariants (tests/apple-secret-renewal.test.mjs checks each one):
//  R1 A secret is saved to Supabase only after Apple's token endpoint has
//     accepted it as client authentication (answer invalid_grant to a probe
//     code, never invalid_client).
//  R2 Every secret is valid for APPLE_SECRET_LIFETIME_SECONDS, below Apple's
//     15777000-second maximum.
//  R3 A renewal runs at startup and whenever the saved secret has fewer than
//     RENEW_BELOW_DAYS left, so the saved secret always has far more than a
//     month of margin; a failed renewal is retried on every check.
//  R4 Each check also re-probes the saved secret with Apple; if Apple rejects
//     it, a renewal runs at once.
//  R5 A renewal never enables, disables or retargets the provider: it only
//     writes external_apple_secret, and only when Supabase shows Apple enabled
//     for the configured Services ID before and after the write.
//  R6 The private key, the client secret and the Management token never
//     appear in logs, errors, health output or files written by this module.
//  R7 Failures are loud: status becomes "failing", one ALERT line is logged
//     per failed check, and /healthz reports it for the launch gate (BL-08).
import { createPrivateKey, sign } from 'node:crypto';
import { readFile } from 'node:fs/promises';

export const APPLE_AUDIENCE = 'https://appleid.apple.com';
export const APPLE_TOKEN_ENDPOINT = 'https://appleid.apple.com/auth/token';
export const APPLE_MAX_LIFETIME_SECONDS = 15777000;
export const APPLE_SECRET_LIFETIME_SECONDS = 180 * 86400;
export const RENEW_BELOW_DAYS = 150;
export const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;
const DAY = 86400000;
const SUPABASE_API = 'https://api.supabase.com/v1/projects';
const REF = /^[a-z0-9]{20}$/;

const b64 = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** Returns null when renewal does not apply (Apple off or direct backend). */
export function renewalSettings(env = process.env) {
  if (env.VERGE_APPLE_ENABLED !== '1' || env.VERGE_SOCIAL_BACKEND !== 'supabase')
    return null;
  let projectRef = env.VERGE_SUPABASE_PROJECT_REF || '';
  if (!projectRef && env.VERGE_SUPABASE_URL) {
    try {
      projectRef = new URL(env.VERGE_SUPABASE_URL).hostname.split('.')[0];
    } catch {
      projectRef = '';
    }
  }
  return {
    clientId: env.VERGE_APPLE_CLIENT_ID || '',
    teamId: env.VERGE_APPLE_TEAM_ID || '',
    keyId: env.VERGE_APPLE_KEY_ID || '',
    privateKeyFile: env.VERGE_APPLE_PRIVATE_KEY_FILE || '',
    projectRef,
    managementTokenFile: env.VERGE_SUPABASE_MANAGEMENT_TOKEN_FILE || '',
  };
}

export function mintAppleClientSecret(
  { teamId, keyId, clientId },
  privateKeyPem,
  nowMs = Date.now(),
) {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + APPLE_SECRET_LIFETIME_SECONDS;
  const data = `${b64({ alg: 'ES256', kid: keyId })}.${b64({
    iss: teamId,
    iat,
    exp,
    aud: APPLE_AUDIENCE,
    sub: clientId,
  })}`;
  const signature = sign('sha256', Buffer.from(data), {
    key: createPrivateKey(privateKeyPem),
    dsaEncoding: 'ieee-p1363',
  }).toString('base64url');
  return { secret: `${data}.${signature}`, expiresAt: exp * 1000 };
}

class RenewalError extends Error {}
const fail = (message) => {
  throw new RenewalError(message);
};

export function createAppleSecretRenewal({
  settings,
  fetchImpl = fetch,
  now = Date.now,
  readText = (path) => readFile(path, 'utf8'),
  log = console,
}) {
  let current = null; // { secret, expiresAt } — memory only (R6)
  let state = {
    status: 'starting',
    expiresAt: null,
    renewedAt: null,
    checkedAt: null,
    error: null,
  };
  let busy = null;

  const configError = () => {
    const s = settings;
    if (!s.clientId || !s.teamId || !s.keyId || !s.privateKeyFile)
      return 'Apple sign-in settings are incomplete';
    if (!REF.test(s.projectRef)) return 'Supabase project ref is not configured';
    if (!s.managementTokenFile)
      return 'VERGE_SUPABASE_MANAGEMENT_TOKEN_FILE is not configured';
    return null;
  };

  async function probe(secret) {
    const body = new URLSearchParams({
      client_id: settings.clientId,
      client_secret: secret,
      grant_type: 'authorization_code',
      code: 'verge-renewal-probe',
    });
    let res;
    try {
      res = await fetchImpl(APPLE_TOKEN_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body,
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      fail('Apple token endpoint unreachable');
    }
    let error = '';
    try {
      error = String((await res.json()).error || '');
    } catch {
      /* non-JSON answer */
    }
    if (error === 'invalid_grant') return true;
    if (error === 'invalid_client') return false;
    fail(`Apple probe returned HTTP ${res.status} ${error || 'no error code'}`);
  }

  async function management(method, token, body) {
    let res;
    try {
      res = await fetchImpl(`${SUPABASE_API}/${settings.projectRef}/config/auth`, {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          'content-type': 'application/json',
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      fail(`Supabase Management API unreachable (${method})`);
    }
    if (!res.ok) fail(`Supabase Management API ${method} HTTP ${res.status}`);
    try {
      return await res.json();
    } catch {
      fail(`Supabase Management API ${method} returned no JSON`);
    }
  }

  const appleTargeted = (config) =>
    config?.external_apple_enabled === true &&
    String(config.external_apple_client_id || '')
      .split(',')
      .map((id) => id.trim())
      .includes(settings.clientId);

  async function renew() {
    const pem = await readText(settings.privateKeyFile).catch(() =>
      fail('Apple private key file is unreadable'),
    );
    let minted;
    try {
      minted = mintAppleClientSecret(settings, pem, now());
    } catch {
      fail('Apple private key could not sign');
    }
    if (minted.expiresAt - now() > APPLE_MAX_LIFETIME_SECONDS * 1000)
      fail('Secret lifetime exceeds Apple maximum'); // R2 guard
    if (!(await probe(minted.secret)))
      fail(
        'Apple rejected the new secret (invalid_client): check Team ID, Key ID and Services ID',
      ); // R1
    const token = (
      await readText(settings.managementTokenFile).catch(() =>
        fail('Supabase Management token file is unreadable'),
      )
    ).trim();
    if (!token) fail('Supabase Management token file is empty');
    if (!appleTargeted(await management('GET', token)))
      fail('Supabase does not show Apple enabled for this Services ID'); // R5
    await management('PATCH', token, { external_apple_secret: minted.secret });
    if (!appleTargeted(await management('GET', token)))
      fail('Supabase Apple settings changed unexpectedly after saving');
    current = minted;
    state.renewedAt = new Date(now()).toISOString();
    state.expiresAt = new Date(minted.expiresAt).toISOString();
    log.log(`Apple client secret renewed; valid until ${state.expiresAt}`);
  }

  async function checkOnce() {
    const problem = configError();
    if (problem) {
      state = { ...state, status: 'unconfigured', error: problem };
      state.checkedAt = new Date(now()).toISOString();
      log.error(`ALERT Apple client secret renewal: ${problem}`);
      return snapshot();
    }
    try {
      const due =
        !current || current.expiresAt - now() < RENEW_BELOW_DAYS * DAY; // R3
      if (due || !(await probe(current.secret))) await renew(); // R4
      state.status = 'ok';
      state.error = null;
    } catch (error) {
      state.status = 'failing';
      state.error =
        error instanceof RenewalError ? error.message : 'Unexpected renewal error';
      log.error(`ALERT Apple client secret renewal failed: ${state.error}`); // R7
    }
    state.checkedAt = new Date(now()).toISOString();
    return snapshot();
  }

  function check() {
    if (!busy) busy = checkOnce().finally(() => (busy = null));
    return busy;
  }

  function snapshot() {
    const out = {
      status: state.status,
      expiresAt: state.expiresAt,
      renewedAt: state.renewedAt,
      checkedAt: state.checkedAt,
    };
    if (state.error) out.error = state.error;
    return out;
  }

  function start(intervalMs = CHECK_INTERVAL_MS) {
    void check();
    const timer = setInterval(() => void check(), intervalMs);
    timer.unref?.();
    return () => clearInterval(timer);
  }

  return { check, snapshot, start };
}
