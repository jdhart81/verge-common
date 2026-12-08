// Design and Manage Pro (self-hosted/billing.mjs), against a stood-in Stripe:
//  BP1 off unless all three settings are present; BP2 only a correctly signed, recent event counts;
//  BP3 an event is applied once and never turns state back; BP4 Pro while active or trialing and paid up;
//  BP5 first scored plan free, then Pro up to ten layouts a month, counted once accepted;
//  BP6 checkout and the subscription page only for a signed-in same-origin request, only to stripe.com;
//  BP7 the secret goes only to api.stripe.com and Stripe's text is never shown;
//  BP8 a live subscription is cancelled before an account is deleted.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { CANCEL_FIRST, MONTH_USED, NEEDS_PRO, PRO_LAYOUTS_PER_MONTH, SIGNATURE_TOLERANCE_S, billingConfig, createBilling, planRequest, verifiedEvent } from '../self-hosted/billing.mjs';

// Made-up values in the shapes Stripe uses. They are not credentials.
const SECRET_KEY = `sk_test_${'a1'.repeat(12)}`;
const WEBHOOK = `whsec_${'b2'.repeat(12)}`;
const PRICE = 'price_1Uk10SDTpwaqE8Ss';
const ORIGIN = 'https://vergecommon.example';
const config = { priceId: PRICE, secretKey: SECRET_KEY, webhookSecret: WEBHOOK };
const T0 = Date.UTC(2026, 11, 8, 12);
const sign = (body, t, secret = WEBHOOK) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;

function world({ stripe = async () => ({}) } = {}) {
  const db = new DatabaseSync(':memory:');
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE users (id TEXT PRIMARY KEY); INSERT INTO users VALUES ('u1'),('u2');");
  const clock = { now: T0 };
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push({ url, ...init }); const out = await stripe(url, init); return out instanceof Response ? out : new Response(JSON.stringify(out), { status: 200 }); };
  const billing = createBilling(db, { config, origin: ORIGIN, now: () => clock.now, fetchImpl });
  const ask = async (path, { method = 'POST', principal = { id: 'u1' }, origin = ORIGIN, body = '', headers = {} } = {}) => {
    let answer;
    await billing.handle({ req: { method, headers: { ...(origin ? { origin } : {}), ...headers } }, url: new URL(path, ORIGIN), principal, readBody: async () => Buffer.from(body), json: (status, data) => { answer = { status, data }; }, redirect: (to) => { answer = { status: 303, to }; } });
    return answer;
  };
  const event = (id, type, object, created = Math.floor(clock.now / 1000)) => { const body = JSON.stringify({ id, type, created, data: { object } }); return ask('/billing/stripe-webhook', { principal: null, origin: null, body, headers: { 'stripe-signature': sign(body, Math.floor(clock.now / 1000)) } }); };
  const paid = async (user = 'u1') => {
    await event(`evt_c_${user}`, 'checkout.session.completed', { mode: 'subscription', client_reference_id: user, customer: `cus_${user}`, subscription: `sub_${user}` });
    return event(`evt_s_${user}`, 'customer.subscription.updated', { id: `sub_${user}`, customer: `cus_${user}`, status: 'active', current_period_end: Math.floor(clock.now / 1000) + 30 * 86400 });
  };
  return { db, clock, calls, billing, ask, event, paid };
}

await test('BP1 off unless all three settings are present', () => {
  const files = { key: SECRET_KEY, hook: WEBHOOK };
  const read = (name) => { if (!(name in files)) throw new Error('missing'); return `${files[name]}\n`; };
  const env = { VERGE_STRIPE_PRICE_ID: PRICE, VERGE_STRIPE_SECRET_KEY_FILE: 'key', VERGE_STRIPE_WEBHOOK_SECRET_FILE: 'hook' };
  assert.deepEqual(billingConfig(env, read), config);
  for (const drop of Object.keys(env)) assert.equal(billingConfig({ ...env, [drop]: '' }, read), null, drop);
  assert.equal(billingConfig({ ...env, VERGE_STRIPE_PRICE_ID: 'prod_abc' }, read), null);
  assert.equal(billingConfig({ ...env, VERGE_STRIPE_SECRET_KEY_FILE: 'nowhere' }, read), null);
  assert.equal(billingConfig(env, () => 'not a key'), null);
  assert.equal(billingConfig({}), null);
  const db = new DatabaseSync(':memory:');
  assert.equal(createBilling(db, { config: null, origin: ORIGIN }), null);
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='pro_members'").get().n, 0, 'off makes no table');
  const server = readFileSync(new URL('../self-hosted/server.mjs', import.meta.url), 'utf8');
  assert.match(server, /if \(billing && url\.pathname\.startsWith\('\/billing\/'\)\)/);
  assert.match(server, /if \(billing && principal && req\.method === 'POST' && url\.pathname === '\/api\/field-design'\)/);
  assert.match(server, /pro: options\.user && billing \? \{ \.\.\.billing\.summary\(options\.user\.id\), guide: !!guide \} : null/);
});

await test('BP2 only a correctly signed, recent event is accepted', async () => {
  const body = JSON.stringify({ id: 'evt_1', type: 'x', created: 1, data: { object: {} } });
  const t = 1_800_000_000;
  assert.equal(verifiedEvent(Buffer.from(body), sign(body, t), WEBHOOK, t).id, 'evt_1');
  assert.equal(verifiedEvent(Buffer.from(body), sign(body, t), WEBHOOK, t + SIGNATURE_TOLERANCE_S).id, 'evt_1');
  assert.equal(verifiedEvent(Buffer.from(body), sign(body, t), WEBHOOK, t + SIGNATURE_TOLERANCE_S + 1), null, 'too old');
  assert.equal(verifiedEvent(Buffer.from(body), sign(body, t), WEBHOOK, t - SIGNATURE_TOLERANCE_S - 1), null, 'from the future');
  assert.equal(verifiedEvent(Buffer.from(body), sign(body, t, `whsec_${'c3'.repeat(12)}`), WEBHOOK, t), null, 'wrong secret');
  assert.equal(verifiedEvent(Buffer.from(`${body} `), sign(body, t), WEBHOOK, t), null, 'body changed');
  for (const header of [undefined, '', 't=abc,v1=00', `t=${t}`, `t=${t},v1=zz`, `v1=${'0'.repeat(64)}`]) assert.equal(verifiedEvent(Buffer.from(body), header, WEBHOOK, t), null, String(header));
  assert.equal(verifiedEvent(Buffer.from('{not json'), sign('{not json', t), WEBHOOK, t), null);
  // a second, rotated signature in the header is accepted when either matches
  assert.equal(verifiedEvent(Buffer.from(body), `${sign(body, t)},v1=${'0'.repeat(64)}`, WEBHOOK, t).id, 'evt_1');
  const w = world();
  const forged = JSON.stringify({ id: 'evt_f', type: 'checkout.session.completed', created: 1, data: { object: { mode: 'subscription', client_reference_id: 'u1', customer: 'cus_x' } } });
  const refused = await w.ask('/billing/stripe-webhook', { principal: null, body: forged, headers: { 'stripe-signature': sign(forged, Math.floor(T0 / 1000), 'whsec_wrongwrongwrongwrong') } });
  assert.equal(refused.status, 400);
  assert.equal(w.billing.isPro('u1'), false);
  assert.equal(w.db.prepare('SELECT count(*) AS n FROM stripe_events').get().n, 0);
});

await test('BP3 an event is applied once and never turns state back', async () => {
  const w = world();
  assert.deepEqual((await w.paid()).data, { received: true, result: 'applied' });
  assert.equal(w.billing.isPro('u1'), true);
  const again = await w.event('evt_s_u1', 'customer.subscription.updated', { id: 'sub_u1', customer: 'cus_u1', status: 'canceled', current_period_end: 0 });
  assert.deepEqual(again.data, { received: true, result: 'repeat' });
  assert.equal(w.billing.isPro('u1'), true, 'a repeat changes nothing');
  // an older event arriving late does not undo a newer one
  await w.event('evt_new', 'customer.subscription.deleted', { id: 'sub_u1', customer: 'cus_u1', status: 'canceled', current_period_end: 0 }, Math.floor(T0 / 1000) + 100);
  assert.equal(w.billing.isPro('u1'), false);
  await w.event('evt_old', 'customer.subscription.updated', { id: 'sub_u1', customer: 'cus_u1', status: 'active', current_period_end: Math.floor(T0 / 1000) + 30 * 86400 }, Math.floor(T0 / 1000) + 50);
  assert.equal(w.billing.isPro('u1'), false, 'the late, older event is ignored');
  // events about nobody we know, or of another kind, are recorded and ignored
  assert.equal((await w.event('evt_x', 'customer.subscription.updated', { id: 'sub_z', customer: 'cus_nobody', status: 'active', current_period_end: 9e9 })).data.result, 'ignored');
  assert.equal((await w.event('evt_y', 'invoice.paid', { customer: 'cus_u1' })).data.result, 'ignored');
  assert.equal((await w.event('evt_g', 'checkout.session.completed', { mode: 'subscription', client_reference_id: 'ghost', customer: 'cus_g' })).status, 200);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM pro_members WHERE user_id='ghost'").get().n, 0, 'no row for an account that does not exist');
});

await test('BP4 Pro while active or trialing and paid up', async () => {
  const w = world();
  assert.equal(w.billing.isPro('u1'), false);
  await w.paid();
  assert.equal(w.billing.isPro('u1'), true);
  assert.equal(w.billing.isPro('u2'), false);
  w.clock.now = T0 + 31 * 86400000;
  assert.equal(w.billing.isPro('u1'), false, 'the paid period has ended');
  w.clock.now = T0;
  let n = 0;
  for (const [status, pro] of [['trialing', true], ['past_due', false], ['unpaid', false], ['canceled', false], ['incomplete', false], ['active', true]]) {
    await w.event(`evt_st_${n += 1}`, 'customer.subscription.updated', { id: 'sub_u1', customer: 'cus_u1', status, items: { data: [{ current_period_end: Math.floor(T0 / 1000) + 86400 }] } }, Math.floor(T0 / 1000) + n);
    assert.equal(w.billing.isPro('u1'), pro, status);
  }
});

await test('BP5 first scored plan free, then Pro up to ten layouts a month', async () => {
  const w = world();
  assert.deepEqual(w.billing.mayPlan('u1', 3), { ok: true, free: true });
  assert.deepEqual(w.billing.mayPlan('u1', 3), { ok: true, free: true }, 'asking is not using');
  w.billing.planAccepted('u1', 3);
  const refused = w.billing.mayPlan('u1', 1);
  assert.deepEqual(refused, { status: 402, error: NEEDS_PRO, pro: 'offer' });
  assert.match(NEEDS_PRO, /first scored plan was free/);
  assert.match(NEEDS_PRO, /Sketches stay free/);
  assert.doesNotMatch(`${NEEDS_PRO} ${MONTH_USED}`, /\$|per month|USD/, 'no price in the app’s words');
  assert.deepEqual(w.billing.mayPlan('u2', 1), { ok: true, free: true }, 'per member');
  await w.paid();
  assert.deepEqual(w.billing.mayPlan('u1', 3), { ok: true });
  w.billing.planAccepted('u1', 3);
  w.billing.planAccepted('u1', 3);
  assert.equal(w.billing.summary('u1').layoutsThisMonth, 9, 'the free plan’s three count toward the month it was made in');
  assert.deepEqual(w.billing.mayPlan('u1', 1), { ok: true });
  assert.deepEqual(w.billing.mayPlan('u1', 2), { status: 429, error: MONTH_USED });
  assert.equal(PRO_LAYOUTS_PER_MONTH, 10);
  w.clock.now = Date.UTC(2027, 0, 1, 0, 0, 1);
  await w.event('evt_renew', 'customer.subscription.updated', { id: 'sub_u1', customer: 'cus_u1', status: 'active', current_period_end: Math.floor(w.clock.now / 1000) + 30 * 86400 });
  assert.deepEqual(w.billing.mayPlan('u1', 3), { ok: true }, 'a new month');
  assert.equal(w.billing.summary('u1').plansEver, 3);
  // the gateway reads the request the same way the app will
  assert.deepEqual(planRequest(Buffer.from(JSON.stringify({ action: 'plan', layouts: [{}, {}] }))), { layouts: 2 });
  assert.deepEqual(planRequest(Buffer.from(JSON.stringify({ action: 'plan' }))), { layouts: 1 });
  for (const other of [JSON.stringify({ action: 'status' }), JSON.stringify({ action: 'start' }), '{bad', '']) assert.equal(planRequest(Buffer.from(other)), null);
  const server = readFileSync(new URL('../self-hosted/server.mjs', import.meta.url), 'utf8');
  assert.match(server, /if \(planLayouts && upstream\.status >= 200 && upstream\.status < 300\)\s*billing\.planAccepted\(principal\.id, planLayouts\);/);
});

await test('BP6 checkout and the subscription page: signed-in, same-origin, and only to stripe.com', async () => {
  const w = world({ stripe: async (url) => (url.endsWith('/checkout/sessions') ? { url: 'https://checkout.stripe.com/c/pay/cs_test_1' } : { url: 'https://billing.stripe.com/p/session/1' }) });
  assert.equal((await w.ask('/billing/checkout', { principal: null })).status, 401);
  assert.equal((await w.ask('/billing/checkout', { principal: { id: 'u1', kind: 'token' } })).status, 401, 'an agent token cannot start a purchase');
  assert.equal((await w.ask('/billing/checkout', { origin: 'https://evil.example' })).status, 403);
  assert.equal((await w.ask('/billing/checkout', { origin: null })).status, 403);
  assert.equal((await w.ask('/billing/checkout', { method: 'GET' })).status, 405);
  assert.equal(w.calls.length, 0, 'none of those reached Stripe');
  const go = await w.ask('/billing/checkout');
  assert.deepEqual(go, { status: 303, to: 'https://checkout.stripe.com/c/pay/cs_test_1' });
  const sent = new URLSearchParams(w.calls[0].body);
  assert.equal(sent.get('mode'), 'subscription');
  assert.equal(sent.get('line_items[0][price]'), PRICE);
  assert.equal(sent.get('client_reference_id'), 'u1');
  assert.equal(sent.get('success_url'), `${ORIGIN}/account?pro=thanks`);
  assert.ok(![...sent.keys()].some((key) => /card|number|cvc/i.test(key)), 'no card field exists to send');
  assert.equal((await w.ask('/billing/portal')).status, 404, 'nothing to manage before paying');
  await w.paid();
  assert.deepEqual(await w.ask('/billing/portal'), { status: 303, to: 'https://billing.stripe.com/p/session/1' });
  assert.deepEqual(await w.ask('/billing/checkout'), { status: 303, to: '/account' }, 'a Pro member is not sold a second subscription');
  assert.equal((await w.ask('/billing/elsewhere')).status, 404);
  // an address that is not Stripe's is never followed
  for (const url of ['https://checkout.stripe.com.evil.example/x', 'http://checkout.stripe.com/x', 'javascript:alert(1)', undefined]) {
    const bad = world({ stripe: async () => ({ url }) });
    assert.equal((await bad.ask('/billing/checkout')).status, 502, String(url));
  }
});

await test('BP7 the secret goes only to api.stripe.com, and Stripe’s text is never shown', async () => {
  const w = world({ stripe: async () => new Response(JSON.stringify({ error: { message: `Invalid API Key provided: ${SECRET_KEY}` } }), { status: 401 }) });
  const failed = await w.ask('/billing/checkout');
  assert.deepEqual(failed, { status: 502, data: { error: 'Payments are unavailable just now. Try again later.' } });
  assert.ok(w.calls.every((call) => call.url.startsWith('https://api.stripe.com/') && call.headers.authorization === `Bearer ${SECRET_KEY}`));
  const source = readFileSync(new URL('../self-hosted/billing.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /console\.(log|error|warn)/);
  assert.equal((source.match(/config\.secretKey/g) ?? []).length, 1, 'used in one place');
  assert.doesNotMatch(JSON.stringify(w.billing.summary('u1')), /sk_|whsec_|cus_|sub_/);
});

await test('BP8 a live subscription is cancelled before the account is deleted', async () => {
  const w = world();
  await w.billing.beforeAccountDeleted('u2');
  assert.equal(w.calls.length, 0, 'nothing to cancel');
  await w.paid();
  await w.billing.beforeAccountDeleted('u1');
  assert.deepEqual([w.calls.at(-1).method, w.calls.at(-1).url], ['DELETE', 'https://api.stripe.com/v1/subscriptions/sub_u1']);
  w.db.prepare("DELETE FROM users WHERE id='u1'").run();
  assert.equal(w.db.prepare('SELECT (SELECT count(*) FROM pro_members) + (SELECT count(*) FROM plan_usage) AS n').get().n, 0, 'the member’s records go with the account');
  const down = world({ stripe: async () => new Response('{}', { status: 500 }) });
  await down.paid();
  await assert.rejects(() => down.billing.beforeAccountDeleted('u1'), (error) => error.message === CANCEL_FIRST && error.status === 409);
  // both ways an account can be deleted (the web form and the app's request) cancel first
  const server = readFileSync(new URL('../self-hosted/server.mjs', import.meta.url), 'utf8');
  const closes = [...server.matchAll(/await auth\.closeAccount\(principal\.id, data\.password\);/g)].map((m) => m.index);
  assert.equal(closes.length, 2);
  for (const at of closes) assert.match(server.slice(at - 160, at), /await billing\?\.beforeAccountDeleted\(principal\.id\);/);
});

await test('BP5 BP6 the screens: the offer appears only on the server’s 402, and names no price', () => {
  const panel = readFileSync(new URL('../components/field-design-panel.tsx', import.meta.url), 'utf8');
  assert.match(panel, /setProOffer\(\(e as \{ status\?: number \}\)\?\.status === 402\);/);
  assert.match(panel, /\{error && proOffer && \(\s*<form method="post" action="\/billing\/checkout" data-pro-offer>/);
  const account = readFileSync(new URL('../self-hosted/account.mjs', import.meta.url), 'utf8');
  assert.match(account, /if \(pro\)\s*body \+= `<section class="account-pro">/);
  assert.match(account, /action="\/billing\/checkout"/);
  assert.match(account, /action="\/billing\/portal"/);
  for (const source of [panel.slice(panel.indexOf('data-pro-offer'), panel.indexOf('data-pro-offer') + 400), account.slice(account.indexOf('account-pro'), account.indexOf('account-pro') + 1300)]) {
    assert.doesNotMatch(source, /\$\s?\d|USD|a month for/);
    assert.match(source, /Stripe’s own pages/);
  }
});

await test('BP2 the webhook is answered before the same-origin rule, and only that address is', () => {
  const server = readFileSync(new URL('../self-hosted/server.mjs', import.meta.url), 'utf8');
  const hook = server.indexOf("if (billing && url.pathname === '/billing/stripe-webhook')");
  const rule = server.indexOf("return json(403, { error: 'A same-origin request is required.' });");
  const rest = server.indexOf("if (billing && url.pathname.startsWith('/billing/'))");
  assert.ok(hook > 0 && hook < rule && rule < rest, 'webhook first; checkout and portal after the rule');
  assert.match(server.slice(hook, hook + 200), /principal: null/);
});
