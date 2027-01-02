import { SITEMAP_PATH, createValleyLinks, isLinkPath } from './valley-links.mjs';
import { signInNote, signInReturn } from '../lib/sign-in-return.mjs';
import { funnelKey } from '../lib/viral-loop.mjs';
import { STEP_PATH } from '../lib/step-counts.mjs';
import { billingConfig, createBilling, planRequest } from './billing.mjs';
// BP9: the Pro buttons post to the gateway, which answers with a redirect to Stripe's own
// checkout or customer portal. A browser holds a redirect after a form post to form-action,
// so those two Stripe origins are allowed there while billing is on, and only then.
export const STRIPE_FORM_ORIGINS = ['https://checkout.stripe.com', 'https://billing.stripe.com'];
import { createGuide, guideConfig } from './guide.mjs';
import { createValleyDrawing, registerValleyDrawing } from './valley-drawing.mjs';
import { planStore, plansRoot } from './valley-plans.mjs';
import { drawAhead } from './valley-ahead.mjs';
import { createAround, gatherAhead, registerAround } from './landscape-around.mjs';
import '../lib/us-towns.mjs';
import { TOWNS, valleyPlaceOf } from '../lib/valley-towns.mjs';
import { createValleyGuide, PATH as VALLEY_GUIDE_PATH } from './valley-guide.mjs';
import { ADDRESS_PATH, createAddressSearch, handleAddress } from './address-search.mjs';
import { readyLandscapes } from './ready-landscapes.mjs';
import { readWorldTowns } from './world-towns.mjs';
import { SEA_PATH, createToTheSea } from './to-the-sea.mjs';
import { DOCUMENT_POLICY, findPlan, planDocument, proNeededPage } from './plan-document.mjs';
import { applyPagePolicy } from './page-policy.mjs';
import { createUpdates } from './updates.mjs';
import {
  createSharedProjects,
  isSharePath,
  sharedProjectsRoot,
} from './shared-projects.mjs';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { statfs } from 'node:fs/promises';
import { clientKey, isSafeRelativePath } from './client-key.mjs';
import {
  TERMS_VERSION,
  TERMS_REQUIRED_MESSAGE,
  termsAccepted,
} from './terms.mjs';
import { createAuth } from './auth.mjs';
import {
  getDatabase,
  dataDir,
  objectStore,
  reconcileEvidence,
  d1Adapter,
} from './storage.mjs';
import { createSafety } from './safety.mjs';
import { cleanupExpiredUploads } from '../server/evidence-uploads.mjs';
import {
  eraseAccountData,
  commitErasureIntent,
  abortErasureIntent,
  recoverErasureIntents,
  replayErasureLedger,
  drainErasureFiles,
} from './erasure.mjs';
import { accountPage } from './account.mjs';
import {
  createAppleSecretRenewal,
  renewalSettings as appleRenewalSettings,
} from './apple-secret-renewal.mjs';
import { createSocialAuth } from './social-auth.mjs';
import { createPush } from './push.mjs';
import { linkFile } from '../lib/app-links.mjs';
import { createHttpHandler, mcpDiscovery } from '../mcp/http.mjs';
import { mcpStatsFromEnv } from '../mcp/stats.mjs';
import { woodlandEnabled } from '../lib/woodland-config.mjs';
import { entryFromResponse, pageCacheFromEnv } from './public-page-cache.mjs';
import {
  createWoodlandAnalysisPool,
  registerWoodlandAnalysis,
  deadlineMs,
} from './woodland-analysis.mjs';
// Domain proof shown by the ChatGPT plugin directory for vergecommon.com; not a secret.
const PLUGIN_DIRECTORY_PROOF = 'zqtRhQxdRhFcBDH5R2IuFoBIl6lntrpwm1MmZR-zRKQ';
const safeReturn = (value) => {
  try {
    const u = new URL(value || '/workspace/', 'https://return.local');
    return u.origin === 'https://return.local' &&
      isSafeRelativePath(u.pathname) &&
      !/^\/(auth|account|signin|signout|callback)/.test(u.pathname)
      ? u.pathname + u.search + u.hash
      : '/workspace/';
  } catch {
    return '/workspace/';
  }
};
// Internal database/driver errors are never shown to people; messages we raise
// deliberately (plain domain errors or ones with an HTTP status) are.
export function userMessage(error) {
  const text = `${error?.code ?? ''} ${error?.name ?? ''} ${error?.message ?? ''}`;
  if (
    !error?.status &&
    /sqlite|database is|constraint failed|SQLITE_/i.test(text)
  )
    return 'The service could not complete this request.';
  return String(
    error?.message ?? 'The service could not complete this request.',
  );
}
/** The release in package.json, reported by /healthz so it cannot drift from the source. */
export const SERVICE_VERSION = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
).version;
export const UPLOAD_CONCURRENCY = 8;
export const STATIC_ASSET_PATH =
  /^\/(?:_next\/static\/|icons\/|brand\/|fonts\/|favicon\.(?:svg|ico)$|manifest\.webmanifest$|sw\.js$)/;
export const UPLOAD_DISK_FLOOR_BYTES = 2 * 1024 * 1024 * 1024;
async function readBody(req, maximum) {
  if (Number(req.headers['content-length'] ?? 0) > maximum)
    throw Object.assign(new Error('Request too large.'), { status: 413 });
  let size = 0;
  const chunks = [];
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maximum)
      throw Object.assign(new Error('Request too large.'), { status: 413 });
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
export function createGateway({
  origin,
  upstreamPort,
  auth,
  safety,
  social = null,
  push = null,
  socialPreview = false,
  updatesEnv = process.env,
  updatesClient,
  updatesWait,
  maintenanceHealthy = () => true,
  host = '127.0.0.1',
  freeDiskBytes = async () => Number.POSITIVE_INFINITY,
  buildCommit = process.env.VERGE_BUILD_COMMIT || 'unknown',
  // Aggregate /mcp usage counts (mcp/stats.mjs), or null when VERGE_MCP_STATS=0.
  mcpStats = null,
  // Apple client-secret renewal (apple-secret-renewal.mjs), or null when Apple is off.
  appleSecret = null,
  // Read-only project pages by private link (shared-projects.mjs). Dormant until the folder exists.
  sharedProjectsDir = sharedProjectsRoot(dataDir),
  // Short-lived cache of the public pages for signed-out visitors (public-page-cache.mjs).
  pageCache = pageCacheFromEnv(),
  // Design and Manage Pro (billing.mjs), or null when the Stripe settings are absent.
  billing = null,
  // The design guide for Pro members (guide.mjs), or null when it has no key or billing is off.
  guide = null,
  // The valley page's guide (valley-guide.mjs, GV1 to GV5), or null when it has no key.
  valleyGuide = null,
  addresses = null,
  toTheSea = null,
  // Short links to public co-op pages (valley-links.mjs), or null.
  valleyLinks = null,
}) {
  const sharedProjects = createSharedProjects({
    root: sharedProjectsDir,
    origin,
  });
  const updates = createUpdates({
    env: updatesEnv,
    origin,
    auth,
    client: updatesClient,
    wait: updatesWait,
  });
  let activeUploads = 0;
  const base = new URL(origin);
  if (
    base.origin !== origin ||
    (base.protocol !== 'https:' &&
      !['localhost', '127.0.0.1'].includes(base.hostname))
  )
    throw new Error('Set a canonical HTTPS VERGE_ORIGIN.');
  const cookie = (value) =>
    `vc_session=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${value ? 604800 : 0}${base.protocol === 'https:' ? '; Secure' : ''}`;
  const verifiedHeaders = (principal, supplied = {}) => {
    const headers = new Headers();
    for (const [key, value] of Object.entries(supplied)) {
      if (
        !value ||
        /^(oai-|x-|authorization$|cookie$|host$|connection$|transfer-encoding$|content-length$|accept-encoding$|forwarded$)/i.test(
          key,
        )
      )
        continue;
      headers.set(key, Array.isArray(value) ? value.join(', ') : value);
    }
    headers.set('host', base.host);
    headers.set('x-forwarded-proto', base.protocol.slice(0, -1));
    headers.set('x-forwarded-host', base.host);
    if (principal) {
      headers.set('oai-authenticated-user-id', principal.id);
      headers.set('oai-authenticated-user-email', principal.username);
      headers.set(
        'oai-authenticated-user-full-name',
        encodeURIComponent(principal.displayName),
      );
      headers.set(
        'oai-authenticated-user-full-name-encoding',
        'percent-encoded-utf-8',
      );
      if (principal.kind === 'token') headers.set('origin', origin);
    }
    return headers;
  };
  const internal = async (principal, path, payload, timeoutMs = 20000) => {
    const headers = verifiedHeaders(principal, {
      'content-type': 'application/json',
      origin,
    });
    const r = await fetch(`http://127.0.0.1:${upstreamPort}${path}`, {
      method: payload ? 'POST' : 'GET',
      headers,
      body: payload ? JSON.stringify(payload) : undefined,
      redirect: 'manual',
      signal: AbortSignal.timeout(timeoutMs),
    });
    const result = await r.json();
    if (!r.ok)
      throw Object.assign(new Error(result.error || 'Operation unavailable.'), {
        status: r.status,
      });
    return result;
  };
  // The public MCP tools (list_public_coops, get_public_coop) read the public
  // co-op list from this same service. A container cannot always reach its own
  // public address (on 12 December production timed out connecting to it), so
  // that one public read goes straight to the app. Invariants: only GET
  // /api/network on this origin; no principal, cookie or authorization header is
  // forwarded; redirects are refused; the caller's timeout signal is kept.
  const publicFetch = async (input, init = {}) => {
    const url = new URL(String(input));
    if (url.origin !== base.origin || url.pathname !== '/api/network')
      throw new Error('Public discovery reads only the public co-op list.');
    return fetch(`http://127.0.0.1:${upstreamPort}/api/network${url.search}`, {
      method: 'GET',
      headers: verifiedHeaders(null, { accept: 'application/json' }),
      redirect: 'error',
      signal: init.signal ?? AbortSignal.timeout(10000),
    });
  };
  const networkClient = (req) =>
    clientKey(
      process.env.VERGE_TRUST_CADDY === '1'
        ? String(req.headers['x-real-ip'] || req.socket.remoteAddress)
        : req.socket.remoteAddress,
    );
  const mcp = createHttpHandler({
    origin,
    fetcher: publicFetch,
    stats: mcpStats,
    statsClient: networkClient,
    authenticate: (req) => auth.authenticate(req.headers),
    readWorkspace: (p, id) =>
      internal(p, `/api/workspaces?id=${encodeURIComponent(id)}`),
    listWorkspaces: (p) => internal(p, '/api/workspaces'),
    // internal() skips the gateway's request limits, so agent commands draw on the same
    // per-account command budget as the browser here.
    executeCommand: (p, id, input) => {
      if (
        !auth.rateLimit(`cmd:m:${p.id}`, 40, 60000) ||
        !auth.rateLimit(`cmd:h:${p.id}`, 400, 3600000)
      )
        throw Object.assign(
          new Error('You are making changes very quickly. Wait a few minutes.'),
          { status: 429 },
        );
      return internal(p, '/api/workspaces', { id, ...input });
    },
    // Woodland engine work waits for the analysis worker (up to its 25 s deadline) inside the
    // app. internal() skips the gateway's request limits, so agents get the same per-account
    // budgets as the browser here.
    analyzeWoodland: (p, id, input) => {
      if (!auth.rateLimit(`analysis:${p.id}`, 12, 10 * 60000))
        throw Object.assign(
          new Error('You have run many landscape analyses. Wait a few minutes.'),
          { status: 429 },
        );
      return internal(p, '/api/woodland-analysis', { id, ...input }, 29000);
    },
    previewWoodland: (p, id, input) => {
      if (!auth.rateLimit(`preview:${p.id}`, 30, 10 * 60000))
        throw Object.assign(
          new Error('You have checked many woodland plans. Wait a few minutes.'),
          { status: 429 },
        );
      return internal(p, '/api/woodland-preview', { id, ...input }, 29000);
    },
    woodland: woodlandEnabled(),
    // Agents from the MCP registry can try the public discovery and planning
    // tools without an account. VERGE_MCP_PUBLIC=0 turns this off.
    allowAnonymous: process.env.VERGE_MCP_PUBLIC !== '0',
    limitAnonymous: (req) => {
      const client = networkClient(req);
      return (
        auth.rateLimit(`mcp-anon:${client}`, 60, 60000) &&
        auth.rateLimit('mcp-anon:global', 600, 60000)
      );
    },
  });
  const server = http.createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'same-origin');
    const json = (status, data) => {
      res.writeHead(status, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
      });
      res.end(JSON.stringify(data));
    };
    const page = (status, options) => {
      res.writeHead(status, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'content-security-policy': `default-src 'none'; img-src ${base.origin}/brand/shared-canopy-logo-v1.png ${base.origin}/icons/; style-src 'unsafe-inline'; form-action 'self'${social ? ` ${(social.formActionOrigins ?? ['https://accounts.google.com', 'https://appleid.apple.com']).join(' ')}` : ''}${billing ? ` ${STRIPE_FORM_ORIGINS.join(' ')}` : ''}; base-uri 'none'; frame-ancestors 'none'`,
      });
      res.end(
        accountPage({
          ...options,
          providerPreview:
            socialPreview &&
            new URL(req.url, origin).searchParams.get('socialPreview') === '1',
          socialProviders:
            options.user ||
            !socialPreview ||
            new URL(req.url, origin).searchParams.get('socialPreview') === '1'
              ? (social?.available(options.user?.id) ?? [])
              : [],
          hasPassword: options.user ? auth.hasPassword(options.user.id) : true,
          pro: options.user && billing ? { ...billing.summary(options.user.id), guide: !!guide } : null,
        }),
      );
    };
    const redirect = (path) => {
      res.writeHead(303, { location: path, 'cache-control': 'no-store' });
      res.end();
    };
    try {
      if (req.headers.host !== base.host)
        return json(400, { error: 'Unrecognized host.' });
      const url = new URL(req.url, origin);
      if (url.origin !== origin)
        return json(400, { error: 'Invalid request URL.' });
      const unfinished = ['GET', 'HEAD'].includes(req.method) && signInReturn(url); // SR1
      if (unfinished) return redirect(unfinished);
      // The published gateway is behind Caddy on a private Docker network. Caddy
      // overwrites X-Real-IP. Direct deployments use the socket address.
      const client = clientKey(
        process.env.VERGE_TRUST_CADDY === '1'
          ? String(req.headers['x-real-ip'] || req.socket.remoteAddress)
          : req.socket.remoteAddress,
      );
      if (
        [
          '/updates',
          '/updates/',
          '/updates/confirm',
          '/api/updates/subscribe',
        ].includes(url.pathname)
      ) {
        res.setHeader('Referrer-Policy', 'no-referrer');
        if (!updates.enabled) return json(404, { error: 'Not found.' });
        if (
          url.pathname !== '/api/updates/subscribe' &&
          !auth.rateLimit(`request:${client}`, 1200, 60000)
        )
          return json(429, { error: 'Too many requests. Try again shortly.' });
        let body;
        if (!['GET', 'HEAD'].includes(req.method)) {
          try {
            body = await readBody(req, 4096);
          } catch {
            body = Buffer.from('{}');
          }
        }
        const request = new Request(url, {
          method: req.method,
          headers: {
            origin: String(req.headers.origin || ''),
            'content-type': String(req.headers['content-type'] || ''),
          },
          ...(body ? { body } : {}),
        });
        const result = await updates.handle(request, client);
        res.writeHead(result.status, Object.fromEntries(result.headers));
        res.end(Buffer.from(await result.arrayBuffer()));
        return;
      }
      // Build assets are immutable and cheap; counting them would let one
      // shared network (a sign-up night on one Wi-Fi) exhaust the page limit.
      const staticAsset =
        ['GET', 'HEAD'].includes(req.method) &&
        STATIC_ASSET_PATH.test(url.pathname);
      if (!staticAsset && !auth.rateLimit(`request:${client}`, 1200, 60000))
        return json(429, { error: 'Too many requests. Try again shortly.' });
      // Shared project pages need no account: answered here, never forwarded, no cookies.
      if (isSharePath(req.url, url.pathname))
        return await sharedProjects.handle(req, res);
      // Valley links need no account either: answered here, never forwarded, no cookies (VL5).
      if (valleyLinks && isLinkPath(url.pathname)) return valleyLinks.handle(req, res);
      // GS7: the sitemap of public co-ops, read from the records here, never forwarded.
      if (valleyLinks && url.pathname === SITEMAP_PATH) return valleyLinks.sitemap(req, res, origin);
      // SC4 (lib/step-counts.mjs): a step of the try or the short start adds one to its daily
      // count. Answered here before authentication, never forwarded, no cookie read or set.
      if (valleyLinks && url.pathname === STEP_PATH) return await valleyLinks.step(req, res);
      // VG5: a try of the woods sketch adds one to a daily count of its kind; nothing else is kept.
      if (valleyLinks) {
        const tryKind = funnelKey(req.method, url.pathname, url.search);
        if (tryKind) valleyLinks.count(tryKind);
      }
      const principal = auth.authenticate(req.headers);
      if (req.headers.authorization && !principal) {
        // #80: a stale or bad token at /mcp is refused here, before the MCP handler, so it is
        // counted here as an unauthorized error. Only the count; nothing about the request.
        if (mcpStats && url.pathname === '/mcp')
          mcpStats.record({ client, anonymous: false, error: true, errorKind: 'unauthorized' });
        return json(401, { error: 'Token expired, revoked or invalid.' });
      }
      if (url.pathname.startsWith('/auth/social/')) {
        if (!social)
          return json(404, { error: 'Social sign-in is not configured.' });
        return await social.handle({
          req,
          res,
          url,
          principal,
          readBody,
          page,
          json,
          redirect,
          cookie,
          client,
        });
      }
      // BP2: Stripe's own server calls this one address. It carries no cookie and no Origin; the
      // signature on the body is what is checked, so it is answered before the same-origin rule.
      if (billing && url.pathname === '/billing/stripe-webhook')
        return await billing.handle({ req, url, principal: null, readBody, json, redirect });
      const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      if (isWrite && req.headers.origin && req.headers.origin !== origin)
        return json(403, { error: 'Cross-origin requests are not allowed.' });
      if (
        isWrite &&
        url.pathname !== '/mcp' &&
        principal?.kind !== 'token' &&
        req.headers.origin !== origin
      )
        return json(403, { error: 'A same-origin request is required.' });
      if (url.pathname === '/healthz')
        return json(maintenanceHealthy() ? 200 : 503, {
          status: maintenanceHealthy() ? 'ok' : 'attention',
          service: 'vergecommon',
          version: SERVICE_VERSION,
          commit: buildCommit,
          ...(appleSecret ? { appleClientSecret: appleSecret.snapshot() } : {}),
        });
      // AL1 to AL3 (lib/app-links.mjs): which addresses the phone apps may open, read by the phones.
      const appLinks = linkFile(url.pathname, origin);
      if (appLinks) {
        if (!['GET', 'HEAD'].includes(req.method)) return json(405, { error: 'Use GET.' });
        return json(200, appLinks);
      }
      if (url.pathname === '/.well-known/mcp.json')
        return json(200, mcpDiscovery(origin));
      // The ChatGPT plugin directory checks that we own this domain by reading a public token
      // here. The value for vergecommon.com is public by design; a self-hosted service has none
      // unless its operator sets VERGE_OPENAI_APPS_CHALLENGE.
      if (url.pathname === '/.well-known/openai-apps-challenge') {
        const challenge = (
          process.env.VERGE_OPENAI_APPS_CHALLENGE ??
          (origin === 'https://vergecommon.com' ? PLUGIN_DIRECTORY_PROOF : '')
        ).trim();
        if (!challenge || !['GET', 'HEAD'].includes(req.method))
          return json(404, { error: 'Not found.' });
        res.writeHead(200, {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        });
        return res.end(req.method === 'HEAD' ? undefined : challenge);
      }
      if (url.pathname === '/mcp/stats' || url.pathname === '/mcp/stats/') {
        if (!mcpStats) return json(404, { error: 'Not found.' });
        if (!['GET', 'HEAD'].includes(req.method)) {
          res.setHeader('allow', 'GET, HEAD');
          return json(405, { error: 'Use GET.' });
        }
        return json(200, mcpStats.snapshot());
      }
      if (url.pathname === '/mcp') return await mcp(req, res);
      if (principal?.kind === 'token') {
        const scope =
          url.pathname === '/auth/native/logout'
            ? 'app:read'
            : isWrite
              ? 'app:write'
              : 'app:read';
        if (!principal.scopes.includes(scope))
          return json(403, {
            error: 'This token does not grant the required app permission.',
          });
      }
      if (
        ['/api/safety-reports', '/api/safety-reports/status'].includes(
          url.pathname,
        )
      ) {
        if (req.method !== 'POST')
          return json(405, { error: 'Use the private report form.' });
        if (!safety)
          return json(503, {
            error:
              'Reporting is unavailable. Contact justin@viridisconservation.com.',
          });
        if (
          req.headers.origin !== origin ||
          String(req.headers['content-type']).split(';')[0].trim() !==
            'application/json'
        )
          return json(403, { error: 'Submit this report from VergeCommon.' });
        const statusCheck = url.pathname.endsWith('/status');
        if (
          !auth.rateLimit(
            `safety:${statusCheck ? 'status' : 'submit'}:${client}`,
            statusCheck ? 60 : 10,
            15 * 60000,
          ) ||
          !auth.rateLimit('safety:global', 100, 60000)
        )
          return json(429, {
            error:
              'Too many report requests. Try again later or contact support.',
          });
        let input;
        // Four thousand UTF-16 characters can need 12 KB of UTF-8 before JSON
        // field overhead. Keep the body bounded without rejecting valid text.
        try {
          input = JSON.parse((await readBody(req, 20 * 1024)).toString());
        } catch (error) {
          if (error.status) throw error;
          return json(400, { error: 'Send a valid report.' });
        }
        if (!input || typeof input !== 'object' || Array.isArray(input))
          return json(400, { error: 'Send a valid report.' });
        const result = statusCheck
          ? safety.status(input)
          : safety.submit(input, principal);
        return json(statusCheck || result.repeated ? 200 : 201, result);
      }
      if (url.pathname.startsWith('/auth/native/')) {
        if (url.pathname === '/auth/native/me') {
          if (req.method !== 'GET')
            return json(405, {
              error: 'Use GET to check this device identity.',
            });
          if (principal?.kind !== 'token')
            return json(401, { error: 'Sign in with the app first.' });
          return json(200, {
            user: {
              id: principal.id,
              username: principal.username,
              displayName: principal.displayName,
              // The app asks for a password to delete an account only if there is one.
              hasPassword: auth.hasPassword(principal.id),
              providers: auth.identities(principal.id),
            },
          });
        }
        if (req.method !== 'POST')
          return json(405, { error: 'Method not allowed.' });
        if (
          req.headers.origin !== origin ||
          String(req.headers['content-type']).split(';')[0].trim() !==
            'application/json'
        )
          return json(403, {
            error: 'Use the VergeCommon app to submit this request.',
          });
        let data;
        try {
          data = JSON.parse((await readBody(req, 12000)).toString());
        } catch (error) {
          if (error.status) throw error;
          return json(400, { error: 'Send a valid JSON object.' });
        }
        if (!data || typeof data !== 'object' || Array.isArray(data))
          return json(400, { error: 'Send a valid JSON object.' });
        if (
          !auth.rateLimit(`auth:${client}`, 60, 15 * 60000) ||
          !auth.rateLimit('auth:global', 200, 60000)
        )
          return json(429, {
            error: 'Too many account attempts. Wait 15 minutes.',
          });
        const action = url.pathname.slice('/auth/native/'.length);
        if (
          !['register', 'login', 'recover', 'social', 'logout', 'delete'].includes(action)
        )
          return json(404, { error: 'Unknown account action.' });
        if (action === 'social') {
          if (!social)
            return json(404, { error: 'Google and Apple sign-in are not set up here.' });
          if (principal || req.headers.cookie)
            return json(400, { error: 'Sign out before starting a new app session.' });
          try {
            return json(200, await social.appSession(data));
          } catch (error) {
            return json(error.status || 400, { error: userMessage(error) });
          }
        }
        if (['register', 'login', 'recover'].includes(action)) {
          if (principal || req.headers.cookie)
            return json(400, {
              error: 'Sign out before starting a new app session.',
            });
          if (
            typeof data.username !== 'string' ||
            typeof data.password !== 'string'
          )
            return json(400, { error: 'Enter a username and password.' });
          if (
            !auth.rateLimit(
              `auth:user:${data.username.trim().toLowerCase()}:${client}`,
              12,
              15 * 60000,
            )
          )
            return json(429, {
              error: 'Too many sign-in attempts. Wait 15 minutes.',
            });
          if (action === 'register' && !termsAccepted(data.acceptTerms))
            return json(400, { error: TERMS_REQUIRED_MESSAGE });
          try {
            const result = await auth[action](data);
            if (action === 'register')
              auth.recordTerms(result.user.id, TERMS_VERSION);
            return json(
              action === 'register' ? 201 : 200,
              auth.nativeSession(result),
            );
          } catch (error) {
            return json(error.status || (action === 'register' ? 400 : 401), {
              error: userMessage(error),
            });
          }
        }
        if (principal?.kind !== 'token')
          return json(401, { error: 'Sign in with the app first.' });
        if (action === 'logout') {
          auth.revokeToken(principal.id, principal.tokenId);
          return json(200, { ok: true });
        }
        if (data.confirmation !== 'DELETE')
          return json(400, {
            error: 'Type DELETE to confirm account deletion.',
          });
        try {
          if (social && data.code !== undefined)
            await social.appDelete(principal.id, data, () => billing?.beforeAccountDeleted(principal.id)); // BP8
          else {
            await billing?.beforeAccountDeleted(principal.id); // BP8
            await auth.closeAccount(principal.id, data.password);
          }
          return json(200, { ok: true, deleted: true });
        } catch (error) {
          return json(error.status || 400, { error: userMessage(error) });
        }
      }
      if (
        /^\/(?:signin-with-chatgpt|signout-with-chatgpt|callback)\/?$/.test(
          url.pathname,
        )
      )
        return redirect(
          '/account?returnTo=' +
            encodeURIComponent(safeReturn(url.searchParams.get('return_to'))),
        );
      if (
        url.pathname.startsWith('/account') ||
        url.pathname.startsWith('/auth/')
      ) {
        if (principal?.kind === 'token')
          return json(403, {
            error: 'Use browser sign-in to manage your account.',
          });
        // The web router adds trailing slashes to links. Account pages belong
        // to this gateway, so normalize their GET/HEAD URLs before dispatch.
        if (
          ['/account/', '/account/export/'].includes(url.pathname) &&
          ['GET', 'HEAD'].includes(req.method)
        )
          return redirect(url.pathname.slice(0, -1) + url.search);
        if (url.pathname === '/account/export' && req.method === 'GET') {
          if (!principal) return json(401, { error: 'Sign in first.' });
          const list = await internal(principal, '/api/workspaces');
          const workspaces = [];
          for (const w of list.workspaces) {
            try {
              workspaces.push(
                await internal(
                  principal,
                  `/api/workspaces?id=${encodeURIComponent(w.id)}`,
                ),
              );
            } catch {
              /* Non-active membership has no private export. */
            }
          }
          res.setHeader(
            'content-disposition',
            'attachment; filename="vergecommon-account.json"',
          );
          return json(200, {
            user: {
              id: principal.id,
              username: principal.username,
              displayName: principal.displayName,
            },
            workspaces,
            operatorReports: safety ? safety.export(principal.id) : [],
          });
        }
        if (url.pathname === '/account' && ['GET', 'HEAD'].includes(req.method))
          return page(200, {
            user: principal,
            tokens: principal ? auth.tokens(principal.id) : [],
            mode: url.searchParams.get('mode'),
            returnTo: safeReturn(url.searchParams.get('returnTo')),
            message: signInNote(url.searchParams.get('signin')), // SR2
          });
        if (req.method !== 'POST')
          return json(405, { error: 'Method not allowed.' });
        if (
          req.headers.origin !== origin ||
          !String(req.headers['content-type']).startsWith(
            'application/x-www-form-urlencoded',
          )
        )
          return json(403, { error: 'Submit this form from VergeCommon.' });
        const data = Object.fromEntries(
          new URLSearchParams((await readBody(req, 12000)).toString()),
        );
        if (
          !auth.rateLimit(`auth:${client}`, 60, 15 * 60000) ||
          !auth.rateLimit(`auth:global`, 200, 60000)
        )
          return json(429, {
            error: 'Too many account attempts. Wait 15 minutes.',
          });
        if (
          data.username &&
          !auth.rateLimit(
            `auth:user:${data.username.trim().toLowerCase()}:${client}`,
            12,
            15 * 60000,
          )
        )
          return json(429, {
            error: 'Too many sign-in attempts. Wait 15 minutes.',
          });
        const action = url.pathname.slice(6);
        const recoveryCode = '';
        let token = '',
          message = '';
        try {
          if (action === 'register') {
            if (!termsAccepted(data.acceptTerms))
              throw Object.assign(new Error(TERMS_REQUIRED_MESSAGE), {
                status: 400,
              });
            const result = await auth.register(data);
            auth.recordTerms(result.user.id, TERMS_VERSION);
            res.setHeader('set-cookie', cookie(result.session));
            return page(201, {
              user: result.user,
              recoveryCode: result.recoveryCode,
              returnTo: safeReturn(data.returnTo),
            });
          }
          if (action === 'login') {
            const result = await auth.login(data);
            res.setHeader('set-cookie', cookie(result.session));
            return redirect(safeReturn(data.returnTo));
          }
          if (action === 'recover') {
            const result = await auth.recover(data);
            res.setHeader('set-cookie', cookie(result.session));
            const p = auth.authenticate({
              cookie: `vc_session=${result.session}`,
            });
            return page(200, {
              user: p,
              recoveryCode: result.recoveryCode,
              returnTo: safeReturn(data.returnTo),
            });
          }
          if (!principal) return json(401, { error: 'Sign in first.' });
          if (action === 'logout') {
            auth.logout(req.headers);
            res.setHeader('set-cookie', cookie(''));
            return redirect('/account');
          }
          if (action === 'token') {
            token = auth.createToken(principal.id, data.label, data.scope);
            message = 'Token created.';
          } else if (action === 'revoke') {
            auth.revokeToken(principal.id, data.id);
            message = 'Token revoked.';
          } else if (action === 'password') {
            const s = await auth.changePassword(
              principal.id,
              data.currentPassword,
              data.newPassword,
            );
            res.setHeader('set-cookie', cookie(s));
            message =
              'Password changed. Other sessions and device tokens were revoked.';
          } else if (action === 'close') {
            if (data.confirmation !== 'DELETE')
              throw new Error('Type DELETE to confirm.');
            await billing?.beforeAccountDeleted(principal.id);              // BP8
            await auth.closeAccount(principal.id, data.password);
            res.setHeader('set-cookie', cookie(''));
            return page(200, {
              message:
                'Account deleted. Your access and authored personal content have been removed. Shared governance and numeric records may remain with identity fields removed.',
            });
          } else return json(404, { error: 'Unknown account action.' });
          return page(200, {
            user: principal,
            tokens: auth.tokens(principal.id),
            message,
            recoveryCode,
            token,
          });
        } catch (e) {
          return page(e.status || 400, {
            user: principal,
            tokens: principal ? auth.tokens(principal.id) : [],
            message: userMessage(e),
            mode: ['register', 'recover'].includes(action) ? action : 'login',
            returnTo: safeReturn(data.returnTo),
          });
        }
      }
      if (billing && url.pathname.startsWith('/billing/'))
        return await billing.handle({ req, url, principal, readBody, json, redirect });
      // AD1, AD2 (address-search.mjs): it writes nothing and is limited per visitor.
      if (url.pathname === ADDRESS_PATH)
        return addresses ? await handleAddress({ req, search: addresses, client, readBody, json, rateLimit: auth.rateLimit }) : json(404, { error: 'Not found.' });
      if (url.pathname === SEA_PATH && req.method === 'GET') {
        const way = await toTheSea?.find(url.searchParams.get('slug'));
        return way ? json(200, way) : json(404, { error: 'We do not know where this water goes yet.' });
      }
      if (url.pathname === VALLEY_GUIDE_PATH)
        return valleyGuide ? await valleyGuide.handle({ req, principal, readBody, json }) : json(404, { error: 'Not found.' });
      // What Pro adds beyond scored plans: the design guide (GD1-GD10) and plan documents
      // (PD1-PD7). None of it exists while billing is off.
      if (billing && url.pathname.startsWith('/pro/')) {
        const member = principal && principal.kind !== 'token' ? principal : null;
        // The app answers with { state, version, role }; `state` is this member's own view.
        const memberView = async (p, coopId) => (await internal(p, `/api/workspaces?id=${encodeURIComponent(coopId)}`)).state;
        if (url.pathname === '/pro/status' && req.method === 'GET') {
          if (!member) return json(401, { error: 'Sign in first.' });
          return json(200, { pro: billing.isPro(member.id), documents: true, guide: guide ? guide.status(member.id) : null });
        }
        if (guide && (url.pathname === '/pro/guide' || url.pathname === '/pro/guide/consent'))
          return await guide.handle({ req, url, principal, readBody, json, memberView });
        if (url.pathname === '/pro/plan-document' && req.method === 'GET') {
          const html = (status, text) => {
            res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'content-security-policy': DOCUMENT_POLICY, 'x-robots-tag': 'noindex' });   // PD6
            res.end(text);
          };
          if (!member) return redirect('/account');                                   // PD1
          if (!billing.isPro(member.id)) return html(402, proNeededPage());           // PD2
          const coopId = url.searchParams.get('coop') ?? '';
          const designId = url.searchParams.get('design') ?? '';
          let found = null;
          if (/^[A-Za-z0-9_-]{1,80}$/.test(coopId) && /^[A-Za-z0-9_-]{1,80}$/.test(designId)) {
            try {
              found = findPlan(await memberView(member, coopId), designId);
            } catch {
              found = null;
            }
          }
          if (!found) return json(404, { error: 'That plan is not one you can see.' });
          return html(200, planDocument({ ...found, printed: new Date().toISOString().slice(0, 10) }));
        }
        return json(404, { error: 'Not found.' });
      }
      const isApi = url.pathname.startsWith('/api/');
      const isUpload = isWrite && url.pathname.startsWith('/api/files');
      // Refuse anonymous API writes before buffering any request body.
      // IM2, IM5: the corridor map an invitation carries is read before joining, so it is the one
      // API request a signed-out visitor may post. It writes nothing and is limited per visitor.
      const isInvitationMap =
        req.method === 'POST' && url.pathname === '/api/invitation-map';
      if (isInvitationMap && !auth.rateLimit(`invmap:${client}`, 30, 10 * 60000))
        return json(429, { error: 'Too many requests. Try again shortly.' });
      if (isWrite && isApi && !principal && !isInvitationMap)
        return json(401, { error: 'Sign in first.' });
      if (isWrite && isApi && !isUpload && !isInvitationMap) {
        if (
          !auth.rateLimit(`cmd:m:${principal.id}`, 40, 60000) ||
          !auth.rateLimit(`cmd:h:${principal.id}`, 400, 3600000)
        )
          return json(429, {
            error: 'You are making changes very quickly. Wait a few minutes.',
          });
        // Each spine analysis or plan preview can hold the analysis worker for seconds.
        if (
          url.pathname === '/api/woodland-analysis' &&
          !auth.rateLimit(`analysis:${principal.id}`, 12, 10 * 60000)
        )
          return json(429, {
            error:
              'You have run many landscape analyses. Wait a few minutes and try again.',
          });
        if (
          url.pathname === '/api/woodland-preview' &&
          !auth.rateLimit(`preview:${principal.id}`, 30, 10 * 60000)
        )
          return json(429, {
            error:
              'You have checked many woodland plans. Wait a few minutes and try again.',
          });
      }
      if (['/api/push', '/api/push/test'].includes(url.pathname)) {
        if (!push)
          return json(503, {
            error: 'Browser reminders are unavailable on this host.',
          });
        return await push.handle({ req, url, principal, readBody, json });
      }
      if (isUpload && req.method === 'POST') {
        if (!auth.rateLimit(`upload:${principal.id}`, 30, 10 * 60000))
          return json(429, {
            error: 'Upload limit reached. Try again in a few minutes.',
          });
        if (activeUploads >= UPLOAD_CONCURRENCY)
          return json(503, {
            error: 'Uploads are busy. Try again in a moment.',
          });
        if ((await freeDiskBytes()) < UPLOAD_DISK_FLOOR_BYTES)
          return json(507, {
            error: 'Uploads are temporarily unavailable. Contact support.',
          });
      }
      if (isUpload && req.method === 'POST') activeUploads += 1;
      let body;
      try {
        body = isWrite
          ? await readBody(
              req,
              isUpload
                ? 5 * 1024 * 1024
                : // Saving corridor layers carries map geometry; the route itself holds every
                  // other command to 100 KB (server/workspaces.ts).
                  url.pathname === '/api/workspaces'
                  ? 900000
                  : 100000,
            )
          : undefined;
      } finally {
        if (isUpload && req.method === 'POST') activeUploads -= 1;
      }
      // BP5: a scored plan is checked against the member's allowance before the app sees it.
      let planLayouts = 0;
      if (billing && principal && req.method === 'POST' && url.pathname === '/api/field-design') {
        const asked = planRequest(body);
        if (asked) {
          const allowed = billing.mayPlan(principal.id, asked.layouts);
          if (!allowed.ok) return json(allowed.status, { error: allowed.error, ...(allowed.pro ? { pro: allowed.pro } : {}) });
          planLayouts = asked.layouts;
        }
      }
      // PC1-PC6: a signed-out visitor's public page comes from a short-lived cache.
      const cacheKey = pageCache?.key({
        method: req.method,
        pathname: url.pathname,
        search: url.search,
        headers: req.headers,
        signedIn: !!principal,
      });
      if (cacheKey) {
        const { entry, from } = await pageCache.answer(cacheKey, async () =>
          entryFromResponse(
            await fetch(`http://127.0.0.1:${upstreamPort}${url.pathname}`, {
              method: 'GET',
              // Rendered for every visitor, so nothing of this visitor's request is passed on
              // but the language the page is kept under.
              headers: verifiedHeaders(null, {
                accept: 'text/html',
                'accept-language': cacheKey.split('|')[1],
              }),
              redirect: 'manual',
              signal: AbortSignal.timeout(30000),
            }),
          ),
        );
        for (const [key, value] of entry.headers) res.setHeader(key, value);
        res.setHeader('x-vergecommon-page', from);
        applyPagePolicy(res);
        res.statusCode = entry.status;
        return res.end(entry.body);
      }
      const upstream = await fetch(
        `http://127.0.0.1:${upstreamPort}${url.pathname}${url.search}`,
        {
          method: req.method,
          headers: verifiedHeaders(principal, req.headers),
          body,
          redirect: 'manual',
          signal: AbortSignal.timeout(30000),
        },
      );
      for (const [key, value] of upstream.headers)
        if (
          ![
            'connection',
            'transfer-encoding',
            'content-encoding',
            'content-length',
            'set-cookie',
          ].includes(key)
        )
          res.setHeader(key, value);
      if (principal || url.pathname.startsWith('/api/'))
        // A valley plan is the same for everyone and its address carries its version (VP4, lib/valley-plan.mjs).
        res.setHeader('cache-control', ['/api/valley/plan', '/api/valley/around'].includes(url.pathname) && upstream.status === 200 ? 'private, max-age=86400' : 'private, no-store');
      if (planLayouts && upstream.status >= 200 && upstream.status < 300)
        billing.planAccepted(principal.id, planLayouts);
      applyPagePolicy(res);
      res.statusCode = upstream.status;
      if (upstream.body && req.method !== 'HEAD') {
        const stream = Readable.fromWeb(upstream.body);
        stream.on('error', () => res.destroy());
        res.on('close', () => stream.destroy());
        stream.pipe(res);
      } else res.end();
    } catch (e) {
      console.error('Request failed', e.name, e.status || 500);
      if (!res.headersSent)
        json(e.status || 500, {
          error: e.status
            ? e.message
            : 'The service could not complete this request.',
        });
      else res.end();
    }
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 10000;
  server.maxHeadersCount = 80;
  return { server, host };
}
export async function start() {
  process.umask(0o077);
  const origin = process.env.VERGE_ORIGIN || 'http://127.0.0.1:3100';
  process.env.VINEXT_TRUST_PROXY = '1';
  process.env.VINEXT_TRUSTED_HOSTS = new URL(origin).host;
  const db = getDatabase();
  const ledgerDirectory = resolve(dataDir, 'deletion-ledger');
  const store = objectStore();
  let social = null;
  const auth = createAuth(db, Date.now, {
    eraseAccountData: (id, now) =>
      eraseAccountData(db, id, now, { ledgerDirectory }),
    abortAccountDeletion: (id) => abortErasureIntent(ledgerDirectory, id),
    afterAccountDeletion: async (id) => {
      try {
        commitErasureIntent(ledgerDirectory, id);
        await drainErasureFiles(db, store);
        if (
          !social &&
          db.prepare('SELECT id FROM social_revocations LIMIT 1').get()
        )
          throw new Error('Provider configuration required for revocation');
        await social?.drainRevocations();
        const checkpoint = db.prepare('PRAGMA wal_checkpoint(TRUNCATE)').get();
        if (checkpoint.busy) throw new Error('Deletion checkpoint is busy');
      } catch {
        throw Object.assign(
          new Error(
            'Your account access has been removed. Private-file or provider authorization cleanup needs operator attention and will retry on restart. Contact justin@viridisconservation.com.',
          ),
          { status: 503 },
        );
      }
    },
  });
  social = await createSocialAuth({ db, auth, origin });
  // Keeps Supabase's saved Apple client secret valid without manual rotation.
  const appleRenewal = appleRenewalSettings();
  const appleSecret = appleRenewal
    ? createAppleSecretRenewal({ settings: appleRenewal })
    : null;
  const stopAppleRenewal = appleSecret?.start();
  const safety = createSafety(db);
  const push = createPush(db, { origin });
  const billing = createBilling(db, { config: billingConfig(), origin });
  const valleyLinks = createValleyLinks(db);
  const guide = createGuide(db, { config: guideConfig(), billing, origin });
  const valleyGuide = createValleyGuide(db, { config: guideConfig() });
  // Recovery must reconcile committed deletions before any request can reach
  // the app, including after restoring an older database beside a newer ledger.
  recoverErasureIntents(db, ledgerDirectory);
  replayErasureLedger(db, { ledgerDirectory });
  await drainErasureFiles(db, store);
  if (!social && db.prepare('SELECT id FROM social_revocations LIMIT 1').get())
    throw new Error(
      'Configure social providers to finish pending authorization revocations before reopening.',
    );
  await social?.drainRevocations();
  await cleanupExpiredUploads(d1Adapter(db), store);
  await reconcileEvidence(db);
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  let maintenanceFailed = false;
  let maintenanceBusy = false;
  const upkeep = setInterval(
    () => {
      if (maintenanceBusy) return;
      maintenanceBusy = true;
      void cleanupExpiredUploads(d1Adapter(db), store)
        .then(() => social?.drainRevocations())
        .then(() => {
          maintenanceFailed = false;
        })
        .catch(() => {
          maintenanceFailed = true;
          console.error('Evidence maintenance needs operator attention');
        })
        .finally(() => {
          maintenanceBusy = false;
        });
    },
    60 * 60 * 1000,
  );
  upkeep.unref();
  let pushBusy = false;
  const pushTimer = setInterval(() => {
    if (pushBusy) return;
    pushBusy = true;
    void push
      .tick()
      .catch(() => console.error('Browser reminders need operator attention'))
      .finally(() => {
        pushBusy = false;
      });
  }, 60000);
  pushTimer.unref();
  // WS7: spine analyses run in a worker thread, registered for the app in this process.
  const analysis = woodlandEnabled()
    ? registerWoodlandAnalysis(
        createWoodlandAnalysisPool({
          timeoutMs: deadlineMs(process.env.VERGE_WOODLAND_ANALYSIS_TIMEOUT_MS),
        }),
      )
    : null;
  const free = async (bytes) => { const s = await statfs(dataDir); return Number(s.bavail) * Number(s.bsize) > bytes; };
  await readWorldTowns(plansRoot(dataDir));   // WM7
  // VD1 (valley-drawing.mjs): living valleys are drawn in a worker of their own.
  const drawings = registerValleyDrawing(createValleyDrawing({ root: plansRoot(dataDir), room: () => free(4e9) }));
  // AV1 (valley-ahead.mjs): a co-op that names its town has its valley drawn without asking.
  if (process.env.VERGE_VALLEYS_AHEAD !== '0') drawAhead({
      db, drawings, plans: planStore(plansRoot(dataDir)),
      // AV5: every town, only where the host asked for it, and only while 6 GB of disk are free
      towns: process.env.VERGE_VALLEYS_AHEAD === 'all' ? TOWNS.map(({ label }) => valleyPlaceOf({ region: label }).place) : [],
      room: () => free(6e9),
    });
  // AG1 (landscape-around.mjs): roads, woods, conserved land and sightings, gathered beside each plan. VERGE_AROUND=0 turns it off.
  if (process.env.VERGE_AROUND !== '0') gatherAhead(registerAround(createAround({ root: plansRoot(dataDir), plans: planStore(plansRoot(dataDir), { most: 2 }), room: () => free(4e9) })));
  const { startProdServer } = await import('vinext/server/prod-server');
  const internal = await startProdServer({
    port: 0,
    host: '127.0.0.1',
    outDir: 'dist',
    silent: true,
  });
  const mcpStats = mcpStatsFromEnv({ dataDir });
  const { server } = createGateway({
    valleyLinks,
    origin,
    upstreamPort: internal.port,
    mcpStats,
    appleSecret,
    auth,
    safety,
    social,
    push,
    billing,
    guide,
    valleyGuide,
    toTheSea: createToTheSea({ root: plansRoot(dataDir), plans: planStore(plansRoot(dataDir), { most: 2 }), ready: readyLandscapes(plansRoot(dataDir)) }),
    addresses: createAddressSearch({ ready: readyLandscapes(plansRoot(dataDir)) }),
    socialPreview: process.env.VERGE_SOCIAL_PREVIEW === '1',
    maintenanceHealthy: () => !maintenanceFailed,
    freeDiskBytes: async () => {
      try {
        const stats = await statfs(dataDir);
        return Number(stats.bavail) * Number(stats.bsize);
      } catch {
        return Number.POSITIVE_INFINITY;
      }
    },
  });
  await new Promise((resolve) =>
    server.listen(
      Number(process.env.PORT || 3100),
      process.env.VERGE_BIND || '127.0.0.1',
      resolve,
    ),
  );
  console.log(`VergeCommon ready at ${origin}`);
  const close = () => {
    clearInterval(upkeep);
    clearInterval(pushTimer);
    stopAppleRenewal?.();
    void analysis?.close();
    mcpStats?.close();
    server.close();
    internal.server.close();
  };
  process.on('SIGTERM', close);
  process.on('SIGINT', close);
  return { server, internal: internal.server };
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await start();
