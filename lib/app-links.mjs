// Links that open the phone app when it is installed, and the website when it is not. Invariants
// (tests in tests/app-links.test.mjs):
//  AL1 only two kinds of address open the app: a co-op's short link and its public page. Both lead
//      to the same public co-op, which anyone may see;
//  AL2 an invitation (`/join/`), a sign-in and an account page never do: they carry a secret or a
//      form that belongs in the browser the person chose;
//  AL3 the two files name the apps this project publishes, by store identity. Another operator's
//      service answers "not found", because those apps only talk to vergecommon.com.
import content from '../content/app-links.json' with { type: 'json' };

export const LINK_FILES = Object.freeze({ '/.well-known/apple-app-site-association': 'apple', '/.well-known/assetlinks.json': 'android' });

/** The file for one address on one service, or null (AL3). */
export function linkFile(pathname, origin) {
  const kind = Object.hasOwn(LINK_FILES, pathname) ? LINK_FILES[pathname] : null;
  if (!kind || origin !== content.origin) return null;
  if (kind === 'apple')
    return { applinks: { details: [{ appIDs: [content.apple], components: [
      { '/': '/v/*', comment: 'A co-op’s short link' },
      { '/': '/network/*', '?': { coop: '?*' }, comment: 'A co-op’s public page' },
    ] }] } };
  return [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: content.android.package, sha256_cert_fingerprints: content.android.certificates } }];
}
