'use client';
// The front door (docs/FRONT_DOOR.md): the app and the website open on a living landscape, and a person
// gets from there to their own land in one step, whether or not anyone has started a co-op there and
// whether or not the place can be drawn (AN1 to AN4).
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { canPlace, whereNow, ask } from '@/lib/app-bridge.mjs';
import { MAP_NOTICE } from '@/lib/landscape-map.mjs';
import { townNear } from '@/lib/valley-towns.mjs';
import { ValleyPage } from '@/components/valley-page';
import type { Door, Places, Valley } from '@/server/valley';

export type Town = Places['towns'][number];
type Aim = { place: readonly number[]; close?: boolean } | null;
export type Way = {
  open: Door['open'];
  /** `place` is where the person tapped, when that is how the town was found. */
  town: (town: Town, place?: readonly number[]) => Promise<string>;
  coop: (id: string) => Promise<string>;
  /** AN3: the map alone, for a place that is in no list. */
  map: (place?: readonly number[]) => void;
};
const LAST = 'vergecommon-valley-last', MAP = 'map';
const ANYWHERE: Valley = {
  founding: '', coop: { id: '', name: 'a co-op for your place', member: null, steward: false, open: true, public: true, archived: false },
  plan: null, at: null, drawing: null, shown: { neighbors: 0, rings: [] }, town: false, members: 0, mine: [], together: null, added: [],
};
const places = async (query: string): Promise<Places | null> => { const r = await fetch(`/api/valley/places?${query}`).catch(() => null); return r?.ok ? ((await r.json().catch(() => null)) as Places | null) : null; };
/** AN1: the nearest town to a place. Only the place rounded to about ten kilometres leaves the device. */
export async function nearestTown([lon, lat]: readonly number[]): Promise<Town | null | undefined> {
  const found = await places(`near=${lon.toFixed(1)},${lat.toFixed(1)}`);
  return found ? townNear([lon, lat], found.towns) : undefined;
}

/** AN1: towns and co-ops as a person types. */
export function TownSearch({ pick, coop, busy, focus, label = 'Your town' }: { pick: (town: Town) => void; coop?: (id: string) => void; busy: boolean; focus?: boolean; label?: string }) {
  const [typed, setTyped] = useState(''), [found, setFound] = useState<(Places & { of: string }) | null>(null), [quiet, setQuiet] = useState(false), box = useRef<HTMLInputElement>(null);
  const text = typed.trim();
  useEffect(() => { if (focus) box.current?.focus(); }, [focus]);
  useEffect(() => {
    if (!text) return;
    let old = false;
    const timer = setTimeout(() => void places(`q=${encodeURIComponent(text)}`).then((value) => { if (!old) { setQuiet(!value); if (value) setFound({ ...value, of: text }); } }), 180);
    return () => { old = true; clearTimeout(timer); };
  }, [text]);
  const here = text && found ? found : null, fresh = here?.of === text;
  return (
    <>
      <input ref={box} aria-label={label} placeholder="Type your town" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoCapitalize="words" enterKeyHint="go" maxLength={60}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (fresh && here!.towns[0] && !busy) pick(here!.towns[0]); } }} />
      {here && (
        <div className="valley-towns">
          {coop && here.coops.map((c) => <button key={c.id} type="button" disabled={busy} onClick={() => coop(c.id)}><b>{c.name}</b><span>{c.place}</span></button>)}
          {here.towns.map((t) => <button key={t.label} type="button" disabled={busy} onClick={() => pick(t)}><b>{t.name}</b><span>{t.state}</span></button>)}
        </div>
      )}
      {fresh && !here!.towns.length && !here!.coops.length && <p className="valley-note" data-none>We do not have a town by that name. Find your land on the map instead.</p>}
      {text && quiet && <p role="alert" className="valley-error">No answer came back. Check your connection and try again.</p>}
    </>
  );
}

export function FindWoods({ way, close }: { way: Way; close?: () => void }) {
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const go = async (what: () => Promise<string>) => { if (busy) return; setBusy(true); setError(''); const wrong = await what(); if (wrong) { setError(wrong); setBusy(false); } };
  // OD3: pressed for, once. In the apps the phone itself says where it is
  const located = useSyncExternalStore(() => () => {}, canPlace, () => false);
  const here = () => void go(async () => {
      const at = await whereNow();
      if (!at) return 'Your position is not available. Type your town, or find your land on the map.';
      const town = await nearestTown(at);
      if (town === undefined) return 'No answer came back. Check your connection and try again.';
      if (town) return way.town(town, at);
      way.map(at);
      return '';
    });
  return (
    <div className="valley-find">
      <h1>Where is your land?</h1>
      <TownSearch busy={busy} focus={!!close} pick={(t) => void go(() => way.town(t))} coop={(id) => void go(() => way.coop(id))} />
      <div className="valley-row">
        <button type="button" className="valley-quiet" disabled={busy} onClick={() => way.map()}>Find it on the map</button>
        {located && <button type="button" className="valley-quiet" disabled={busy} onClick={here}>Use where I am now</button>}
        {close && <button type="button" className="valley-quiet" onClick={close}>Back</button>}
      </div>
      {busy && <output className="valley-note">Flying there…</output>}
      {error && <p role="alert" className="valley-error">{error}</p>}
      {way.open.length > 0 && <details className="valley-more"><summary>Landscapes neighbors have started</summary><div className="valley-towns">{way.open.slice(0, 6).map((c) => <button key={c.id} type="button" disabled={busy} onClick={() => void go(() => way.coop(c.id))}><b>{c.name}</b><span>{c.place}</span></button>)}</div></details>}
      <small>{MAP_NOTICE}{!located ? '' : ' If you use where you are now, we get it rounded to about 10 km, to look up your town.'}</small>
    </div>
  );
}

export function ValleyDoor({ door, signedIn, name, contact }: { door: Door; signedIn: boolean; name: string; contact: string | null }) {
  const [now, setNow] = useState<{ valley: Valley | null; aim: Aim; known: boolean; found: boolean; turn: number }>({ valley: door.map ? ANYWHERE : door.valley, aim: null, known: signedIn, found: !!door.map, turn: 0 });
  const remember = (path: string) => { try { localStorage.setItem(LAST, path); } catch { /* a private window opens on the first landscape again */ } };
  const load = useCallback(async (path: string, aim: Aim, found = true) => {
    const { status, value } = (await ask(path).catch(() => ({ status: 0, value: {} }))) as { status: number; value: Valley & { signedIn?: boolean; error?: string } };
    if (status !== 200) return value.error ?? 'No answer came back. Check your connection and try again.';
    setNow((n) => ({ valley: value, aim, known: value.signedIn === true, found, turn: n.turn + 1 }));
    remember(path);
    return '';
  }, []);
  const map = useCallback((place?: readonly number[]) => { setNow((n) => ({ ...n, valley: ANYWHERE, aim: place ? { place, close: true } : null, found: true, turn: n.turn + 1 })); remember(MAP); }, []);
  // FD2: someone who found their landscape before comes back to it. An address that names one goes first.
  useEffect(() => {
    if (door.asked) return;
    let last: string | null = null;
    try { last = localStorage.getItem(LAST); } catch { /* none kept */ }
    const back = last;
    if (back === MAP) void Promise.resolve().then(() => map());
    else if (back?.startsWith('/api/valley?')) void Promise.resolve().then(() => load(back, null));
  }, [load, map, door.asked]);
  const way: Way = {
    open: door.open,
    town: (t, place) => load(`/api/valley?town=${encodeURIComponent(t.label)}`, place ? { place, close: true } : { place: t.place }),
    coop: (id) => load(`/api/valley?coop=${id}`, null),
    map,
  };
  if (!now.valley) return <section className="panel valley-none"><FindWoods way={way} /></section>;
  return <ValleyPage key={`${now.valley.coop.id || now.valley.founding}/${now.turn}`} valley={now.valley} signedIn={now.known} name={name} contact={contact} way={way} aim={now.aim} found={now.found} invited={!!door.invited && now.turn === 0} named={door.asked || now.turn > 0} />;
}
