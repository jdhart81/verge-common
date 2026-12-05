// Client for the design service that runs Contour Alley Designer (docs/FIELD_DESIGN.md).
// Server side only: the token never reaches a browser or a phone. Invariants:
//  DH1 the service address is HTTPS, or a loopback or private-network name the operator set;
//  DH2 the bearer token goes only to that address and never appears in an error;
//  DH3 every call has a time limit and a response size limit;
//  DH4 an answer the service gives with an error status becomes a DesignHostError with the service's
//      own message and invariant, so the app can show why a layout was refused.
const LIMIT_BYTES = 6_000_000;
const TIMEOUT_MS = { preview: 20_000, default: 30_000 };

export class DesignHostError extends Error {
  constructor(message, { status = 0, invariant = null, retryAfterS = null } = {}) {
    super(message);
    this.name = 'DesignHostError';
    this.status = status;
    this.invariant = invariant;
    this.retryAfterS = retryAfterS;
  }
}

export function checkAddress(value) {
  let url;
  try { url = new URL(value); } catch { throw new DesignHostError('the design service address is not a URL'); }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) || url.hostname.endsWith('.internal') || url.hostname.endsWith('.localhost');
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local)) throw new DesignHostError('the design service address must be HTTPS (DH1)');
  if (url.username || url.password || url.search || url.hash) throw new DesignHostError('the design service address must not carry credentials or a query (DH1)');
  return url.href.replace(/\/+$/, '');
}

export function designHost({ address, token, fetch: fetcher = globalThis.fetch }) {
  const base = checkAddress(address);
  if (typeof token !== 'string' || token.length < 24) throw new DesignHostError('the design service token must be at least 24 characters (DH2)');

  async function call(method, path, body, kind = 'default') {
    let response;
    try {
      response = await fetcher(base + path, {
        method,
        redirect: 'error',                                                   // DH2: a redirect would forward the token
        signal: AbortSignal.timeout(TIMEOUT_MS[kind] ?? TIMEOUT_MS.default), // DH3
        headers: { authorization: `Bearer ${token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (error) {
      throw new DesignHostError(error?.name === 'TimeoutError' ? 'the design service did not answer in time (DH3)' : 'the design service could not be reached');
    }
    const text = await response.text();
    if (text.length > LIMIT_BYTES) throw new DesignHostError('the design service sent too much (DH3)', { status: response.status });
    const html = (response.headers.get('content-type') ?? '').startsWith('text/html');
    if (response.ok && html) return text;
    let data;
    try { data = JSON.parse(text); } catch { throw new DesignHostError('the design service did not answer with JSON', { status: response.status }); }
    if (!response.ok) {                                                      // DH4
      const message = typeof data?.error === 'string' ? data.error.slice(0, 500) : `design service error ${response.status}`;
      throw new DesignHostError(message.replaceAll(token, '[token]'), { status: response.status, invariant: data?.invariant ?? null, retryAfterS: data?.retry_after_s ?? null });
    }
    return data;
  }

  const id = (value, pattern) => { if (!pattern.test(value ?? '')) throw new DesignHostError('malformed id'); return value; };
  const JOB = /^job-[0-9a-f]{24}$/;
  return {
    health: () => call('GET', '/healthz'),
    addSite: (bundle) => call('POST', '/v1/sites', bundle),
    preview: (siteId, layout) => call('POST', '/v1/preview', { site_id: siteId, layout }, 'preview'),
    submit: (request) => call('POST', '/v1/jobs', request),
    status: async (jobId) => call('GET', `/v1/jobs/${id(jobId, JOB)}`),
    receipt: async (jobId) => call('GET', `/v1/jobs/${id(jobId, JOB)}/receipt`),
    options: async (siteId) => call('GET', `/v1/sites/${id(siteId, /^site-[0-9a-f]{24}$/)}/options`),
    startSiteBuild: (request) => call('POST', '/v1/site-builds', request),
    siteBuild: async (buildId) => call('GET', `/v1/site-builds/${id(buildId, /^build-[0-9a-f]{24}$/)}`),
    report: async (jobId, layoutId) => call('GET', `/v1/jobs/${id(jobId, JOB)}/layouts/${id(layoutId, /^[a-z0-9][a-z0-9._-]{0,63}$/)}/report`),
  };
}
