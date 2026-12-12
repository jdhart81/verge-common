// UC1, UC7 (lib/site-nav.mjs): the same nav, primary color and text color on the pages the
// gateway draws itself (account, updates).
import { COLORS, MAIN_NAV, YOUR_ACCOUNT } from '../lib/site-nav.mjs';

export const SITE_FONT = 'Arial, Helvetica, sans-serif';

/** The nav links after the logo, as HTML. Every href and label is fixed text. */
export function siteNavHtml() {
  return [...MAIN_NAV, { href: '/account', label: YOUR_ACCOUNT }]
    .map((item) => `<a href="${item.href}">${item.label}</a>`)
    .join('');
}

/** Base colors and font for a gateway page, as CSS. */
export function siteBaseCss() {
  return `body{background:${COLORS.background};color:${COLORS.text};font-family:${SITE_FONT}}a{color:${COLORS.primary}}`;
}
