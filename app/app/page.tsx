import Link from 'next/link';
import { InformationPage } from '@/components/information-page';
import { STORES } from '@/lib/app-stores.mjs';

export const metadata = {
  title: 'Get the app · VergeCommon',
  description:
    'Find a conservation co-op or bring your neighbors together around a place that matters. Free for iPhone, iPad and Android.',
};

// UC1: the same header, type and footer as every other page.
export default function AppHome() {
  return (
    <InformationPage
      title="Your community. A place to care for."
      intro="Find a conservation co-op or bring your neighbors together around a place that matters."
    >
      <div className="actions">
        {STORES.map((store) => (
          <a className="button primary" href={store.url} key={store.name}>
            {store.label}
          </a>
        ))}
      </div>
      <p>
        Free, with no ads. In the stores in the United States. You can look
        around with no account.{' '}
        <Link href="/landscape/">Or see your landscape in the browser.</Link>
      </p>
      <section aria-labelledby="install-title">
        <h2 id="install-title">No store? Add it to your home screen</h2>
        <p>
          Open this site in your phone’s browser. If an Install button appears,
          tap it. You can also use the steps below.
        </p>
        <details>
          <summary>iPhone or iPad</summary>
          <p>
            Open in Safari, tap Share, then Add to Home Screen. If offered, turn
            on Open as Web App and tap Add.
          </p>
        </details>
        <details>
          <summary>Android</summary>
          <p>
            Open in Chrome and use the browser menu → Install app or Add to Home
            screen. The wording depends on your browser.
          </p>
        </details>
        <details>
          <summary>Desktop</summary>
          <p>
            In a supported browser such as Chrome or Edge, look for the install
            icon in the address bar or the browser’s app installation menu.
          </p>
        </details>
        <p>
          Installation is optional. Your co-ops work in the browser too. Sign-in
          and access permissions still apply; an internet connection is required
          for records and changes.
        </p>
      </section>
      <section>
        <h2>Start with one shared activity</h2>
        <ol>
          <li>Create a co-op and choose who can see it.</li>
          <li>Add a place or project and invite your neighbors.</li>
          <li>
            Organize an activity, record what happened, and plan the next one.
          </li>
        </ol>
        <p>
          <a href="https://github.com/jdhart81/verge-common">
            Run your own community edition or contribute on GitHub ↗
          </a>
        </p>
      </section>
    </InformationPage>
  );
}
