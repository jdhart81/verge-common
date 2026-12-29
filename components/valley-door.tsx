'use client';
// The front door (docs/FRONT_DOOR.md): the app and the website open on a living valley, and a person
// gets from there to their own woods in one step, whether or not anyone has started a co-op there.
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ask } from '@/lib/app-bridge.mjs';
import { TOWNS, townNear, townsLike } from '@/lib/valley-towns.mjs';
import { addressOf, ValleyPage } from '@/components/valley-page';
import type { Door, Valley } from '@/server/valley';

type Town = (typeof TOWNS)[number];
export type Way = {
  open: Door['open'];
  town: (town: Town) => Promise<string>;
  coop: (id: string) => Promise<string>;
  waiting: (valley: Valley, update: (value: Valley) => void) => ReactNode;
};
const LAST = 'vergecommon-valley-last';

export function FindWoods({ way, close, app }: { way: Way; close?: () => void; app: boolean }) {
  const [typed, setTyped] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const like = townsLike(typed) as Town[], box = useRef<HTMLInputElement>(null);
  useEffect(() => { if (close) box.current?.focus(); }, [close]);
  const go = async (what: () => Promise<string>) => { if (busy) return; setBusy(true); setError(''); const wrong = await what(); if (wrong) { setError(wrong); setBusy(false); } };
  const here = () => navigator.geolocation.getCurrentPosition(
    ({ coords }) => { const town = townNear([coords.longitude, coords.latitude]) as Town | null; if (town) void go(() => way.town(town)); else setError('You are outside the places we can draw so far. Type a town in Vermont or the Flathead in Montana.'); },
    () => setError('Your position is not available. Type your town instead.'), { timeout: 15000 });
  return (
    <form className="valley-find" onSubmit={(e) => { e.preventDefault(); if (like[0]) void go(() => way.town(like[0])); }}>
      <h1>Where are your woods?</h1>
      <input ref={box} aria-label="Your town" placeholder="Type your town" value={typed} onChange={(e) => { setTyped(e.target.value); setError(''); }} autoComplete="off" autoCapitalize="words" enterKeyHint="go" maxLength={60} />
      <div className="valley-towns">
        {like.map((t) => <button key={t.label} type="button" disabled={busy} onClick={() => void go(() => way.town(t))}><b>{t.name}</b><span>{t.state}</span></button>)}
        {!typed.trim() && way.open.slice(0, 4).map((c) => <button key={c.id} type="button" disabled={busy} onClick={() => void go(() => way.coop(c.id))}><b>{c.name}</b><span>{c.place}</span></button>)}
      </div>
      {typed.trim() && !like.length && <p className="valley-note">We can draw Vermont and the Flathead in Montana so far. More places are coming.</p>}
      {busy && <output className="valley-note">Flying there…</output>}
      {error && <p role="alert" className="valley-error">{error}</p>}
      <div className="valley-row">
        {!app && <button type="button" className="valley-quiet" disabled={busy} onClick={here}>Use where I am now</button>}
        {close && <button type="button" className="valley-quiet" onClick={close}>Back</button>}
      </div>
      {!app && <small>Where you are is matched to a town on this device and is not sent to us.</small>}
    </form>
  );
}

/** FD3: a town whose valley is being drawn for the first time. */
function Drawing({ valley, update, back }: { valley: Valley; update: (value: Valley) => void; back: () => void }) {
  const failed = valley.drawing?.state === 'failed' || valley.drawing?.state === 'none', town = valley.founding!.split(',')[0];
  useEffect(() => {
    if (failed) return;
    const timer = setInterval(() => void ask(addressOf(valley)).then(({ status, value }) => { if (status === 200) update(value as Valley); }).catch(() => {}), 5000);
    return () => clearInterval(timer);
  }, [failed, valley, update]);
  return (
    <section className="panel valley-none" data-drawing={failed ? 'no' : 'yes'}>
      <h1>{failed ? `We cannot draw ${town} yet` : `Drawing the valley around ${town}`}</h1>
      <output>{failed ? (valley.drawing?.why ?? 'This site does not draw valleys.') : `You are the first person to ask for ${town}. We are reading its streams, lakes and hills from public maps. It usually takes a minute or two, and longer when those maps are slow.`}</output>
      <button type="button" className="valley-quiet" onClick={back}>Pick another town</button>
    </section>
  );
}

export function ValleyDoor({ door, signedIn, name, contact }: { door: Door; signedIn: boolean; name: string; contact: string | null }) {
  const [now, setNow] = useState<{ valley: Valley | null; aim: readonly number[] | null; known: boolean }>({ valley: door.valley, aim: null, known: signedIn });
  const load = useCallback(async (path: string, aim: readonly number[] | null) => {
    const { status, value } = (await ask(path).catch(() => ({ status: 0, value: {} }))) as { status: number; value: Valley & { signedIn?: boolean; error?: string } };
    if (status !== 200) return value.error ?? 'No answer came back. Check your connection and try again.';
    setNow({ valley: value, aim, known: value.signedIn === true });
    try { localStorage.setItem(LAST, path); } catch { /* a private window opens on the first valley again */ }
    return '';
  }, []);
  // FD2: someone who found their valley before comes back to it
  useEffect(() => { let last: string | null = null; try { last = localStorage.getItem(LAST); } catch { /* none kept */ } if (last?.startsWith('/api/valley?')) { const back = last; void Promise.resolve().then(() => load(back, null)); } }, [load]);
  const way: Way = {
    open: door.open,
    town: (t) => load(`/api/valley?town=${encodeURIComponent(t.label)}`, t.place),
    coop: (id) => load(`/api/valley?coop=${id}`, null),
    waiting: (valley, update) => <Drawing valley={valley} update={update} back={() => setNow({ valley: null, aim: null, known: now.known })} />,
  };
  if (!now.valley) return <section className="panel valley-none"><FindWoods way={way} app={false} /></section>;
  return <ValleyPage key={now.valley.coop.id || now.valley.founding} valley={now.valley} signedIn={now.known} name={name} contact={contact} way={way} aim={now.aim} />;
}
