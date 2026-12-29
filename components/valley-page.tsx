'use client';
// "Pick your part of the valley" (docs/PICK_YOUR_PART.md): see the valley's path, find your woods in
// it, tap the pieces you are open to adding. The website and both phone apps show this same page.
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { ask, insideApp, tellApp } from '@/lib/app-bridge.mjs';
import { draftText } from '@/lib/boundary-editor.mjs';
import { drawWords } from '@/lib/draw-land.mjs';
import { KINDS } from '@/lib/living-valley.mjs';
import { OPEN_PART_NOTE } from '@/lib/open-part.mjs';
import { outlineAt, outlineForDraft, parcelBox, parcelQuery, parcelsFromAnswer, parcelSource, parcelsNotice } from '@/lib/public-parcels.mjs';
import { QUICK_CONFIRM } from '@/lib/quick-start.mjs';
import { acresWords, awayFrom, joinsUp, landM2, onSide, partM2, pieceAt, piecesMark, sidesWords, smallestThatJoins, startSmall, valleyPieces } from '@/lib/valley-part.mjs';
import type { ValleyPlan } from '@/lib/valley-plan.mjs';
import { aerialPhoto, PHOTO_CREDIT, PHOTO_NOTICE } from '@/lib/valley-photo.mjs';
import { TOWNS } from '@/lib/valley-towns.mjs';
import { TOPICS, understand } from '@/lib/valley-words.mjs';
import type { createValleyScene } from '@/lib/valley-scene.mjs';
import type { Valley, ValleyLand } from '@/server/valley';
import { FindWoods, type Way } from '@/components/valley-door';
import { ValleyStart } from '@/components/valley-start';
import './valley-page.css';

type Pieces = NonNullable<ReturnType<typeof valleyPieces>>;
type Place = [number, number];
type Draft = { ring: number[][]; picks: number[]; landId?: string; version: string };
type Outline = { ring: number[][]; holes: number; pieces: number };
type Step = 'valley' | 'find' | 'place' | 'draw' | 'pick' | 'about' | 'done' | 'know';
type Kind = keyof typeof KINDS;
type Action = { do: string; side?: string; topic?: string };
type SceneTap = { place: Place; x: number; y: number; close: boolean };

const SMALL = 'It shows how woods lie on the land and whether they join. It does not show that any animal uses them.';
const near = (metres: number) => `${Math.round(metres * 3.281 / 100) * 100} feet`;
const never = () => () => {};
const storage = (spot: string) => `vergecommon-valley-${spot}`;
/** Where a valley is asked for: by its co-op, or by its town before it has one. */
export const addressOf = (v: Valley, path = '/api/valley') => `${path}?${v.coop.id ? `coop=${v.coop.id}` : `town=${encodeURIComponent(v.founding ?? '')}`}`;
function kept(spot: string): Draft | null {
  try { const v = JSON.parse(localStorage.getItem(storage(spot)) ?? 'null'); return v && Array.isArray(v.ring) && Array.isArray(v.picks) ? v : null; } catch { return null; }
}
function keep(spot: string, draft: Draft | null) {
  try { if (draft) localStorage.setItem(storage(spot), JSON.stringify(draft)); else localStorage.removeItem(storage(spot)); } catch { /* private window: the choice lasts while the page is open */ }
}

/** `way` leads to other valleys (docs/FRONT_DOOR.md); `aim` is the town a person asked for. */
export function ValleyPage({ valley: first, signedIn, name, contact, way, aim }: { valley: Valley; signedIn: boolean; name: string; contact: string | null; way?: Way; aim?: readonly number[] | null }) {
  const [valley, setValley] = useState(first), [known, setKnown] = useState(signedIn);
  const [plan, setPlan] = useState<ValleyPlan | null>(null), [trouble, setTrouble] = useState('');
  const [step, setStep] = useState<Step>('valley');
  const [land, setLand] = useState<{ ring: number[][]; pieces: Pieces; landId?: string; name?: string } | null>(null);
  const [picks, setPicks] = useState<number[]>([]);
  const [place, setPlace] = useState<Place | null>(null);
  const [lines, setLines] = useState<Outline[] | null>(null);
  const [draft, setDraft] = useState<Place[]>([]);
  const [said, setSaid] = useState(''), [years, setYears] = useState(0), [pointing, setPointing] = useState(false);
  const [kind, setKind] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [waiting, setWaiting] = useState<Draft | null>(null);
  const host = useRef<HTMLDivElement>(null), card = useRef<HTMLElement>(null), north = useRef<HTMLDivElement>(null);
  const scene = useRef<Awaited<ReturnType<typeof createValleyScene>> | null>(null);
  const tap = useRef<(t: SceneTap) => void>(() => {});
  const coopId = valley.coop.id, spot = coopId || valley.founding!, app = useSyncExternalStore(never, insideApp, () => false);

  // The app keeps the sign-in, so inside it the page asks who is here once it has opened
  useEffect(() => {
    void Promise.resolve().then(() => setWaiting(kept(first.coop.id || first.founding!)));
    if (!insideApp()) return;
    void ask(addressOf(first)).then(({ status, value }: { status: number; value: Valley & { signedIn?: boolean } }) => {
      if (status === 200) { setValley(value); setKnown(value.signedIn === true); }
    });
  }, [first]);

  const slug = valley.plan?.slug, version = valley.plan?.version;
  useEffect(() => {
    if (!slug || !host.current) return;
    let gone = false, made: Awaited<ReturnType<typeof createValleyScene>> | null = null;
    void (async () => {
      try {
        const [answer, { createValleyScene }] = await Promise.all([fetch(`/api/valley/plan?slug=${slug}&v=${encodeURIComponent(version ?? '')}`), import('@/lib/valley-scene.mjs')]);
        if (!answer.ok) throw new Error('plan');
        const value = (await answer.json()) as ValleyPlan;
        if (gone || !host.current) return;
        made = await createValleyScene(host.current, value, { calm: matchMedia('(prefers-reduced-motion: reduce)').matches, label: `A 3D model of ${value.place} with the planned path of woods in green. Every step is also in the panel beside it.`, names: TOWNS.filter(({ place: [x, y] }) => x > value.box[0] && x < value.box[2] && y > value.box[1] && y < value.box[3]).map((x) => ({ text: x.name, place: x.place })), photo: aerialPhoto, onTap: (t: SceneTap) => tap.current(t), onTurn: (a: number) => { if (north.current) north.current.style.transform = `rotate(${a}rad)`; } });
        if (gone) { made.destroy(); return; }
        scene.current = made;
        (window as unknown as { vergeValley?: unknown }).vergeValley = made;
        setPlan(value);
        if (aim) setTimeout(() => { if (!gone) made?.over(aim as Place); }, 2600);
      } catch (e) {
        if (!gone) setTrouble((e as Error).message === 'plan' ? 'The valley could not be loaded. Check your connection and reload the page.' : 'This browser cannot draw the valley in 3D. Try another browser, or a newer phone or computer.');
      }
    })();
    return () => { gone = true; made?.destroy(); scene.current = null; };
  }, [slug, version, aim]);

  const parts = useMemo(() => valley.mine.filter((l) => l.part?.current), [valley]);
  useEffect(() => { scene.current?.setPlaces(parts.map((l) => [0, 1].map((k) => l.ring.slice(1).reduce((t, p) => t + p[k], 0) / (l.ring.length - 1)))); }, [parts, plan]);
  useEffect(() => { scene.current?.setShown(valley.shown.rings); }, [valley.shown, plan]);
  useEffect(() => { card.current?.scrollTo?.(0, 0); }, [step, said]);

  const openLand = useCallback((ring: number[][], from: { landId?: string; name?: string; picks?: number[]; done?: boolean } = {}) => {
    if (!plan || !scene.current) return;
    const pieces = valleyPieces(ring, plan) as Pieces | null;
    if (!pieces) { setError('That land reaches past the edge of this valley’s plan.'); return; }
    const chosen = (from.picks ?? []).filter((n) => n < pieces.pieces.length);
    setLand({ ring, pieces, landId: from.landId, name: from.name }); setPicks(chosen); setLines(null); setDraft([]); setSaid(''); setError(''); setPointing(false);
    scene.current.openLand(ring, pieces); scene.current.show({ picks: chosen, done: !!from.done });
    setStep(from.done ? 'done' : 'pick');
  }, [plan]);
  const choose = (next: number[], words = '') => { setPicks(next); setSaid(words); setPointing(false); scene.current?.show({ picks: next, done: false }); };
  const openMine = (l: ValleyLand) => openLand(l.ring, { landId: l.landId, name: l.name, picks: l.part?.current ? l.part.picks : [], done: !!l.part?.current });
  // A choice not added yet is kept on this device, so a closed page or a turned phone loses nothing
  useEffect(() => { if (step === 'pick' && land && plan && picks.length) keep(spot, { ring: land.ring, picks, version: plan.version, ...(land.landId ? { landId: land.landId } : {}) }); }, [step, land, plan, picks, spot]);
  const home = () => { setWaiting(kept(spot)); setStep('valley'); setLand(null); setPlace(null); setLines(null); setDraft([]); setError(''); setSaid(''); setPointing(false); scene.current?.home(); };

  const goTo = (at: Place) => { setPlace(at); setLines(null); setDraft([]); setError(''); setStep('place'); scene.current?.openPlace(at); };
  // PP1 (lib/public-parcels.mjs): asked for only after the button beside the notice is pressed
  const showLines = async (at: Place) => {
    const source = parcelSource(at);
    if (!source) return;
    setBusy(true); setError('');
    try {
      const r = await fetch(parcelQuery(source, parcelBox(at)), { referrerPolicy: 'no-referrer', credentials: 'omit' });
      const { outlines } = parcelsFromAnswer(await r.json()) as { outlines: Outline[] };
      if (!outlines.length) throw new Error('none');
      setLines(outlines); scene.current?.show({ outlines: outlines.map((o) => o.ring) });
    } catch { setError('The property lines did not load. Try again, or draw your land yourself.'); }
    setBusy(false);
  };
  const takeOutline = (outline: Outline) => {
    try { openLand([...outlineForDraft(outline).points, outlineForDraft(outline).points[0]]); } catch (e) { setError((e as Error).message); }
  };

  // The page's other steps go to the same address as a part, which both phone apps already allow
  const change = async (body: Record<string, unknown>, words = '') => {
    if (busy) return;
    setBusy(true); setError('');
    const { status, value } = (await ask('/api/valley/part', { method: 'POST', body: { ...body, coopId, requestId: crypto.randomUUID() } }).catch(() => ({ status: 0, value: {} }))) as { status: number; value: Valley & { error?: string } };
    setBusy(false);
    if (status !== 200) { setError(value.error ?? 'No answer came back. Check your connection and try again.'); return; }
    setValley(value); setSaid(words);
  };

  const tapped = (t: SceneTap) => {
    if (!plan) return;
    if (step === 'valley' && !t.close) return goTo(t.place);
    if (step === 'place') {
      if (lines) { const i = outlineAt(lines, t.place); if (i >= 0) return takeOutline(lines[i]); }
      const again = !!lines;
      goTo(t.place);
      if (again) void showLines(t.place);
      return;
    }
    if (step === 'draw') { const next = [...draft, t.place.map((n) => Number(n.toFixed(6))) as Place]; setDraft(next); scene.current?.show({ draft: next }); return; }
    if (step === 'know' && kind && land?.landId) { void change({ do: 'mark', landId: land.landId, kind, place: t.place.map((n) => Number(n.toFixed(6))) }, `Added: ${KINDS[kind].one.toLowerCase()}. Tap again for another.`); return; }
    if (step === 'pick' && land) {
      if (pointing) {
        const left = awayFrom(land.pieces, t.place, plan), out = land.pieces.pieces.length - left.length;
        scene.current?.show({ spot: t.place, spotMetres: 91 });
        return choose(left, out ? `I left out ${out === 1 ? 'the piece' : `the ${out} pieces`} within ${near(91)} of there, and picked the rest.` : `Every piece is already more than ${near(91)} from there, so I picked them all.`);
      }
      const k = pieceAt(land.pieces, t.x, t.y);
      if (k >= 0) choose(picks.includes(k) ? picks.filter((x) => x !== k) : [...picks, k].sort((a, b) => a - b));
    }
  };

  useEffect(() => { tap.current = tapped; });

  const act = (a: Action) => {
    if (!land) return;
    const p = land.pieces, all = p.pieces.map((x) => x.id), size = (ids: number[]) => acresWords(partM2(p, ids));
    scene.current?.show({ spot: null });
    if (a.do === 'tell') { setSaid(TOPICS[a.topic as keyof typeof TOPICS]); return; }
    if (a.do === 'all') return choose(all, `That is every piece of the path on your land, about ${size(all)} acres.`);
    if (a.do === 'none') return choose([], 'Cleared. Nothing is picked.');
    if (a.do === 'small') { const s = startSmall(p); return choose(s, `Then begin with one: about ${size(s)} acres where the path comes onto your land. You can add more any time.`); }
    if (a.do === 'least') {
      const s = smallestThatJoins(p) as number[] | null;
      if (s) return choose(s, `About ${size(s)} acres is the least that still carries the path across your land.`);
      const one = startSmall(p);
      return choose(one, 'The path only reaches one side of your land, so one piece is enough to join it.');
    }
    if (a.do === 'away') { setPointing(true); setSaid(`Tap the place on the map. I will leave out the pieces within ${near(91)} of it.`); return; }
    const there = onSide(p, a.side!) as number[], ids = a.do === 'only_side' ? there : all.filter((x) => !there.includes(x));
    choose(ids, ids.length ? `Picked ${a.do === 'only_side' ? `the ${a.side} side` : `everything but the ${a.side} side`}: about ${size(ids)} acres.` : `The path does not run on the ${a.side} side of your land.`);
  };

  const added = (value: Valley, landId?: string) => {
    keep(spot, null); setWaiting(null); setValley(value); setKnown(true);
    const mine = value.mine.find((l) => (landId ? l.landId === landId : l.part?.current && JSON.stringify(l.part.picks) === JSON.stringify(picks))) ?? value.mine.at(-1);
    if (mine) setLand((l) => l && { ...l, landId: mine.landId, name: mine.name });
    setStep('done'); setPointing(false); scene.current?.show({ picks, done: true, spot: null }); scene.current?.settle();
  };
  const request = useRef({ key: '', id: '' });
  const save = async (extra: { name?: string; confirmed?: boolean; memberName?: string } = {}) => {
    if (!land || !plan || busy) return;
    setBusy(true); setError('');
    const body = { ...(coopId ? { coopId } : { town: valley.founding, join: 'start' }), version: plan.version, mark: piecesMark(land.pieces), picks, ...(land.pieces.pieces.length ? {} : { beside: true }), locale: navigator.language, ...(land.landId ? { landId: land.landId } : { ring: land.ring }), ...extra };
    const key = JSON.stringify(body);
    if (request.current.key !== key) request.current = { key, id: crypto.randomUUID() };
    const { status, value } = (await ask('/api/valley/part', { method: 'POST', body: { ...body, requestId: request.current.id } }).catch(() => ({ status: 0, value: {} }))) as { status: number; value: Valley & { error?: string } };
    setBusy(false);
    if (status === 401) { setKnown(false); setError('Sign in again to add your part. Your choice is kept on this device.'); return; }
    if (status !== 200) { setError(value.error ?? 'No answer came back. Check your connection and try again.'); return; }
    if (value.coop.member === 'pending') { const d = { ring: land.ring, picks, version: plan.version }; keep(spot, d); setWaiting(d); setValley(value); return; }
    added(value, land.landId);
  };
  const own = land?.landId ? valley.mine.find((l) => l.landId === land.landId) : undefined;
  useEffect(() => { if (step === 'know' || step === 'done') scene.current?.show({ marks: own?.marks ?? [] }); }, [own, step]);
  const takeBack = async () => {
    if (!land?.landId || busy) return;
    setBusy(true); setError('');
    const { status, value } = (await ask('/api/valley/part', { method: 'POST', body: { coopId, landId: land.landId, takeBack: true, requestId: crypto.randomUUID() } }).catch(() => ({ status: 0, value: {} }))) as { status: number; value: Valley & { error?: string } };
    setBusy(false);
    if (status !== 200) { setError(value.error ?? 'No answer came back. Try again.'); return; }
    keep(spot, null); setWaiting(null); setValley(value); choose([], 'Your part is taken back. Nothing is added for this land.'); setStep('pick');
  };
  const next = () => {
    if (!land || !plan) return;
    if (!land.landId) keep(spot, { ring: land.ring, picks, version: plan.version });
    if (known && land.landId && valley.coop.member === 'active') void save();
    else { setError(''); setStep('about'); }
  };

  const title = 'One valley, one living path';
  if (!valley.plan && valley.founding) return way!.waiting(valley, setValley);
  if (!valley.plan)
    return <ValleyStart valley={valley} known={known} busy={busy} error={error} contact={contact} start={(body) => void change({ do: 'start', ...body })} update={setValley} />;

  const j = land ? joinsUp(land.pieces, picks) : null;
  const sum = land && picks.length > 0 && (
    <>
      <div className="valley-sum"><b>{acresWords(partM2(land.pieces, picks))}</b><span>{step === 'done' ? 'acres you are open to adding' : `of about ${acresWords(landM2(land.pieces))} acres picked`}</span></div>
      <p className={`valley-join${j!.ok ? '' : ' gap'}`} data-joined={j!.ok}><i aria-hidden="true" />
        <span>{j!.ok ? (land.pieces.ways.length < 2 || j!.sides.length < 2 ? 'It joins the path.' : j!.sides.length === 2 ? `The path holds across your land, from the ${j!.sides[0]} to the ${j!.sides[1]}.` : `The path holds across your land, to the ${sidesWords(j!.sides)}.`) : `There is a gap. The path runs on to the ${sidesWords(j!.missing.length ? j!.missing : j!.all)}.`}</span></p>
    </>
  );
  const slider = land && picks.length > 0 && (
    <div className="valley-time"><label htmlFor="valley-years"><span>See it grow</span><span>{years ? `${years} years on` : 'Today'}</span></label>
      <input id="valley-years" type="range" min={0} max={150} step={5} value={years} onChange={(e) => { setYears(+e.target.value); scene.current?.setYears(+e.target.value); }} /></div>
  );
  const shareValley = async () => {
    const url = `${location.origin}${addressOf(valley, '/valley/')}`, text = `See the path through ${plan?.place ?? 'our valley'}, and where your woods fit in it.`;
    if (tellApp('share', { url, text })) return;
    try { if (navigator.share) await navigator.share({ title: valley.coop.name, text, url }); else { await navigator.clipboard.writeText(`${text}\n${url}`); setSaid('The link is copied. Paste it in a message to a neighbor.'); } } catch { /* closed without sharing */ }
  };
  const signInPath = `/signin-with-chatgpt?return_to=${encodeURIComponent(addressOf(valley, '/valley/'))}`;
  const words = drawWords(draftText(draft));

  return (
    <div className={`valley-stage${app ? ' valley-app' : ''}`} data-step={step} data-ready={!!plan}>
      <div className="valley-scene" ref={host} />
      {!plan && !trouble && <output className="valley-wait">Drawing the valley…</output>}
      {trouble && <p role="alert" className="valley-wait">{trouble}</p>}
      {plan && (
        <div className="valley-tools">
          <button type="button" aria-label="Closer" onClick={() => scene.current?.zoom(0.75)}>+</button>
          <button type="button" aria-label="Farther" onClick={() => scene.current?.zoom(1.33)}>−</button>
          <div className="valley-north" ref={north} aria-hidden="true"><i />N</div>
          {step !== 'valley' && <button type="button" className="wide" onClick={home}>Whole valley</button>}
        </div>
      )}
      <div className="valley-side">
        <section className="valley-card" ref={card} aria-live="polite">
          {step === 'valley' && (
            <>
              <h1>{parts.length ? 'Your part is on the map' : valley.founding ? `Be the first in ${valley.founding.split(',')[0]}` : title}</h1>
              {!parts.length && <p>{valley.founding ? 'These are the woods yours could join.' : 'Where woods could grow old and stay joined.'} {aim || !way ? 'Tap the valley where yours are.' : 'Live here? Tap your woods.'}</p>}
              {valley.coop.member === 'pending' && <p className="valley-note">A steward of {valley.coop.name} is looking at your request to join. Your choice is kept on this device until then.</p>}
              {valley.mine.map((l) => <button key={l.landId} type="button" className="valley-go" disabled={!plan} onClick={() => openMine(l)}>{l.part?.current ? `See my part of ${l.name}` : l.part ? `Pick again on ${l.name}` : `Open ${l.name}`}</button>)}
              {valley.mine.some((l) => l.part && !l.part.current) && <p className="valley-note">Your outline or the plan changed since you picked, so your part is on hold until you pick again.</p>}
              {waiting && plan && waiting.version === plan.version && !valley.mine.some((l) => l.landId === waiting.landId && l.part?.current) && <button type="button" className="valley-go" onClick={() => openLand(waiting.ring, waiting)}>Go on where I left off</button>}
              {parts.length > 0 && <p className="valley-hint">Or tap the valley to look at another place.</p>}
              {way && <button type="button" className={valley.mine.length || waiting || aim ? 'valley-quiet' : 'valley-go'} onClick={() => setStep('find')}>{aim ? 'Another town' : valley.mine.length ? 'Find another place' : 'Find my woods'}</button>}
              {!app && plan && typeof navigator !== 'undefined' && 'geolocation' in navigator && (aim || !way) && (
                <button type="button" className="valley-quiet" onClick={() => navigator.geolocation.getCurrentPosition(
                  ({ coords }) => { const { longitude: x, latitude: y } = coords, b = plan.box; if (x > b[0] && x < b[2] && y > b[1] && y < b[3]) goTo([x, y]); else setError('You are outside this valley right now. Tap the map where your woods are.'); },
                  () => setError('Your position is not available. Tap the map where your woods are.'), { enableHighAccuracy: true, timeout: 15000 })}>I am on my land now</button>
              )}
              <small className="valley-photo-note">{PHOTO_NOTICE}</small>
              {said && <output className="valley-note">{said}</output>}
              <details className="valley-more"><summary>About this valley</summary>
                <p>The path is still a plan. It becomes real one owner at a time.</p>
                {plan?.living && <p className="valley-note" data-living><b>First drawing.</b> The engine drew it from public maps and nobody has checked it yet. What you and your neighbors add makes it better.</p>}
                {valley.added.length > 0 && (
                  <><b>Added by neighbors ({valley.added.length})</b>
                    <ul>{valley.added.map((x) => <li key={x.landId}>{x.name}: {x.current ? `about ${acresWords(x.areaM2)} of ${acresWords(x.ofM2)} acres` : 'on hold until they pick again'}</li>)}</ul><small>You see this because you are a steward.</small></>
                )}
                <button type="button" className="valley-quiet" onClick={() => void shareValley()}>Share this valley</button>
                {!app && (valley.coop.member === 'active' || valley.town) && plan && <Link className="valley-quiet valley-link" href={`/valley/town/?coop=${coopId}`}>The page for our town</Link>}
                {plan && <small>{valley.founding ? '' : `${valley.coop.name}. `}{plan.title}, {plan.living ? 'first drawing, not reviewed' : `reviewed ${plan.reviewed}`}. The trees are drawn far larger than life. {SMALL} {plan.credit}</small>}
              </details>
              {valley.together && <p className="valley-note" data-together>{valley.together.neighbors} neighbors have added about {acresWords(valley.together.areaM2)} acres so far.</p>}
              {valley.shown.neighbors > 0 && <p className="valley-note" data-shown>The parts in gold are what {valley.shown.neighbors} of them agreed to show.</p>}
            </>
          )}
          {step === 'find' && way && <FindWoods way={way} close={() => setStep('valley')} app={app} />}
          {step === 'place' && place && (
            <>
              <h1>{lines ? 'Tap inside your land' : 'Is your land here?'}</h1>
              {lines ? <p>The white lines are public property lines. If you do not see yours, tap closer to it.</p> : <p>{parcelSource(place) ? 'Show the property lines and tap yours, or draw it yourself.' : 'Draw your land by tapping its corners.'} Not here? Tap the map to move.</p>}
              {parcelSource(place) && !lines && <button type="button" className="valley-go" disabled={busy} onClick={() => void showLines(place)}>{busy ? 'Asking for the lines…' : 'Show property lines'}</button>}
              <button type="button" className={parcelSource(place) ? 'valley-quiet' : 'valley-go'} onClick={() => { setStep('draw'); setLines(null); setError(''); scene.current?.show({ outlines: [], draft: [] }); }}>Draw it myself</button>
              {parcelSource(place) && <small>{lines ? `These are tax-map lines, not a survey. Source: ${parcelSource(place)!.credit}.` : parcelsNotice(parcelSource(place)!)}</small>}
              <small className="valley-photo-note">{PHOTO_CREDIT}</small>
            </>
          )}
          {step === 'draw' && (
            <>
              <h1>Draw your land</h1>
              <p>{words.text.replace(' Drag a corner to move it, or tap to add another.', ' Tap to add another, or use this outline.')}</p>
              <button type="button" className="valley-go" disabled={!words.ready} onClick={() => openLand([...draft, draft[0]])}>Use this outline</button>
              <div className="valley-row"><button type="button" className="valley-quiet" disabled={!draft.length} onClick={() => { const d = draft.slice(0, -1); setDraft(d); scene.current?.show({ draft: d }); }}>Undo last corner</button><button type="button" className="valley-quiet" onClick={() => place && goTo(place)}>Cancel</button></div>
              <small>Your outline stays on this device until you add your part.</small>
            </>
          )}
          {step === 'pick' && land && !land.pieces.pieces.length && (
            <>
              <h1>Your woods are beside the path</h1>
              <p>It runs past to the {land.pieces.toward}. Woods like yours are what it leans on: a hedge or a strip of trees can tie them in.</p>
              {land.landId ? <p className="valley-note">{land.name ?? 'Your land'} is in {valley.coop.name}.</p> : <button type="button" className="valley-go" onClick={next}>{valley.founding ? `Start ${valley.coop.name}` : `Join ${valley.coop.name}`}</button>}
              <button type="button" className="valley-quiet" onClick={home}>Look somewhere else</button>
            </>
          )}
          {step === 'pick' && land && land.pieces.pieces.length > 0 && (
            <>
              <h1>{picks.length ? 'Your part' : 'The path runs through your land'}</h1>
              {sum || <p>Tap the gold pieces you would be open to leaving to grow old. You can change your mind.</p>}
              <div className="valley-guide">
                <p data-said>{said || 'Or say what matters to you.'}</p>
                <div className="valley-chips">
                  <button type="button" onClick={() => act({ do: 'least' })}>Smallest part that joins up</button>
                  <button type="button" aria-pressed={pointing} onClick={() => act({ do: 'away' })}>Keep away from a place</button>
                  <button type="button" onClick={() => act({ do: 'all' })}>All of it</button>
                  {picks.length > 0 && <button type="button" onClick={() => act({ do: 'none' })}>Clear</button>}
                </div>
                <Words act={act} signedIn={known} say={setSaid} />
              </div>
              {slider}
              <div className="valley-add"><button type="button" className="valley-go" disabled={!picks.length || busy} onClick={next}>{busy ? 'Saving…' : 'Add my part'}</button></div>
              <details className="valley-more"><summary>Pick from a list</summary>
                {land.pieces.pieces.map((p) => (
                  <label key={p.id}><input type="checkbox" checked={picks.includes(p.id)} onChange={() => choose(picks.includes(p.id) ? picks.filter((x) => x !== p.id) : [...picks, p.id].sort((a, b) => a - b))} /><span>Piece {p.id + 1}, {p.side} side, about {acresWords(partM2(land.pieces, [p.id]))} acres</span></label>
                ))}
              </details>
              <small>{OPEN_PART_NOTE} {SMALL}</small>
            </>
          )}
          {step === 'about' && land && (
            valley.coop.member === 'pending' ? (
              <>
                <h1>Your request is with a steward</h1>
                <p>Your choice is kept on this device. Once {valley.coop.name} lets you in, open this page again and press “Go on where I left off”.</p>
                <button type="button" className="valley-go" onClick={home}>Back to the valley</button>
              </>
            ) : !known ? (
              <>
                <h1>{land.pieces.pieces.length ? 'Sign in to add your part' : `Sign in to ${valley.founding ? 'start' : 'join'} ${valley.coop.name}`}</h1>
                {sum}
                <p>Your choice is kept on this device, so you come straight back to it.</p>
                {app ? <button type="button" className="valley-go" onClick={() => tellApp('signin')}>Sign in or create an account</button> : <a className="valley-go" target="_top" href={signInPath}>Sign in or create an account</a>}
                <button type="button" className="valley-quiet" onClick={() => setStep('pick')}>{land.pieces.pieces.length ? 'Change my part' : 'Back'}</button>
              </>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget), v = (k: string) => { const x = f.get(k); return typeof x === 'string' ? x : ''; }; void save({ ...(land.landId ? {} : { name: v('land'), confirmed: f.get('confirmed') === 'on' }), ...(valley.coop.member ? {} : { memberName: v('member') }) }); }}>
                <h1>{valley.founding ? `Start ${valley.coop.name}` : land.pieces.pieces.length ? 'Add your part' : `Join ${valley.coop.name}`}</h1>
                {valley.founding && <p className="valley-note">You are the first here. This starts a <b>public co-op</b> for {valley.founding}, so neighbors can find it and join. The name and outline of your land stay private.</p>}
                {sum}
                {!land.landId && <label className="valley-field">What do you call this land?<input name="land" required maxLength={100} placeholder="Back woods" autoComplete="off" /></label>}
                {!valley.coop.member && !valley.founding && <label className="valley-field">Your name in {valley.coop.name}<input name="member" required maxLength={80} defaultValue={name} autoComplete="name" /></label>}
                {!land.landId && <label className="valley-check"><input type="checkbox" name="confirmed" required /><span>{QUICK_CONFIRM}</span></label>}
                <button type="submit" className="valley-go" disabled={busy}>{busy ? 'Saving…' : valley.founding ? (land.pieces.pieces.length ? `Start ${valley.coop.name} with my part` : `Start ${valley.coop.name}`) : valley.coop.member ? 'Add my part' : valley.coop.open ? (land.pieces.pieces.length ? 'Join and add my part' : 'Join') : 'Ask to join'}</button>
                <button type="button" className="valley-quiet" disabled={busy} onClick={() => setStep('pick')}>{land.pieces.pieces.length ? 'Change my part' : 'Back'}</button>
                <small>{valley.coop.member || valley.coop.open ? '' : 'A steward lets new members in. Your outline and your choice stay on this device until then. '}{TOPICS.seen} {OPEN_PART_NOTE}</small>
              </form>
            )
          )}
          {step === 'done' && land && (
            <>
              <h1>{first.founding ? `You started ${valley.coop.name}` : !land.pieces.pieces.length ? `You are in ${valley.coop.name}` : j!.ok ? 'You joined the path' : 'You started the path here'}</h1>
              {sum}
              <p>{!land.pieces.pieces.length ? `The path runs past you to the ${land.pieces.toward}. The neighbor on that side is the one to ask.` : j!.missing.length ? `The next piece is next door, to the ${sidesWords(j!.missing)}.` : j!.all.length ? `The path goes on next door, to the ${sidesWords(j!.all)}.` : 'Every part your neighbors add makes the path longer.'}</p>
              {app ? <button type="button" className="valley-go" onClick={() => tellApp('invite', { coop: coopId })}>Ask that neighbor</button> : <Link className="valley-go" href="/home/#invite">Ask that neighbor</Link>}
              {own?.part && (own.part.shown ? (
                <p className="valley-note" data-show="yes">Your part is on the model for your neighbors and your town, with no name. <button type="button" className="valley-quiet" disabled={busy} onClick={() => void change({ do: 'show', landId: own.landId, show: false }, 'It is private again.')}>Make it private</button></p>
              ) : (
                <div className="valley-guide" data-show="no">
                  <p>May we draw your part on the co-op’s model, and use its shape in the plan for your town? No name is shown, and only once three neighbors say yes. You can say no later.</p>
                  <div className="valley-chips"><button type="button" disabled={busy} onClick={() => void change({ do: 'show', landId: own.landId, show: true }, 'Thank you. Your part counts toward the plan.')}>Yes, show my part</button></div>
                </div>
              ))}
              {own && <button type="button" className="valley-quiet" onClick={() => { setKind(null); setSaid(''); setStep('know'); }}>Add what you know about this land{own.marks.length ? ` (${own.marks.length})` : ''}</button>}
              {slider}
              <div className="valley-row">
                <button type="button" className="valley-quiet" onClick={() => { scene.current?.show({ done: false }); setSaid(''); setStep('pick'); }}>{land.pieces.pieces.length ? 'Change my part' : 'Back'}</button>
                {land.landId && own?.part && <button type="button" className="valley-quiet" disabled={busy} onClick={() => void takeBack()}>{busy ? 'Saving…' : 'Take it back'}</button>}
                <button type="button" className="valley-quiet" onClick={() => void shareValley()}>Share this valley</button>
              </div>
              {said && <output className="valley-note">{said}</output>}
              <small>{TOPICS.after} {TOPICS.seen}</small>
            </>
          )}
          {step === 'know' && own && (
            <>
              <h1>What do you know that a map does not?</h1>
              <p>{kind ? `Now tap the place on your land: ${KINDS[kind].one.toLowerCase()}.` : 'Choose one, then tap the place on your land.'}</p>
              <div className="valley-chips">{(Object.keys(KINDS) as Kind[]).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setSaid(''); }}>{KINDS[k].one}</button>)}</div>
              {said && <output className="valley-note">{said}</output>}
              {own.marks.length > 0 && <ul className="valley-marks">{own.marks.map((m) => <li key={m.id}>{KINDS[m.kind as Kind].one}<button type="button" className="valley-quiet" disabled={busy} aria-label={`Remove: ${KINDS[m.kind as Kind].one}`} onClick={() => void change({ do: 'unmark', markId: m.id }, 'Removed.')}>Remove</button></li>)}</ul>}
              <button type="button" className="valley-go" onClick={() => { setKind(null); setSaid(''); setStep('done'); }}>Done</button>
              <small>Only you and your co-op’s stewards see where these are. Your town is told only how many there are, and only if you said yes to showing your part.</small>
            </>
          )}
          {error && <p role="alert" className="valley-error">{error}</p>}
        </section>
      </div>
    </div>
  );
}

/** VW4, GV2: common wishes are understood here. Another sentence leaves this device only after a yes. */
function Words({ act, signedIn, say }: { act: (a: Action) => void; signedIn: boolean; say: (text: string) => void }) {
  const [text, setText] = useState(''), [question, setQuestion] = useState<{ note: string; sentence: string } | null>(null);
  const [busy, setBusy] = useState(false), [agreed, agree] = useReducer(() => true, false);
  const lost = 'I did not catch that. Try “start small”, “keep away from my house”, “only the north side”, or tap the pieces.';
  const send = async (sentence: string) => {
    setBusy(true); setQuestion(null);
    const { status, value } = (await ask('/guide/valley', { method: 'POST', body: { say: sentence, agreed: true } }).catch(() => ({ status: 0, value: {} }))) as { status: number; value: { action?: Action | null; error?: string } };
    setBusy(false);
    if (status === 200 && value.action) act(value.action); else say(status === 200 ? lost : (value.error ?? lost));
  };
  return (
    <>
      <form className="valley-ask" onSubmit={async (e) => {
        e.preventDefault();
        const sentence = text.trim(), found = understand(sentence) as Action | null;
        if (!sentence || busy) return;
        setText('');
        if (found) return act(found);
        if (!signedIn) return say(lost);
        if (agreed) return void send(sentence);
        const { status, value } = (await ask('/guide/valley').catch(() => ({ status: 0, value: {} }))) as { status: number; value: { note?: string } };
        if (status === 200 && value.note) setQuestion({ note: value.note, sentence }); else say(lost);
      }}>
        <input aria-label="Say what matters to you" placeholder="Keep it away from my house" value={text} maxLength={300} autoComplete="off" onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={busy}>{busy ? '…' : 'Ask'}</button>
      </form>
      {question && (
        <div className="valley-agree"><p>{question.note}</p><div className="valley-row"><button type="button" className="valley-quiet" onClick={() => { agree(); void send(question.sentence); }}>Agree and send</button><button type="button" className="valley-quiet" onClick={() => { setQuestion(null); say(lost); }}>No thanks</button></div></div>
      )}
    </>
  );
}
