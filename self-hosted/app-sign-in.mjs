/**
 * Google and Apple sign-in for the phone apps.
 *
 * The app opens /auth/social/app/{provider} in the phone's own browser sheet, with a challenge made
 * from a secret it keeps. The person signs in with the provider and presses Continue on this site. The
 * site then opens the app with a one-time code, and the app exchanges the code and its secret for a
 * device token, or proves with them who is deleting an account.
 *   AS1 The app never sees a Google or Apple password, code or token.
 *   AS2 A code works once, for two minutes, and only with the secret behind the challenge it was made
 *       for. A wrong try uses it up.
 *   AS3 A code is made only when the person presses the button on this site after the provider has
 *       verified them. A new account needs the Terms accepted there.
 *   AS4 The code goes only to the app's own address, never to an address in the request.
 *   AS5 No website session is started, changed or used. An account is made only when the app collects
 *       it, so a recovery code is never made that nobody sees.
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export const APP_SCHEME = 'org.vergecommon.app:';
const APP_ADDRESS = `${APP_SCHEME}/signed-in`;
const LIFETIME = 2 * 60000;
const MAXIMUM = 1000;
const TOKEN = /^[A-Za-z0-9_-]{43}$/;
const sha256 = (value) => createHash('sha256').update(value).digest('base64url');

/** The app's challenge, state and purpose from an address, or null. The purpose only sets the words. @param {URLSearchParams} params */
export function appRequest(params) {
  const challenge = params.get('challenge') ?? '',
    state = params.get('state') ?? '';
  return TOKEN.test(challenge) && TOKEN.test(state)
    ? { challenge, state, purpose: params.get('purpose') === 'delete' ? 'delete' : 'sign-in' }
    : null;
}

export function createAppSignIn({ now = Date.now } = {}) {
  /** @type {Map<string, {identity: object, terms: boolean, challenge: string, expires: number}>} */
  const codes = new Map();
  return {
    /** The address that opens the app with a new code (AS3, AS4). */
    open({ challenge, state }, identity, terms) {
      for (const [key, entry] of codes)
        if (entry.expires <= now() || codes.size >= MAXIMUM) codes.delete(key);
      const code = randomBytes(32).toString('base64url');
      codes.set(sha256(code), { identity, terms, challenge, expires: now() + LIFETIME });
      return `${APP_ADDRESS}?code=${code}&state=${state}`;
    },
    /** The address that opens the app with nothing, for a person who stopped. */
    cancelled: ({ state }) => `${APP_ADDRESS}?error=cancelled&state=${state}`,
    /** What the provider verified, for a code and the secret behind it (AS2). */
    take({ code, verifier }) {
      const failed = () =>
        Object.assign(new Error('That sign-in ran out of time. Start again in the app.'), { status: 401 });
      if (typeof code !== 'string' || !TOKEN.test(code)) throw failed();
      const key = sha256(code),
        entry = codes.get(key);
      codes.delete(key);
      if (
        !entry ||
        entry.expires <= now() ||
        typeof verifier !== 'string' ||
        !TOKEN.test(verifier) ||
        !timingSafeEqual(Buffer.from(sha256(verifier)), Buffer.from(entry.challenge))
      )
        throw failed();
      return { identity: entry.identity, terms: entry.terms };
    },
  };
}
