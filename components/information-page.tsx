import { SiteFooter, SiteHeader, SOURCE_URL } from '@/components/site-chrome';
import type { ReactNode } from 'react';
import './information-page.css';

export const sourceBranch = SOURCE_URL;
export const documentBranch =
  'https://github.com/jdhart81/verge-common/blob/main';
// Account pages are rendered by the hosting gateway, so use document navigation.
export const accountRoutes = {
  account: '/account',
  recover: '/account?mode=recover',
  register: '/account?mode=register&returnTo=%2Fworkspace%2F',
  close: '/account#close-account',
};

export function InformationPage({
  title,
  intro,
  children,
}: {
  title: string;
  intro: string;
  children: ReactNode;
}) {
  return (
    <div className="information-page">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <SiteHeader />
      <main id="main" className="wrap information-main">
        <p className="eyebrow">VERGECOMMON / PUBLIC BETA</p>
        <h1>{title}</h1>
        <p className="information-intro">{intro}</p>
        <div className="information-content">{children}</div>
      </main>
      <SiteFooter updates />
    </div>
  );
}
