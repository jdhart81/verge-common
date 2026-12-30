// One look and one vocabulary across the app (lib/site-nav.mjs, UC1-UC7).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { MAIN_NAV, SIGN_IN, YOUR_ACCOUNT, accountLabel, COLORS, plainLabel } from '../lib/site-nav.mjs';
import { TAB_INTRO, tabIntro } from '../lib/tab-intro.mjs';
import { GROUP_TABS, LATER_TABS, SOLO_TABS, TOOL_TABS } from '../lib/coop-tabs.mjs';
import { siteNavHtml, siteBaseCss } from '../self-hosted/site-chrome.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const walk = (dir, out = []) => {
  for (const name of readdirSync(new URL(dir, root))) {
    const path = join(dir, name);
    if (statSync(new URL(path, root)).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
};
const sources = [
  ...walk('app').filter((f) => /\.(tsx|ts)$/.test(f)),
  ...walk('components').filter((f) => f.endsWith('.tsx') && !f.includes('/ui/')),
  ...walk('lib').filter((f) => f.endsWith('.mjs')),
  ...walk('self-hosted').filter((f) => f.endsWith('.mjs')),
];

await test('UC1 one header: every page but the home page uses SiteHeader with the same links', () => {
  assert.deepEqual(MAIN_NAV.map((item) => item.label), ['Home', 'Landscape', 'Find a co-op', 'My co-ops', 'Get the app']);
  assert.deepEqual(MAIN_NAV.map((item) => item.href), ['/home/', '/landscape/', '/network/', '/workspace/', '/app/']);
  // only the shared header and the home page's translated header draw a site header
  const headers = sources.filter((f) => /<header className="nav\b/.test(read(f)));
  assert.deepEqual(headers.toSorted((a, b) => a.localeCompare(b)), ['components/home-content.tsx', 'components/site-chrome.tsx']);
  for (const page of ['components/information-page.tsx', 'components/network-app.tsx', 'components/join-coop.tsx', 'components/coop-workbench.tsx', 'app/demo/page.tsx', 'app/try/page.tsx', 'app/home/page.tsx', 'app/map/page.tsx', 'app/activity/[coopId]/[kind]/[id]/page.tsx'])
    assert.match(read(page), /<SiteHeader\b/, page);
  // no page draws the logo on its own
  assert.deepEqual(sources.filter((f) => /<BrandLogo \/>/.test(read(f))).toSorted((a, b) => a.localeCompare(b)), ['components/home-content.tsx', 'components/site-chrome.tsx']);
  assert.match(read('app/app/page.tsx'), /<InformationPage\b/, '/app uses the information page, so the shared header');
  // the phone's bottom bar uses the same words
  const shell = read('components/app-shell.tsx');
  assert.match(shell, />Find a co-op<\/Link>/);
  assert.doesNotMatch(shell, />Discover</);
  // the home page's header keeps the same words
  const home = read('lib/i18n/en.ts');
  assert.match(home, /findCoop: 'Find a co-op'/);
  assert.match(home, /signIn: 'Sign in'/);
  // the gateway's own pages carry the same links
  assert.equal(siteNavHtml(), '<a href="/home/">Home</a><a href="/landscape/">Landscape</a><a href="/network/">Find a co-op</a><a href="/workspace/">My co-ops</a><a href="/app/">Get the app</a><a href="/account">Your account</a>');
  assert.match(read('self-hosted/account.mjs'), /\$\{siteNavHtml\(\)\}/);
  assert.match(read('self-hosted/updates.mjs'), /\$\{siteNavHtml\(\)\}/);
});

await test('UC2 one footer on every page but the home page and the full-screen sign-in', () => {
  for (const page of ['components/information-page.tsx', 'components/network-app.tsx', 'components/join-coop.tsx', 'components/coop-workbench.tsx', 'app/demo/page.tsx', 'app/try/page.tsx', 'app/home/page.tsx'])
    assert.match(read(page), /<SiteFooter\b/, page);
  // only server pages may show "Get updates" (it reads a server setting)
  for (const page of sources.filter((f) => /<SiteFooter updates/.test(read(f))))
    assert.doesNotMatch(read(page), /^'use client'/, page);
  assert.equal(sources.filter((f) => /<footer className="wrap footer/.test(read(f))).toSorted((a, b) => a.localeCompare(b)).join(), ['components/home-content.tsx', 'components/site-chrome.tsx'].join());
});

await test('UC3 the product is written VergeCommon wherever a person reads it', () => {
  const extra = ['public/manifest.webmanifest', 'ios/VergeCommon.xcodeproj/project.pbxproj', 'ios/README.md', '.github/PULL_REQUEST_TEMPLATE.md'];
  for (const file of [...sources, ...extra]) {
    const text = read(file);
    assert.doesNotMatch(text, /Verge Common/, file);
    // "Verge" alone, outside code names such as verge-field-draft or VERGE_ settings
    for (const m of text.matchAll(/(^|[^A-Za-z_-])Verge(?![A-Za-z_-])/g)) assert.fail(`${file}: "Verge" alone at ${m.index}`);
  }
  const manifest = JSON.parse(read('public/manifest.webmanifest'));
  assert.equal(manifest.name, 'VergeCommon');
  assert.equal(manifest.short_name, 'VergeCommon');
});

await test('UC4 signing in is "Sign in" everywhere; signed in, the link is "Your account"', () => {
  assert.equal(SIGN_IN, 'Sign in');
  assert.equal(YOUR_ACCOUNT, 'Your account');
  assert.equal(accountLabel(false), 'Sign in');
  assert.equal(accountLabel(true), 'Your account');
  assert.equal(accountLabel(undefined), 'Account', 'a page that cannot tell claims neither');
  for (const file of sources)
    if (!file.endsWith('lib/site-nav.mjs')) assert.doesNotMatch(read(file), /\bLog ?in\b(?![\w-])|\bLog out\b/, file);
  assert.match(read('self-hosted/account-welcome.mjs'), /: 'Sign in'\}<\/button>/);
});

await test('UC5 values from the records are shown in plain words', () => {
  assert.equal(plainLabel('members'), 'Members only');
  assert.equal(plainLabel('private'), 'Private');
  assert.equal(plainLabel('ecohedge'), 'EcoHedge');
  assert.equal(plainLabel('nonprofit'), 'Nonprofit');
  assert.equal(plainLabel('enrollment'), 'Enrollment');
  assert.equal(plainLabel('square_metres'), 'Square metres');
  assert.equal(plainLabel('save_boundary'), 'Save boundary');
  assert.equal(plainLabel('grassland'), 'Grassland & meadow (pollinators)');
  assert.equal(plainLabel(''), '');
  for (const value of ['proposed', 'active', 'pending', 'hectares', 'acres', 'archived', 'woodland'])
    assert.match(plainLabel(value), /^[A-Z]/, value);
  const app = read('components/network-app.tsx');
  assert.match(app, /const label = \(s: string\) => plainLabel\(s\) as string;/);
  assert.match(app, /options: values\.map\(\(v\) => \(\{ value: v, label: label\(v\) \}\)\)/);
  assert.doesNotMatch(read('app/globals.css').match(/\.state-tag \{[^}]*\}/)[0], /capitalize/, 'tags show the words as written');
});

await test('UC6 every co-op tab opens with the same header', () => {
  const tabs = new Set([...SOLO_TABS, ...GROUP_TABS, ...TOOL_TABS, ...LATER_TABS]);
  assert.deepEqual([...tabs].sort(), Object.keys(TAB_INTRO).sort(), 'one intro per tab, no more, no fewer');
  for (const tab of tabs) {
    const intro = tabIntro(tab);
    assert.ok(intro.title && intro.lead, tab);
    assert.match(intro.title, /^[A-Z]/, tab);
    assert.match(intro.lead, /\.$/, tab);
    assert.doesNotMatch(`${intro.title} ${intro.lead}`, /certif|proven|guarantee|\bAI\b/i, tab);
  }
  assert.equal(tabIntro('nope'), null);
  const app = read('components/network-app.tsx');
  for (const tab of tabs)
    assert.match(app, new RegExp(`<TabsContent value="${tab}">\\s*<TabHeader tab="${tab}" label=\\{tabLabel\\('${tab}'\\)\\} />`), tab);
  // the tabs' own panels no longer repeat the title
  for (const [file, title] of [['components/community-board.tsx', 'Your local circle'], ['components/monitoring-board.tsx', 'Map and monitor your land'], ['components/mission-tools.tsx', 'Participation and continuing care'], ['components/woodland-panel.tsx', 'Woodland corridors'], ['components/local-helpers-panel.tsx', 'Your land’s crew']])
    assert.doesNotMatch(read(file), new RegExp(`<h[23]>${title}</h[23]>`), file);
  assert.doesNotMatch(read('components/field-design-panel.tsx'), /crew-kicker">Plan my land/);
});

await test('UC7 one type scale and one primary color, also on the gateway pages', () => {
  const css = read('app/globals.css');
  assert.match(css.match(/\.eyebrow \{[^}]*\}/)[0], /text-transform: uppercase/);
  assert.match(css, /\[data-slot='tabs-content'\] h2:not\(\.tab-title\),\n\[data-slot='tabs-content'\] h3,\n\.panel h2 \{\n  font-size: 21px;\n  font-weight: 600;/);
  for (const rule of [/\.crew-head h3 \{[^}]*\}/, /\.crew-question \{[^}]*\}/]) {
    const block = css.match(rule)[0];
    assert.match(block, /font-size: 21px/);
    assert.match(block, /font-weight: 600/);
  }
  assert.match(css, /--primary: #17513b;/);
  assert.equal(COLORS.primary, '#17513b');
  assert.equal(siteBaseCss(), 'body{background:#f7f9f6;color:#142d24;font-family:Arial, Helvetica, sans-serif}a{color:#17513b}');
  const welcome = read('self-hosted/account-welcome.mjs');
  assert.match(welcome, /\.primary\{background:#17513b;/);
  assert.doesNotMatch(welcome, /#1c2921/);
  assert.match(read('self-hosted/updates.mjs'), /button\{background:#17513b;/);
});
