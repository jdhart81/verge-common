// Design and Manage Pro: who has paid, and what a member may ask of the planning line.
// Payment is taken by Stripe on Stripe's own pages; this module never sees a card. It is off, and
// changes nothing anywhere, unless all three Stripe settings are present. Invariants (tests in
// tests/billing.test.mjs):
//  BP1 off unless VERGE_STRIPE_SECRET_KEY_FILE, VERGE_STRIPE_WEBHOOK_SECRET_FILE and
//      VERGE_STRIPE_PRICE_ID are all set and both files hold a secret. Off means no routes, no
//      limit on a first plan, and no word about Pro on any screen;
//  BP2 a member becomes Pro only through a Stripe event whose signature checks out: HMAC-SHA256
//      of "timestamp.body" under the webhook secret, compared in constant time, with a timestamp
//      no more than five minutes from now. Anything else is answered 400 and changes nothing;
//  BP3 an event is applied once. A repeat is answered 200 and changes nothing, and an event older
//      than the last one applied for that member does not turn their state back;
//  BP4 a member is Pro while their subscription's status is active or trialing and its paid
//      period has not ended;
//  BP5 every member's first scored plan is free. After it, a Pro member may start scored plans
//      of up to PRO_LAYOUTS_PER_MONTH layouts in a calendar month (UTC), and a member who is not
//      Pro is refused in plain words. A plan is counted only once the app has accepted it;
//  BP6 checkout and the subscription page are started only by a signed-in member's own
//      same-origin request, and the member is sent only to an address on stripe.com;
//  BP7 the Stripe secret is read from a file, sent only to api.stripe.com, and never logged or
//      shown; a member is never shown Stripe's own error text;
//  BP8 an account with a live subscription is not deleted until the subscription is cancelled at
//      Stripe, so nobody is charged for an account that no longer exists.
import { createHmac, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

export const PRO_LAYOUTS_PER_MONTH = 10;
export const SIGNATURE_TOLERANCE_S = 300;
export const PRO_NAME = 'Design and Manage Pro';
export const NEEDS_PRO = `Your first scored plan was free. More scored plans are part of ${PRO_NAME}. Sketches stay free and are not limited.`;
export const MONTH_USED = `You have used this month's ${PRO_LAYOUTS_PER_MONTH} scored layouts in ${PRO_NAME}. They start again on the first of next month. Sketches are not limited.`;
export const CANCEL_FIRST = 'You have a paid subscription. We could not cancel it just now, so your account was not deleted. Open “Manage subscription”, cancel it there, then delete your account.';
const STRIPE_API = 'https://api.stripe.com';
const LIVE = new Set(['active', 'trialing']);

/** BP1: the settings, or null when billing is off. */
export function billingConfig(env = process.env, read = (file) => readFileSync(file, 'utf8')) {
  const priceId = String(env.VERGE_STRIPE_PRICE_ID ?? '').trim();
  if (!/^price_[A-Za-z0-9]{8,}$/.test(priceId) || !env.VERGE_STRIPE_SECRET_KEY_FILE || !env.VERGE_STRIPE_WEBHOOK_SECRET_FILE) return null;
  try {
    const secretKey = read(env.VERGE_STRIPE_SECRET_KEY_FILE).trim();
    const webhookSecret = read(env.VERGE_STRIPE_WEBHOOK_SECRET_FILE).trim();
    if (!/^(sk|rk)_(live|test)_[A-Za-z0-9]{16,}$/.test(secretKey) || !/^whsec_[A-Za-z0-9+/=_-]{16,}$/.test(webhookSecret)) return null;
    return { priceId, secretKey, webhookSecret };
  } catch {
    return null;
  }
}

/** BP2: is this body signed by Stripe under `secret`, recently? `header` is Stripe-Signature. */
export function verifiedEvent(rawBody, header, secret, nowS) {
  const parts = String(header ?? '').split(',').map((part) => part.trim().split('='));
  const t = Number(parts.find(([key]) => key === 't')?.[1]);
  const given = parts.filter(([key, value]) => key === 'v1' && /^[0-9a-f]{64}$/.test(value ?? '')).map(([, value]) => value);
  if (!Number.isInteger(t) || !given.length || Math.abs(nowS - t) > SIGNATURE_TOLERANCE_S) return null;
  const expected = createHmac('sha256', secret).update(`${t}.`).update(rawBody).digest();
  if (!given.some((value) => timingSafeEqual(Buffer.from(value, 'hex'), expected))) return null;
  try {
    const event = JSON.parse(Buffer.from(rawBody).toString('utf8'));
    return typeof event?.id === 'string' && typeof event?.type === 'string' && Number.isFinite(event?.created) && event.data?.object ? event : null;
  } catch {
    return null;
  }
}

/** BP5: the layouts a field-design request asks to score, or null when it is not a plan. */
export function planRequest(body) {
  try {
    const data = JSON.parse(Buffer.from(body ?? '').toString('utf8'));
    if (data?.action !== 'plan') return null;
    return { layouts: Array.isArray(data.layouts) ? Math.max(1, data.layouts.length) : 1 };
  } catch {
    return null;
  }
}

const month = (ms) => new Date(ms).toISOString().slice(0, 7);
const periodEnd = (subscription) => Number(subscription.current_period_end ?? subscription.items?.data?.[0]?.current_period_end ?? 0);

export function createBilling(db, { config, origin, now = Date.now, fetchImpl = fetch } = {}) {
  if (!config) return null;                                                         // BP1
  db.exec(`CREATE TABLE IF NOT EXISTS pro_members (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, customer TEXT NOT NULL, subscription TEXT, status TEXT NOT NULL, period_end INTEGER NOT NULL, event_created INTEGER NOT NULL, updated_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS pro_members_customer ON pro_members(customer);
    CREATE TABLE IF NOT EXISTS stripe_events (id TEXT PRIMARY KEY, received_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS plan_usage (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, month TEXT NOT NULL, plans INTEGER NOT NULL, layouts INTEGER NOT NULL, PRIMARY KEY (user_id, month));`);

  const row = (userId) => db.prepare('SELECT * FROM pro_members WHERE user_id=?').get(userId);
  const isPro = (userId) => {
    const r = row(userId);
    return !!r && LIVE.has(r.status) && r.period_end * 1000 > now();              // BP4
  };
  const usage = (userId) => {
    const all = db.prepare('SELECT COALESCE(SUM(plans),0) AS plans FROM plan_usage WHERE user_id=?').get(userId);
    const m = db.prepare('SELECT layouts FROM plan_usage WHERE user_id=? AND month=?').get(userId, month(now()));
    return { plansEver: Number(all?.plans ?? 0), layoutsThisMonth: Number(m?.layouts ?? 0) };
  };

  // BP7: the only place the secret is used, and the only host it is sent to.
  const stripe = async (method, path, form) => {
    const response = await fetchImpl(`${STRIPE_API}${path}`, {
      method,
      headers: { authorization: `Bearer ${config.secretKey}`, ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}) },
      body: form ? new URLSearchParams(form).toString() : undefined,
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error(`stripe ${response.status}`);                 // no Stripe text is kept
    return response.json();
  };
  const onStripe = (address, host) => {
    try {
      const url = new URL(String(address));
      return url.protocol === 'https:' && url.hostname === host ? url.href : null;
    } catch {
      return null;
    }
  };

  // BP3: apply one verified event.
  const apply = (event) => {
    if (db.prepare('SELECT id FROM stripe_events WHERE id=?').get(event.id)) return 'repeat';
    const object = event.data.object;
    let change = null;
    if (event.type === 'checkout.session.completed' && object.mode === 'subscription' && typeof object.client_reference_id === 'string' && typeof object.customer === 'string') {
      // The paid period is set by the subscription event that follows; until then, a short one.
      change = { userId: object.client_reference_id, customer: object.customer, subscription: typeof object.subscription === 'string' ? object.subscription : null, status: 'active', periodEnd: event.created + 3 * 86400, keepLonger: true };
    } else if (/^customer\.subscription\.(created|updated|deleted)$/.test(event.type) && typeof object.customer === 'string') {
      const known = db.prepare('SELECT user_id FROM pro_members WHERE customer=?').get(object.customer);
      const userId = known?.user_id ?? (typeof object.metadata?.verge_user === 'string' ? object.metadata.verge_user : null);
      if (userId) change = { userId, customer: object.customer, subscription: String(object.id), status: event.type.endsWith('deleted') ? 'canceled' : String(object.status), periodEnd: periodEnd(object) };
    }
    db.exec('BEGIN');
    try {
      db.prepare('INSERT INTO stripe_events VALUES (?,?)').run(event.id, now());
      if (change && db.prepare('SELECT id FROM users WHERE id=?').get(change.userId)) {
        const before = row(change.userId);
        if (!before || event.created >= before.event_created) {
          const end = change.keepLonger && before ? Math.max(before.period_end, change.periodEnd) : change.periodEnd;
          db.prepare('INSERT INTO pro_members VALUES (?,?,?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET customer=excluded.customer, subscription=COALESCE(excluded.subscription, pro_members.subscription), status=excluded.status, period_end=excluded.period_end, event_created=excluded.event_created, updated_at=excluded.updated_at')
            .run(change.userId, change.customer, change.subscription, change.status, end, event.created, now());
        }
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    return change ? 'applied' : 'ignored';
  };

  return {
    isPro,
    /** What the account page shows. */
    summary(userId) {
      const r = row(userId);
      return { pro: isPro(userId), hasCustomer: !!r, ...usage(userId), layoutsPerMonth: PRO_LAYOUTS_PER_MONTH };
    },
    /** BP5: may this member start a scored plan of `layouts` layouts? */
    mayPlan(userId, layouts) {
      const used = usage(userId);
      if (used.plansEver < 1) return { ok: true, free: true };
      if (!isPro(userId)) return { status: 402, error: NEEDS_PRO, pro: 'offer' };
      if (used.layoutsThisMonth + layouts > PRO_LAYOUTS_PER_MONTH) return { status: 429, error: MONTH_USED };
      return { ok: true };
    },
    /** BP5: the app accepted the plan. */
    planAccepted(userId, layouts) {
      db.prepare('INSERT INTO plan_usage VALUES (?,?,1,?) ON CONFLICT(user_id, month) DO UPDATE SET plans=plans+1, layouts=layouts+excluded.layouts').run(userId, month(now()), layouts);
    },
    /** BP8: cancel a live subscription before the account goes. Throws CANCEL_FIRST when it cannot. */
    async beforeAccountDeleted(userId) {
      const r = row(userId);
      if (!r?.subscription || !LIVE.has(r.status)) return;
      try {
        await stripe('DELETE', `/v1/subscriptions/${encodeURIComponent(r.subscription)}`);
      } catch {
        throw Object.assign(new Error(CANCEL_FIRST), { status: 409 });
      }
    },
    /** The /billing/ routes. */
    async handle({ req, url, principal, readBody, json, redirect }) {
      if (url.pathname === '/billing/stripe-webhook' && req.method === 'POST') {
        const raw = await readBody(req, 300000);
        const event = verifiedEvent(raw, req.headers['stripe-signature'], config.webhookSecret, Math.floor(now() / 1000));   // BP2
        if (!event) return json(400, { error: 'Not accepted.' });
        return json(200, { received: true, result: apply(event) });
      }
      if (!['/billing/checkout', '/billing/portal'].includes(url.pathname)) return json(404, { error: 'Not found.' });
      if (req.method !== 'POST') return json(405, { error: 'Method not allowed.' });
      if (req.headers.origin !== origin) return json(403, { error: 'Start this from VergeCommon.' });      // BP6
      if (!principal || principal.kind === 'token') return json(401, { error: 'Sign in first.' });
      try {
        const r = row(principal.id);
        if (url.pathname === '/billing/portal') {
          if (!r) return json(404, { error: 'You have no subscription to manage.' });
          const session = await stripe('POST', '/v1/billing_portal/sessions', { customer: r.customer, return_url: `${origin}/account` });
          const to = onStripe(session.url, 'billing.stripe.com');
          return to ? redirect(to) : json(502, { error: 'The subscription page is unavailable. Try again later.' });
        }
        if (isPro(principal.id)) return redirect('/account');
        const session = await stripe('POST', '/v1/checkout/sessions', {
          mode: 'subscription',
          'line_items[0][price]': config.priceId,
          'line_items[0][quantity]': '1',
          client_reference_id: principal.id,
          'subscription_data[metadata][verge_user]': principal.id,
          success_url: `${origin}/account?pro=thanks`,
          cancel_url: `${origin}/account?pro=cancelled`,
          ...(r ? { customer: r.customer } : {}),
        });
        const to = onStripe(session.url, 'checkout.stripe.com');
        return to ? redirect(to) : json(502, { error: 'Checkout is unavailable. Try again later.' });
      } catch {
        return json(502, { error: 'Payments are unavailable just now. Try again later.' });               // BP7
      }
    },
  };
}
