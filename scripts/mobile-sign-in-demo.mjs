// Stands in for Google and Apple on a local test server, so the phone apps' sign-in can be tried
// from start to end with no real account. Everyone who chooses a provider is the same made-up person.
//   node --import ./scripts/mobile-sign-in-demo.mjs self-hosted/server.mjs
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const origin = process.env.VERGE_ORIGIN ?? '';
assert.match(origin, /^http:\/\/127\.0\.0\.1:\d+$/, 'Use a local test server.');
Object.assign(process.env, {
  VERGE_OAUTH_TOKEN_KEY: 'ab'.repeat(32),
  VERGE_GOOGLE_ENABLED: '1',
  VERGE_GOOGLE_CLIENT_ID: 'stand-in',
  VERGE_GOOGLE_CLIENT_SECRET: 'stand-in',
  VERGE_APPLE_ENABLED: '1',
  VERGE_APPLE_CLIENT_ID: 'stand-in',
  VERGE_APPLE_TEAM_ID: 'stand-in',
  VERGE_APPLE_KEY_ID: 'stand-in',
  VERGE_APPLE_PRIVATE_KEY_FILE: 'stand-in',
});
export const adapter = {
  supportsSupabase: true,
  authorize: async (provider, flow, state, callback) => `${callback}?state=${state}&code=stand-in`,
  exchange: async (provider) => ({
    provider,
    subject: `stand-in-${provider}`,
    name: provider === 'apple' ? 'Wren' : 'Ash',
    token: 'stand-in',
    hint: 'access_token',
  }),
  revoke: async () => {},
};
const real = new URL('../self-hosted/social-auth.mjs', import.meta.url).href;
const wrapper = `data:text/javascript,${encodeURIComponent(
  `export * from ${JSON.stringify(real)};
   import { createSocialAuth as create } from ${JSON.stringify(real)};
   import { adapter } from ${JSON.stringify(import.meta.url)};
   export const createSocialAuth = (options) => create({ ...options, adapter });`,
)}`;
registerHooks({
  resolve(specifier, context, next) {
    const found = next(specifier, context);
    return found.url === real && context.parentURL?.endsWith('/self-hosted/server.mjs')
      ? { ...found, url: wrapper, format: 'module' }
      : found;
  },
});
