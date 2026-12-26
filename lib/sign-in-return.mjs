/**
 * A Google or Apple sign-in that did not finish.
 *   SR1 The sign-in service sends these people to the home page with an error in the address. They go
 *       on to the sign-in page, which says what happened, instead of a home page that says nothing.
 *   SR2 The words are ours. Text from the address is never shown, because anyone can write a link.
 */
export const SIGN_IN_NOTES = Object.freeze({
  expired:
    'That sign-in took too long, so it was stopped. Nothing was changed. Choose how you want to sign in and try again.',
  unfinished:
    'That sign-in did not finish. Nothing was changed. Choose how you want to sign in and try again.',
});

/** Where an unfinished sign-in goes next, or null for any other address. @param {URL} url */
export function signInReturn(url) {
  if (url.pathname !== '/' || !url.searchParams.get('error') || !url.searchParams.has('error_code')) return null;
  const expired = ['bad_oauth_state', 'flow_state_expired'].includes(url.searchParams.get('error_code') ?? '');
  return `/account?signin=${expired ? 'expired' : 'unfinished'}`;
}
/** @param {string | null} code */
export function signInNote(code) {
  return code && Object.hasOwn(SIGN_IN_NOTES, code) ? SIGN_IN_NOTES[/** @type {keyof typeof SIGN_IN_NOTES} */ (code)] : '';
}
