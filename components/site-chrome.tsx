// UC1, UC2 (lib/site-nav.mjs): the one header and the one footer of every page but the home page.
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { BrandLogo } from '@/components/brand-logo';
import { UpdatesLink } from '@/components/updates-link';
import { RelatedProjects } from '@/components/related-projects';
import { MAIN_NAV, accountLabel } from '@/lib/site-nav.mjs';
import { TermsNotice } from '@/components/terms-notice';
import './information-page.css';

export const SOURCE_URL = 'https://github.com/jdhart81/verge-common';

/**
 * `signedIn` false shows "Sign in"; true shows "Your account"; unknown shows "Account" (the
 * account page handles both). `top` opens links in the top window (the app can run inside another one), and
 * `signInHref` is where "Sign in" goes when it is not the account page.
 */
export function SiteHeader({
  signedIn,
  top = false,
  signInHref = '/account',
}: {
  signedIn?: boolean;
  top?: boolean;
  signInHref?: string;
}) {
  const target = top ? '_top' : undefined;
  return (
    <header className="nav site-header">
      <Link
        className="brand"
        href="/"
        aria-label="VergeCommon home"
        prefetch={false}
        target={target}
      >
        <BrandLogo />
      </Link>
      <nav aria-label="Main navigation">
        {MAIN_NAV.map((item: { href: string; label: string }) => (
          <Link key={item.href} href={item.href} prefetch={false} target={target}>
            {item.label}
          </Link>
        ))}
        {/* Account pages are drawn by the gateway, so this is a plain document link. */}
        <a
          href={signedIn === false ? signInHref : '/account'}
          target={target}
          className="site-account"
        >
          {accountLabel(signedIn) as string}
          <ArrowUpRight size={15} aria-hidden="true" />
        </a>
      </nav>
    </header>
  );
}

/**
 * `updates` shows "Get updates" when that service is switched on. Only a server page may pass it:
 * the switch is read from the server's settings, which a page in the browser cannot see.
 */
export function SiteFooter({ updates = false }: { updates?: boolean } = {}) {
  return (
    <footer className="wrap footer information-footer site-footer">
      <span>A Viridis project. Open code. Cooperative conservation.</span>
      <TermsNotice />
      <nav aria-label="Help and project information">
        {updates && <UpdatesLink />}
        <Link href="/privacy/">Privacy</Link>
        <Link href="/terms/">Terms</Link>
        <Link href="/support/">Get help</Link>
        <Link href="/support-project/">Support the project</Link>
        <Link href="/woodland/">Woodland corridors</Link>
        <a href={SOURCE_URL}>
          Source <ArrowUpRight size={14} aria-hidden="true" />
        </a>
      </nav>
      <RelatedProjects />
    </footer>
  );
}
