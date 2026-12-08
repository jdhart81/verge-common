// A short-lived cache of the public pages, so a surge of visitors from a shared link does not
// render the same page thousands of times. Measured on the hosted server: the home page costs
// about 45 ms of one processor to render, so one processor serves about 22 home views a second;
// from this cache it is a memory copy.
// Invariants (tests in tests/public-page-cache.test.mjs):
//  PC1 only a GET, by a signed-out visitor, for one of the listed public pages with no query
//      string, asking for the page itself (not a router fetch) is answered from the cache. A
//      signed-in request is never read from it and never written to it;
//  PC2 only a complete 200 HTML answer that sets no cookie is kept, for at most the time to
//      live, within a fixed number of entries and bytes;
//  PC3 what is served is the renderer's answer unchanged: same status, same headers, same
//      bytes, plus one header saying it came from the cache;
//  PC4 visitors arriving together for a page that is not cached wait for one render, not one
//      each;
//  PC5 a page that differs by language is kept once per language;
//  PC6 VERGE_PAGE_CACHE=0 turns it off, and a render that fails is passed on, never kept.
import { resolveHomeLocale } from '../lib/i18n/locale.mjs';

export const PUBLIC_PAGES = Object.freeze(['/', '/network/', '/woodland/', '/privacy/', '/terms/', '/support/', '/support-project/', '/demo/', '/try/']);
export const PAGE_CACHE_DEFAULTS = Object.freeze({ ttlMs: 30_000, maxEntries: 32, maxBytes: 2_000_000 });
// A request carrying any of these asks the router for a fragment, not the page.
const ROUTER_HEADERS = ['rsc', 'next-router-state-tree', 'next-router-prefetch', 'next-router-segment-prefetch', 'next-url', 'x-vinext-interception-context', 'x-vinext-interception-id', 'x-vinext-mounted-slots', 'x-vinext-rsc-render-mode', 'x-vinext-rsc-state-fingerprint'];
const DROPPED = new Set(['connection', 'transfer-encoding', 'content-encoding', 'content-length', 'set-cookie']);

export function createPageCache({ ttlMs = PAGE_CACHE_DEFAULTS.ttlMs, maxEntries = PAGE_CACHE_DEFAULTS.maxEntries, maxBytes = PAGE_CACHE_DEFAULTS.maxBytes, now = Date.now, enabled = true } = {}) {
  const kept = new Map();      // key -> { at, entry }
  const rendering = new Map(); // key -> promise
  const stats = { hits: 0, misses: 0, shared: 0, skipped: 0 };

  /** PC1, PC5: the cache key for this request, or null when it must go straight to the renderer. */
  function key({ method, pathname, search, headers, signedIn }) {
    if (!enabled || signedIn || method !== 'GET' || search || !PUBLIC_PAGES.includes(pathname)) return null;
    if (ROUTER_HEADERS.some((name) => headers[name] !== undefined)) return null;
    return `${pathname}|${resolveHomeLocale(headers['accept-language'])}`;
  }

  /** PC2: whether an answer may be kept. */
  function keepable(entry) {
    return (
      entry.status === 200 &&
      !entry.setsCookie &&
      /^text\/html\b/i.test(entry.headers.find(([name]) => name === 'content-type')?.[1] ?? '') &&
      entry.body.length > 0 &&
      entry.body.length <= maxBytes
    );
  }

  /**
   * PC3, PC4: the answer for `cacheKey`. `render` asks the renderer and returns
   * { status, headers: [[name, value]], body: Buffer, setsCookie }.
   * Returns { entry, from: 'cache' | 'shared' | 'render' }.
   */
  async function answer(cacheKey, render) {
    const held = kept.get(cacheKey);
    if (held && now() - held.at < ttlMs) {
      stats.hits++;
      return { entry: held.entry, from: 'cache' };
    }
    const underway = rendering.get(cacheKey);
    if (underway) {
      stats.shared++;
      return { entry: await underway, from: 'shared' };
    }
    stats.misses++;
    const work = (async () => {
      const entry = await render();
      if (keepable(entry)) {
        kept.delete(cacheKey);
        while (kept.size >= maxEntries) kept.delete(kept.keys().next().value);
        kept.set(cacheKey, { at: now(), entry });
      } else {
        kept.delete(cacheKey);
        stats.skipped++;
      }
      return entry;
    })();
    rendering.set(cacheKey, work);
    try {
      return { entry: await work, from: 'render' };
    } finally {
      rendering.delete(cacheKey);
    }
  }

  return { key, answer, stats: () => ({ ...stats, entries: kept.size }), clear: () => kept.clear() };
}

/** Reads a renderer answer (a fetch Response) into the shape the cache keeps. */
export async function entryFromResponse(response) {
  const headers = [];
  let setsCookie = false;
  for (const [name, value] of response.headers) {
    if (name === 'set-cookie') setsCookie = true;
    if (!DROPPED.has(name)) headers.push([name, value]);
  }
  return { status: response.status, headers, body: Buffer.from(await response.arrayBuffer()), setsCookie };
}

export const pageCacheFromEnv = (env = process.env) => createPageCache({ enabled: env.VERGE_PAGE_CACHE !== '0' });
