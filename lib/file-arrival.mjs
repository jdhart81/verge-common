// A file handed over by the window or app that opened this page, instead of saved and chosen again.
// Invariants (tests in tests/file-arrival.test.mjs):
//  FA1 the file passes between two windows on the person's own device. It is never put in an
//      address, never sent to a server (lib/waiting-file.mjs keeps it in this tab while the person signs in);
//  FA2 a file is taken only from the window that opened this page, or from this page's own window
//      (an app that shows this page inside itself). Every other window is ignored;
//  FA3 nothing opens by itself: the page names the file and who sent it, and the person decides;
//  FA4 what arrives is untrusted. It has one shape and a size limit, and then goes through the same
//      reader as a file the person chose;
//  FA5 this page tells its opener only that it can take a file, and that one arrived. Nothing else.
//
// The exchange: this page posts {land_file: 'ready', version: 1} to its opener. The opener answers
// with {land_file: 'file', version: 1, name, text}. This page posts {land_file: 'received'} back.
// An app has no opener: it waits for data-land-file="ready" on <html> (or the event
// 'land-file-ready') and posts the same message to the page's own window.
export const VERSION = 1;

/** FA4: the file in a message, or null when the message is anything else. */
export function readArrival(data, maxBytes) {
  if (!data || typeof data !== 'object' || data.land_file !== 'file' || data.version !== VERSION) return null;
  const {name, text} = data;
  if (typeof text !== 'string' || !text.trim() || typeof name !== 'string') return null;
  if (text.length > maxBytes) return {problem: `The file that arrived is larger than ${Math.round(maxBytes / 1e5) / 10} MB, so it was not taken.`};
  // Control and direction-changing characters go, so a name cannot disguise itself in the question.
  const clean = name.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, '').trim().slice(0, 120);
  return {name: clean || 'A file without a name', text};
}

/** Listens for one kind of message until stopped. onFile gets {name, text, from} or {problem, from}. */
export function listenForFile({maxBytes, onFile, win = window}) {
  const opener = win.opener && win.opener !== win ? win.opener : null;
  const say = (word, origin) => { try { opener?.postMessage({land_file: word, version: VERSION}, origin); } catch { /* the opener has gone */ } };
  const hear = event => {
    const own = event.source === win && event.origin === win.location.origin;
    if (!own && !(opener && event.source === opener)) return; // FA2
    const file = readArrival(event.data, maxBytes);
    if (!file) return;
    if (!own) say('received', event.origin);
    onFile({...file, from: own ? 'the app you are using' : event.origin.replace(/^https?:\/\//, '')});
  };
  win.addEventListener('message', hear);
  const root = win.document.documentElement;
  root.setAttribute('data-land-file', 'ready');
  win.dispatchEvent(new win.Event('land-file-ready'));
  say('ready', '*'); // FA5: who opened this page is not known yet, and the word tells it nothing
  return () => { win.removeEventListener('message', hear); root.removeAttribute('data-land-file'); };
}
