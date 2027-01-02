'use client';
// "Pick your part" (docs/PICK_YOUR_PART.md): see the landscape's path, find your land in it, tap the
// pieces you are open to adding. The website and both phone apps show this same page. It has two
// views, 3D and a flat map, and the map works by itself where there is no drawing (AN2, docs/FRONT_DOOR.md).
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useReducer, useRef, useState, useSyncExternalStore } from 'react';
import { appCan, ask, canPlace, insideApp, tellApp, whereNow } from '@/lib/app-bridge.mjs';
import { draftText } from '@/lib/boundary-editor.mjs';
import { drawWords } from '@/lib/draw-land.mjs';
import { KINDS } from '@/lib/living-valley.mjs';
import { OPEN_PART_NOTE } from '@/lib/open-part.mjs';
import { outlineAt, outlineForDraft, parcelBox, parcelQuery, parcelsFromAnswer, parcelSource, parcelsNotice } from '@/lib/public-parcels.mjs';
import { LAND_KINDS, LAND_QUESTION, QUICK_CONFIRM } from '@/lib/quick-start.mjs';
import { createLandscapeMap, googleMaps, MAP_NOTICE } from '@/lib/landscape-map.mjs';
import { coverWords, drawingWords } from '@/lib/landscape-words.mjs';
import { PLACES } from '@/lib/valley-maker.mjs';
import { awayFrom, inHectares, joinsUp, landM2, onSide, partM2, partShape, pieceAt, piecesMark, sidesWords, sizeWords, smallestThatJoins, startSmall, unitWords, valleyPieces } from '@/lib/valley-part.mjs';
import { planHolds, type ValleyPlan } from '@/lib/valley-plan.mjs';
import { aerialPhoto, PHOTO_CREDIT } from '@/lib/valley-photo.mjs';
import { TOPICS, understand } from '@/lib/valley-words.mjs';
import { layerWords, type Around } from '@/lib/layer-words.mjs';
import { linkWords, pathPieces } from '@/lib/path-pieces.mjs';
import { seaWords } from '@/lib/to-the-sea.mjs';
import { farWords, linkToPath } from '@/lib/path-link.mjs';
import { progress } from '@/lib/second-neighbor.mjs';
import type { createValleyScene } from '@/lib/valley-scene.mjs';
import type { Valley, ValleyLand } from '@/server/valley';
import { FindWoods, nearestTown, TownSearch, type Town, type Way } from '@/components/valley-door';
import './valley-page.css';

type Pieces = NonNullable<ReturnType<typeof valleyPieces>>;
type Place = [number, number];
type Draft = { ring: number[][]; picks: number[]; landId?: string; version: string };
type Stage = Awaited<ReturnType<typeof createValleyScene>> | Awaited<ReturnType<typeof createLandscapeMap>>;
type Outline = { ring: number[][]; holes: number; pieces: number };
type Step = 'valley' | 'here' | 'seek' | 'find' | 'place' | 'draw' | 'pick' | 'about' | 'done' | 'know' | 'member' | 'welcome' | 'sea';
type Kind = keyof typeof KINDS;
type Sea = { line: Place[]; rivers: string[]; miles: number; end: { kind: string; sea: string; through?: string }; last: string; towns: string[] };
type Action = { do: string; side?: string; topic?: string };
type SceneTap = { place: Place; x: number; y: number; close: boolean };

/** AN2: land with no drawing under it. It has no pieces, and joins all the same. */
const PLAIN: Pieces = { nx: 0, nz: 0, x0: 0, z0: 0, cell: 1, own: new Int16Array(0), cellM2: 0, cellCount: 0, toward: null, ways: [], pieces: [] };
const middle = (ring: number[][]) => [0, 1].map((k) => ring.slice(1).reduce((t, p) => t + p[k], 0) / (ring.length - 1)) as Place;
const covered = ([x, y]: number[]) => PLACES.some(({ box: [w, s, e, n] }) => x > w && x < e && y > s && y < n);
const near = (metres: number) => `${Math.round(metres * 3.281 / 100) * 100} feet`;
const never = () => () => {};
const storage = (spot: string) => `vergecommon-valley-${spot}`;
/** Where a landscape is asked for: by its co-op, or by its town before it has one. */
export const addressOf = (v: Valley, path = '/api/valley') => `${path}?${v.coop.id ? `coop=${v.coop.id}` : `town=${encodeURIComponent(v.founding ?? '')}`}`;
function kept(spot: string): Draft | null {
  try { const v = JSON.parse(localStorage.getItem(storage(spot)) ?? 'null'); return v && Array.isArray(v.ring) && Array.isArray(v.picks) ? v : null; } catch { return null; }
}
function keep(spot: string, draft: Draft | null) {
  try { if (draft) localStorage.setItem(storage(spot), JSON.stringify(draft)); else localStorage.removeItem(storage(spot)); } catch { /* private window: the choice lasts while the page is open */ }
}

/** `way` leads to other landscapes (docs/FRONT_DOOR.md); `aim` is the place a person asked for; `found`, that they came by looking for it, past the words on who sends the map. */
export function ValleyPage({ valley: first, signedIn, name, contact, way, aim: aimed, found, invited, named = false }: { valley: Valley; signedIn: boolean; name: string; contact: string | null; way: Way; aim: { place: readonly number[]; close?: boolean } | null; found: boolean; invited?: boolean; named?: boolean }) {
  const aim = aimed?.place ?? null;
  const [valley, setValley] = useState(first), [known, setKnown] = useState(signedIn);
  const [plan, setPlan] = useState<ValleyPlan | null>(null), [trouble, setTrouble] = useState(''), [ready, setReady] = useState(false);
  const [tries, tryAgain] = useReducer((n: number) => n + 1, 0);
  const [around, setAround] = useState<Around | null>(null), [layer, setLayer] = useState<1 | 2 | 3>(1), [joined, setJoined] = useState<ReturnType<typeof pathPieces> | null>(null);
  const [flat, setFlat] = useState(!first.plan), [agreed, setAgreed] = useState(found), [photo, setPhoto] = useState(false), [patchy, setPatchy] = useState(false);
  const [sea, setSea] = useState<Sea | null>(null);
  const [nearer, setNearer] = useState<{ town: Town | null } | null>(null);
  const [step, setStep] = useState<Step>('valley');
  const [land, setLand] = useState<{ ring: number[][]; pieces: Pieces; landId?: string; name?: string; plain?: boolean } | null>(null);
  const [picks, setPicks] = useState<number[]>([]);
  const [place, setPlace] = useState<Place | null>(null);
  const [lines, setLines] = useState<Outline[] | null>(null);
  const [draft, setDraft] = useState<Place[]>([]);
  const [said, setSaid] = useState(''), [years, setYears] = useState(0), [pointing, setPointing] = useState(false);
  const [kind, setKind] = useState<Kind | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [waiting, setWaiting] = useState<Draft | null>(null);
  const host = useRef<HTMLDivElement>(null), card = useRef<HTMLElement>(null), north = useRef<HTMLDivElement>(null);
  const scene = useRef<Stage | null>(null), flown = useRef(false), resume = useRef<(made: Stage, plan: ValleyPlan | null) => void>(() => {});
  const tap = useRef<(t: SceneTap) => void>(() => {});
  const coopId = valley.coop.id, spot = coopId || valley.founding || 'anywhere', anywhere = !coopId && !valley.founding, app = useSyncExternalStore(never, insideApp, () => false);

  // The app keeps the sign-in, so inside it the page asks who is here once it has opened
  useEffect(() => {
    void Promise.resolve().then(() => setWaiting(kept(first.coop.id || first.founding || 'anywhere')));
    if (!insideApp() || (!first.coop.id && !first.founding)) return;
    void ask(addressOf(first)).then(({ status, value }: { status: number; value: Valley & { signedIn?: boolean } }) => {
      if (status === 200) { setValley(value); setKnown(value.signedIn === true); }
    });
  }, [first]);

  // AN2: the drawing is asked for again until it is there, or cannot be
  const asking = !valley.plan && valley.drawing?.state === 'drawing';
  useEffect(() => {
    if (!asking) return;
    const timer = setInterval(() => void ask(addressOf(valley)).then(({ status, value }: { status: number; value: Valley }) => { if (status === 200) setValley(value); }).catch(() => {}), 6000);
    return () => clearInterval(timer);
  }, [asking, valley]);

  const parts = useMemo(() => valley.mine.filter((l) => l.part?.current), [valley]);
  // The first look ends on what is growing where something is, else on the plan
  const rest = useRef<1 | 2 | 3>(2);
  useEffect(() => { rest.current = parts.length || valley.shown.neighbors ? 3 : 2; }, [parts, valley.shown]);
  const slug = valley.plan?.slug, version = valley.plan?.version, startAt = valley.at?.join(',') ?? '';
  const wait = flat && !agreed;
  const located = useSyncExternalStore(never, canPlace, () => false);
  useEffect(() => {
    if (!host.current || wait || (!slug && !flat)) return;
    let gone = false, made: Stage | null = null;
    void (async () => {
      try {
        let value: (ValleyPlan & { names?: { text: string; place: number[] }[] }) | null = null;
        if (slug) {
          const answer = await fetch(`/api/valley/plan?slug=${slug}&v=${encodeURIComponent(version ?? '')}`);
          if (!answer.ok) throw new Error('plan');
          value = (await answer.json()) as ValleyPlan;
        }
        if (gone || !host.current) return;
        const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, onTap = (t: SceneTap) => tap.current(t), onTurn = (a: number) => { if (north.current) north.current.style.transform = `rotate(${a}rad)`; };
        if (flat) made = await createLandscapeMap(host.current, value, { calm, onTap, onTurn, onTrouble: () => { if (!gone) setPatchy(true); }, at: startAt ? startAt.split(',').map(Number) : null, label: 'A map. Every step is also in the panel beside it.' });
        else {
          const { createValleyScene } = await import('@/lib/valley-scene.mjs');
          if (gone || !host.current) return;
          made = await createValleyScene(host.current, value!, { calm, label: `A 3D model of ${value!.place} with the planned path in green. Every step is also in the panel beside it.`, names: value!.names ?? [], photo: aerialPhoto, onTap, onTurn, layer: rest.current, onLayer: (n: 1 | 2 | 3) => { if (!gone) setLayer(n); }, onPieces: (p: ReturnType<typeof pathPieces> | null) => { if (!gone) setJoined(p); } });
          if (calm) setLayer(rest.current);
        }
        if (gone) { made.destroy(); return; }
        if (flat) { made.setLayer(rest.current); setLayer(rest.current); }
        scene.current = made;
        (window as unknown as { vergeValley?: unknown }).vergeValley = made;
        setPlan(value); setTrouble(''); setReady(true);
        resume.current(made, value);
      } catch (e) {
        if (gone) return;
        setTrouble((e as Error).message === 'plan' ? 'The landscape could not be loaded. Check your connection.' : flat ? 'The map could not be loaded. Check your connection.' : 'This browser cannot draw the landscape in 3D. The map works without it.');
      }
    })();
    return () => { gone = true; made?.destroy(); scene.current = null; setReady(false); setPatchy(false); };
  }, [slug, version, flat, wait, startAt, tries]);
  const look = (next: boolean) => { setFlat(next); setAgreed(true); setTrouble(''); };

  // What is around comes by itself, and the page never waits for it (VS6 in lib/valley-scene.mjs)
  useEffect(() => {
    if (!slug) return;
    let gone = false, turns = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const look = async () => {
      const r = await fetch(`/api/valley/around?slug=${slug}&v=${encodeURIComponent(version ?? '')}`).catch(() => null);
      if (gone || !r) return;
      if (r.status === 200) { const file = (await r.json()) as Around; if (!gone) setAround(file); } else if (r.status === 202 && turns++ < 20) timer = setTimeout(() => void look(), 15_000);
    };
    void look();
    return () => { gone = true; clearTimeout(timer); setAround(null); };
  }, [slug, version]);
  // TS2: asked for with the landscape's name alone. Where the server does not know, it is not offered
  useEffect(() => {
    if (!slug) return;
    let gone = false;
    void fetch(`/api/valley/to-sea?slug=${slug}`).then(async (r) => { if (r.ok && !gone) setSea((await r.json()) as Sea); }).catch(() => {});
    return () => { gone = true; setSea(null); };
  }, [slug]);
  useEffect(() => { if (around && ready) void scene.current?.setAround(around); }, [around, ready]);
  useEffect(() => { if (plan && ready) scene.current?.setOwn(parts.flatMap((l) => { const cut = valleyPieces(l.ring, plan) as Pieces | null; return cut ? [partShape(cut, l.part!.picks, plan)] : []; })); }, [parts, plan, ready]);
  const seeLayer = (n: 1 | 2 | 3) => { setLayer(n); scene.current?.setLayer(n); };
  useEffect(() => { scene.current?.setPlaces((plan ? parts : valley.mine).map((l) => middle(l.ring))); }, [parts, valley.mine, plan, ready]);
  useEffect(() => { scene.current?.setShown(valley.shown.rings, valley.shown.neighbors ? `${valley.shown.neighbors} neighbors` : ''); }, [valley.shown, plan, ready]);
  useEffect(() => { card.current?.scrollTo?.(0, 0); }, [step, said]);
  // What went wrong is brought into sight: on a phone the end of the panel is below the fold
  useEffect(() => { if (error) card.current?.querySelector('[role=alert]')?.scrollIntoView({ block: 'nearest' }); }, [error]);

  const openLand = useCallback((ring: number[][], from: { landId?: string; name?: string; picks?: number[]; done?: boolean } = {}) => {
    if (!scene.current) return;
    // Land past the edge of the drawing, or where there is none, has no pieces to pick and joins as it is (FD6, AN2)
    const cut = plan ? (valleyPieces(ring, plan) as Pieces | null) : null, pieces = cut ?? PLAIN;
    const chosen = (from.picks ?? []).filter((n) => n < pieces.pieces.length);
    setLand({ ring, pieces, landId: from.landId, name: from.name, plain: !cut }); setPicks(chosen); setLines(null); setDraft([]); setSaid(''); setError(''); setPointing(false);
    scene.current.openLand(ring, pieces); scene.current.show({ picks: chosen, done: !!from.done });
    setStep(from.done ? 'done' : 'pick');
  }, [plan]);
  const choose = (next: number[], words = '') => { setPicks(next); setSaid(words); setPointing(false); scene.current?.show({ picks: next, done: false }); };
  const openMine = (l: ValleyLand) => openLand(l.ring, { landId: l.landId, name: l.name, picks: l.part?.current ? l.part.picks : [], done: !!l.part?.current });
  // A choice not added yet is kept on this device, so a closed page or a turned phone loses nothing
  useEffect(() => { if (step === 'pick' && land && (picks.length || land.plain) && !land.landId) keep(spot, { ring: land.ring, picks, version: land.plain ? 'plain' : plan!.version }); else if (step === 'pick' && land && plan && picks.length) keep(spot, { ring: land.ring, picks, version: plan.version, ...(land.landId ? { landId: land.landId } : {}) }); }, [step, land, plan, picks, spot]);
  const home = () => { setNearer(null); setWaiting(kept(spot)); setStep('valley'); setLand(null); setPlace(null); setLines(null); setDraft([]); setError(''); setSaid(''); setPointing(false); scene.current?.home(); };

  const goTo = (at: Place, drawn: ValleyPlan | null = plan) => {
    setPlace(at); setLines(null); setDraft([]); setError(''); setNearer(null); setStep('place');
    // AD5: the shortest way from here to the path, worked out on this device
    const way = linkToPath(drawn, at);
    scene.current?.openPlace(at, way?.metres ?? 0); scene.current?.show({ link: way && way.metres > 0 ? [at, way.to] : null });
    // AN4: a tap outside this landscape leads to the one it is in, by the nearest town
    const inside = drawn ? planHolds(drawn, at) : valley.at ? Math.hypot((valley.at[0] - at[0]) * Math.cos((at[1] * Math.PI) / 180), valley.at[1] - at[1]) < 0.15 : false;
    if (!inside && flat) void nearestTown(at).then((town) => { if (town !== undefined && town?.label !== valley.founding) setNearer({ town }); });
  };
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
    if ((step === 'valley' || step === 'seek') && !t.close) return goTo(t.place);
    if (step === 'place') {
      if (lines) { const i = outlineAt(lines, t.place); if (i >= 0) return takeOutline(lines[i]); }
      const again = !!lines;
      goTo(t.place);
      if (again) void showLines(t.place);
      return;
    }
    if (step === 'draw') { const next = [...draft, t.place.map((n) => Number(n.toFixed(6))) as Place]; setDraft(next); scene.current?.show({ draft: next }); return; }
    if (step === 'know' && kind && land?.landId) { void change({ do: 'mark', landId: land.landId, kind, place: t.place.map((n) => Number(n.toFixed(6))) }, `Added: ${KINDS[kind].one.toLowerCase()}. Tap again for another.`); return; }
    if (step === 'pick' && land && plan) {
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

  const abroad = inHectares(plan), unit = unitWords(abroad), inUnit = (m2: number) => sizeWords(m2, abroad);   // WM8
  const act = (a: Action) => {
    if (!land) return;
    const p = land.pieces, all = p.pieces.map((x) => x.id), size = (ids: number[]) => inUnit(partM2(p, ids));
    scene.current?.show({ spot: null });
    if (a.do === 'tell') { setSaid(TOPICS[a.topic as keyof typeof TOPICS]); return; }
    if (a.do === 'all') return choose(all, `That is every piece of the path on your land, about ${size(all)} ${unit}.`);
    if (a.do === 'none') return choose([], 'Cleared. Nothing is picked.');
    if (a.do === 'small') { const s = startSmall(p); return choose(s, `Then begin with one: about ${size(s)} ${unit} where the path comes onto your land. You can add more any time.`); }
    if (a.do === 'least') {
      const s = smallestThatJoins(p) as number[] | null;
      if (s) return choose(s, `About ${size(s)} ${unit} is the least that still carries the path across your land.`);
      const one = startSmall(p);
      return choose(one, 'The path only reaches one side of your land, so one piece is enough to join it.');
    }
    if (a.do === 'away') { setPointing(true); setSaid(`Tap the place on the map. I will leave out the pieces within ${near(91)} of it.`); return; }
    const there = onSide(p, a.side!) as number[], ids = a.do === 'only_side' ? there : all.filter((x) => !there.includes(x));
    choose(ids, ids.length ? `Picked ${a.do === 'only_side' ? `the ${a.side} side` : `everything but the ${a.side} side`}: about ${size(ids)} ${unit}.` : `The path does not run on the ${a.side} side of your land.`);
  };

  const added = (value: Valley, landId?: string) => {
    keep(spot, null); setWaiting(null); setValley(value); setKnown(true);
    const mine = value.mine.find((l) => (landId ? l.landId === landId : l.part?.current && JSON.stringify(l.part.picks) === JSON.stringify(picks))) ?? value.mine.at(-1);
    if (mine) setLand((l) => l && { ...l, landId: mine.landId, name: mine.name });
    setStep('done'); setPointing(false); scene.current?.show({ picks, done: true, spot: null }); scene.current?.settle(); tellApp('cheer');
  };
  const request = useRef({ key: '', id: '' });
  const save = async (extra: { name?: string; confirmed?: boolean; memberName?: string; land?: string; elsewhere?: string } = {}) => {
    if (!land || busy) return;
    setBusy(true); setError('');
    const body = { ...(coopId ? { coopId } : { ...(valley.founding ? { town: valley.founding } : {}), join: 'start' }), ...(land.plain ? { plain: true } : { version: plan!.version, mark: piecesMark(land.pieces), picks, ...(land.pieces.pieces.length ? {} : { beside: true }) }), locale: navigator.language, ...(land.landId ? { landId: land.landId } : { ring: land.ring }), ...extra };
    const key = JSON.stringify(body);
    if (request.current.key !== key) request.current = { key, id: crypto.randomUUID() };
    const { status, value } = (await ask('/api/valley/part', { method: 'POST', body: { ...body, requestId: request.current.id } }).catch(() => ({ status: 0, value: {} }))) as { status: number; value: Valley & { error?: string } };
    setBusy(false);
    if (status === 401) { setKnown(false); setError('Sign in again to add your part. Your choice is kept on this device.'); return; }
    if (status !== 200) { setError(value.error ?? 'No answer came back. Check your connection and try again.'); return; }
    if (value.coop.member === 'pending') { const d = { ring: land.ring, picks, version: land.plain ? 'plain' : plan!.version }; keep(value.coop.id, d); if (!coopId) keep(spot, null); setWaiting(d); setValley(value); return; }
    added(value, land.landId);
  };
  // OD2: joining with no land. What a person was about to do is kept over a sign-in, as an outline is
  const toJoin = `vergecommon-join-${coopId}`;
  useEffect(() => {
    if (!known || !coopId || valley.coop.member) return;
    let meant = false;
    try { meant = Date.now() - Number(localStorage.getItem(toJoin) ?? 0) < 1_800_000; localStorage.removeItem(toJoin); } catch { /* a private window: they press it again */ }
    if (meant) void Promise.resolve().then(() => setStep('member'));
  }, [known, coopId, valley.coop.member, toJoin]);
  const joinOnly = async (memberName: string) => {
    if (busy) return;
    setBusy(true); setError('');
    const body = { do: 'join', coopId, memberName }, key = JSON.stringify(body);
    if (request.current.key !== key) request.current = { key, id: crypto.randomUUID() };
    const { status, value } = (await ask('/api/valley/part', { method: 'POST', body: { ...body, requestId: request.current.id } }).catch(() => ({ status: 0, value: {} }))) as { status: number; value: Valley & { error?: string } };
    setBusy(false);
    if (status === 401) { setKnown(false); setError('Sign in again to join.'); return; }
    if (status !== 200) { setError(value.error ?? 'No answer came back. Check your connection and try again.'); return; }
    setValley(value); setStep('welcome'); tellApp('cheer');
  };
  const own = land?.landId ? valley.mine.find((l) => l.landId === land.landId) : undefined;
  // Changing between 3D and the map, or a drawing that arrives, keeps the step a person is at
  useEffect(() => {
    resume.current = (made, now) => {
      if (land) {
        const cut = now ? (valleyPieces(land.ring, now) as Pieces | null) : null, pieces = cut ?? PLAIN, same = piecesMark(pieces) === piecesMark(land.pieces);
        made.openLand(land.ring, pieces); made.show({ picks: same ? picks : [], done: step === 'done' && same, marks: own?.marks ?? [] });
        if (!same) { setLand({ ...land, pieces, plain: !cut }); setPicks([]); if (step === 'about' || step === 'pick') { setStep('pick'); setSaid(''); } }
        made.setYears(years);
      } else if (step === 'place' && place) { const way = linkToPath(now, place); made.openPlace(place, way?.metres ?? 0); made.show({ link: way && way.metres > 0 ? [place, way.to] : null }); if (lines) made.show({ outlines: lines.map((o) => o.ring) }); }
      else if (step === 'sea' && sea && 'openSea' in made) made.openSea(place && linkToPath(now, place) ? [place, ...sea.line] : sea.line);
      else if (step === 'draw') { if (place) made.openPlace(place); made.show({ draft }); }
      else if (aim && !flown.current) {
        flown.current = true;
        if (aimed!.close) { goTo([aim[0], aim[1]], now); return; }
        if (flat) made.over(aim as Place); else setTimeout(() => { if (scene.current === made) made.over(aim as Place); }, 2600);
      }
      if (flat && 'setPhoto' in made) made.setPhoto(photo);
    };
  });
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
    if (!land) return;
    if (!land.landId) keep(spot, { ring: land.ring, picks, version: land.plain ? 'plain' : plan!.version });
    if (known && land.landId && valley.coop.member === 'active') void save();
    else { setError(''); setStep('about'); }
  };

  const here = useMemo(() => (step === 'place' && place ? linkToPath(plan, place) : null), [step, place, plan]);
  const words = coverWords(plan), status = plan ? '' : drawingWords(valley.drawing), town = valley.founding?.split(',')[0].replace(/ in .*(County|Region)$/, '');
  const ahead = valley.coop.id ? progress({ members: valley.members, together: valley.together, plain: !plan }) : null, guest = !!invited && !valley.coop.member;
  const meter = ahead && (
    <div className="valley-ahead" data-ahead={ahead.here}><span aria-hidden="true">{Array.from({ length: ahead.of }, (_, i) => <i key={i} data-on={i < ahead.here} />)}</span><p>{ahead.words}</p></div>
  );
  // SN1: streets and names make it easier to find a home than hills do
  const seek = () => { setStep('seek'); setError(''); setSaid(''); look(true); };
  const seaLine = sea ? (place && linkToPath(plan, place) ? [place, ...sea.line] : sea.line) : null;
  const toSea = () => { setStep('sea'); setSaid(''); setError(''); look(true); if (flat && seaLine && scene.current && 'openSea' in scene.current) scene.current.openSea(seaLine); };
  const seaButton = sea && <button type="button" className="valley-quiet" onClick={toSea}>Follow the water to the sea</button>;
  const pull = valley.founding !== undefined ? 'start' : 'join';

  const j = land ? joinsUp(land.pieces, picks) : null;
  const sum = land && picks.length > 0 && (
    <>
      <div className="valley-sum"><b>{inUnit(partM2(land.pieces, picks))}</b><span>{step === 'done' ? `${unit} you are open to adding` : `of about ${inUnit(landM2(land.pieces))} ${unit} picked`}</span></div>
      <p className={`valley-join${j!.ok ? '' : ' gap'}`} data-joined={j!.ok}><i aria-hidden="true" />
        <span>{j!.ok ? (land.pieces.ways.length < 2 || j!.sides.length < 2 ? 'It joins the path.' : j!.sides.length === 2 ? `The path holds across your land, from the ${j!.sides[0]} to the ${j!.sides[1]}.` : `The path holds across your land, to the ${sidesWords(j!.sides)}.`) : `There is a gap. The path runs on to the ${sidesWords(j!.missing.length ? j!.missing : j!.all)}.`}</span></p>
    </>
  );
  const slider = land && picks.length > 0 && !flat && plan?.cover !== 'open' && (
    <div className="valley-time"><label htmlFor="valley-years"><span>See it grow</span><span>{years ? `${years} years on` : 'Today'}</span></label>
      <input id="valley-years" type="range" min={0} max={150} step={5} value={years} onChange={(e) => { setYears(+e.target.value); scene.current?.setYears(+e.target.value); }} /></div>
  );
  const shareValley = async () => {
    const url = `${location.origin}${addressOf(valley, '/landscape/')}`, text = plan ? `See the living path through ${plan.place}, and where your land fits in it.` : `Find your land in ${valley.coop.name}.`;
    if (tellApp('share', { url, text })) return;
    try { if (navigator.share) await navigator.share({ title: valley.coop.name, text, url }); else { await navigator.clipboard.writeText(`${text}\n${url}`); setSaid('The link is copied. Paste it in a message to a neighbor.'); } } catch { /* closed without sharing */ }
  };
  const shareSea = async () => {
    const url = `${location.origin}${addressOf(valley, '/landscape/')}`, from = town ?? valley.coop.name, text = `${seaWords(sea!).replace('Rain that falls here', `Rain that falls in ${from}`)} Where does yours go?`;
    if (tellApp('share', { url, text })) return;
    try { if (navigator.share) await navigator.share({ title: 'Follow the water', text, url }); else { await navigator.clipboard.writeText(`${text}\n${url}`); setSaid('Copied. Paste it in a message to a friend.'); } } catch { /* closed without sharing */ }
  };
  const signInPath = `/signin-with-chatgpt?return_to=${encodeURIComponent(anywhere ? '/landscape/?find=map' : addressOf(valley, '/landscape/'))}`;
  const corners = drawWords(draftText(draft));

  return (
    <div className={`valley-stage${app ? ' valley-app' : ''}`} data-step={step} data-ready={ready} data-view={flat ? 'map' : '3d'} data-drawing={plan || slug ? 'here' : valley.drawing?.state ?? 'none'}>
      <div className="valley-scene" key={`${flat}/${slug ?? ''}/${tries}`} ref={host} />
      {!ready && !trouble && !wait && <output className="valley-wait">{flat ? 'Opening the map…' : 'Drawing the landscape…'}</output>}
      {trouble && <div role="alert" className="valley-wait valley-trouble"><p>{trouble}</p><button type="button" className="valley-quiet" onClick={() => { setTrouble(''); tryAgain(); }}>Try again</button></div>}
      {ready && (
        <div className="valley-tools">
          <button type="button" aria-label="Closer" onClick={() => scene.current?.zoom(0.75)}>+</button>
          <button type="button" aria-label="Farther" onClick={() => scene.current?.zoom(1.33)}>−</button>
          <div className="valley-north" ref={north} aria-hidden="true"><i />N</div>
          {step !== 'valley' && step !== 'seek' && (plan || valley.at) && <button type="button" className={flat ? 'wide low' : 'wide'} onClick={home}>Whole landscape</button>}
        </div>
      )}
      {(ready || trouble) && (
        <div className="valley-views">
          {(slug || trouble) && <fieldset aria-label="How to see it">{slug && <button type="button" aria-pressed={!flat} onClick={() => look(false)}>3D</button>}<button type="button" aria-pressed={flat} onClick={() => look(true)}>Map</button></fieldset>}
          {flat && ready && <fieldset aria-label="What the map shows"><button type="button" aria-pressed={!photo} onClick={() => { setPhoto(false); if (scene.current && 'setPhoto' in scene.current) scene.current.setPhoto(false); }}>Streets</button><button type="button" aria-pressed={photo} onClick={() => { setPhoto(true); if (scene.current && 'setPhoto' in scene.current) scene.current.setPhoto(true); }}>Photo</button></fieldset>}
        </div>
      )}
      <div className="valley-side">
        <section className="valley-card" ref={card} aria-live="polite">
          {step === 'here' && around && <Here around={around} open={plan?.cover === 'open'} close={() => setStep('valley')} />}
          {step === 'valley' && (
            <>
              {plan && ready && (
                <fieldset className="valley-layers" aria-label="Layers of the landscape">
                  {(['The land', 'The plan', 'Growing'] as const).map((t, i) => <button key={t} type="button" aria-pressed={layer === i + 1} onClick={() => seeLayer((i + 1) as 1 | 2 | 3)}>{t}</button>)}
                </fieldset>
              )}
              <h1>{guest ? `You are invited to ${valley.coop.name}` : parts.length ? 'Your part is on the map' : anywhere ? 'Find your land on the map' : town ? `Be the first in ${town}` : plan ? words.title : valley.coop.name}</h1>
              {plan && flat && !first.plan && <button type="button" className="valley-go" data-arrived onClick={() => look(false)}>The drawing is ready. See it in 3D</button>}
              {guest ? <p>Neighbors here are joining their land into one living path. Your land stays yours, and joining commits you to nothing.</p> : !parts.length && (plan
                ? !ready && <p>{valley.founding ? words.first : words.about}</p>
                : wait ? <p>See the map, find your land, and {pull} {valley.founding ? 'the co-op for your town' : 'the co-op'}.</p>
                  : <p>{anywhere ? 'Move the map to your place, then tap your land. It works anywhere in the world.' : valley.mine.length ? 'Your land is on the map.' : `Tap your land on the map, then ${pull} the co-op.`}</p>)}
              {plan && ready && <p className="valley-layer" data-layer={layer}>{!guest && layerWords(layer, { around, open: plan.cover === 'open', own: parts.length, neighbors: valley.shown.neighbors, acres: plan.acres, hectares: abroad, joined })}{!guest && !parts.length && (aim || !valley.plan ? ' Tap the place where yours is.' : ' Live here? Tap your land.')}</p>}
              {!plan && !wait && status && <output className="valley-note" data-status={valley.drawing?.state}>{status}</output>}
              {guest && !waiting && <button type="button" className="valley-go" onClick={seek}>Add my land</button>}
              {guest && !app && valley.coop.public && <Link className="valley-quiet valley-link" href={`/network/?coop=${coopId}`}>About this co-op</Link>}
              {wait && !guest && <button type="button" className="valley-go" onClick={() => setAgreed(true)}>Show the map</button>}
              {valley.coop.member === 'pending' && <p className="valley-note">A steward of {valley.coop.name} is looking at your request to join. Your choice is kept on this device until then.</p>}
              {!wait && valley.mine.map((l) => <button key={l.landId} type="button" className="valley-go" disabled={!ready} onClick={() => openMine(l)}>{l.part?.current ? `See my part of ${l.name}` : l.part && plan ? `Pick again on ${l.name}` : `Open ${l.name}`}</button>)}
              {plan && valley.mine.some((l) => l.part && !l.part.current) && <p className="valley-note">Your outline or the plan changed since you picked, so your part is on hold until you pick again.</p>}
              {waiting && ready && (!plan || waiting.version === plan.version || waiting.version === 'plain') && !valley.mine.some((l) => l.landId === waiting.landId && l.part?.current) && <button type="button" className="valley-go" onClick={() => openLand(waiting.ring, waiting)}>Go on where I left off</button>}
              {parts.length > 0 && <p className="valley-hint">Or tap the map to look at another place.</p>}
              {!guest && <button type="button" className={valley.mine.length || waiting || aim || wait || !valley.plan ? 'valley-quiet' : 'valley-go'} onClick={() => setStep('find')}>{valley.mine.length ? 'Find another place' : aim || !valley.plan ? 'Another town' : 'Find my land'}</button>}
              {seaButton}
              {plan && ready && !flat && layer === 3 && joined?.link && <p className="valley-layer"><b className="valley-next" data-next>{linkWords(joined)}</b></p>}
              {around && layer === 1 && <button type="button" className="valley-quiet valley-lives" onClick={() => setStep('here')}>What lives here</button>}
              {named && coopId && !valley.coop.member && valley.coop.public && <button type="button" className="valley-quiet" data-no-land onClick={() => { setError(''); setStep('member'); }}>No land here? Join in anyway</button>}
              {ready && located && (
                <button type="button" className="valley-quiet" onClick={() => void whereNow().then((at) => {
                  if (!at) { setError('Your position is not available. Tap the map where your land is.'); return; }
                  const [x, y] = at, b = plan?.box;
                  if (flat || (b && x > b[0] && x < b[2] && y > b[1] && y < b[3])) { goTo([x, y]); return; }
                  // Standing somewhere else: an invited person stays with the invitation, anyone else goes to the landscape they stand in
                  if (guest) { setError('You are outside this landscape right now. Press “Add my land” and find it on the map.'); return; }
                  setBusy(true); setSaid('You are in another landscape. Going there…');
                  void nearestTown(at).then(async (t) => { if (t === undefined) return 'No answer came back. Check your connection and try again.'; if (t) return way.town(t, at); way.map(at); return ''; }).then((wrong) => { if (wrong) { setBusy(false); setSaid(''); setError(wrong); } });
                })}>I am on my land now</button>
              )}
              {guest && <button type="button" className="valley-quiet" onClick={() => setStep('find')}>I live somewhere else</button>}
              {meter}
              {patchy && !trouble && <p className="valley-note">Some of the map did not load. Check your connection.</p>}
              <small className="valley-photo-note">{MAP_NOTICE}</small>
              {said && <output className="valley-note">{said}</output>}
              {!anywhere && <details className="valley-more" open={!plan && valley.drawing?.can && !asking ? true : undefined}><summary>About this landscape</summary>
                {plan && <p>The path is still a plan. It becomes real one owner at a time.</p>}
                {plan?.region && <p><b>{plan.region}</b> is the ecoregion here.</p>}
                {words.note && plan && <p className="valley-note" data-cover="open">{words.note}</p>}
                {plan?.living && <p className="valley-note" data-living><b>First drawing.</b> The engine drew it from public maps and nobody has checked it yet. What you and your neighbors add makes it better.</p>}
                {!plan && valley.drawing?.can && !asking && (
                  <div data-draw><b>Draw this co-op’s landscape</b><p>You are a steward, so you can choose the place it is drawn around. It is free. The place is rounded to about a kilometer, and no land, name or co-op is sent.</p>
                    {valley.mine.filter((l) => covered(middle(l.ring))).map((l) => <button key={l.landId} type="button" className="valley-quiet" disabled={busy} onClick={() => void change({ do: 'start', place: middle(l.ring) })}>Around {l.name}</button>)}
                    <TownSearch label="Draw around a town" busy={busy} pick={(t) => void change({ do: 'start', place: [...t.place], town: t.label })} /></div>
                )}
                {valley.added.length > 0 && (
                  <><b>Added by neighbors ({valley.added.length})</b>
                    <ul>{valley.added.map((x) => <li key={x.landId}>{x.name}: {x.current ? `about ${inUnit(x.areaM2)} of ${inUnit(x.ofM2)} ${unit}` : 'on hold until they pick again'}</li>)}</ul><small>You see this because you are a steward.</small></>
                )}
                {!app && known && <Link className="valley-quiet valley-link" href="/map/">Map of my own land</Link>}
                <button type="button" className="valley-quiet" onClick={() => void shareValley()}>Share this landscape</button>
                {!app && (valley.coop.member === 'active' || valley.town) && plan && <Link className="valley-quiet valley-link" href={`/landscape/town/?coop=${coopId}`}>The page for our town</Link>}
                {contact && !plan && !asking && <p><a className="valley-quiet valley-link" href={`mailto:${contact}?subject=${encodeURIComponent(`A landscape plan for ${valley.coop.name}`)}`}>Ask us for a plan of this landscape</a></p>}
                {plan && <small>{valley.founding ? '' : `${valley.coop.name}. `}{plan.title}, {plan.living ? 'first drawing, not reviewed' : `reviewed ${plan.reviewed}`}. {plan.cover === 'open' ? '' : 'The trees are drawn far larger than life. '}{around ? `${around.credits.join('. ')}. ` : ''}{words.small} {plan.credit}</small>}
              </details>}
              {valley.together && <p className="valley-note" data-together>{valley.together.neighbors} neighbors have added about {inUnit(valley.together.areaM2)} {unit} so far.</p>}
              {valley.shown.neighbors > 0 && <p className="valley-note" data-shown>The map shows the parts {valley.shown.neighbors} of them agreed to show.</p>}
            </>
          )}
          {step === 'member' && (
            <>
              <h1>You do not need land to help</h1>
              <p>Come to a walk, plant a tree, share what you see, or bring in someone who does have land.</p>
              {!known ? (
                <>
                  {app ? <button type="button" className="valley-go" onClick={() => { try { localStorage.setItem(toJoin, String(Date.now())); } catch { /* they press it again */ } tellApp('signin'); }}>Sign in or create an account</button>
                    : <a className="valley-go" target="_top" href={signInPath} onClick={() => { try { localStorage.setItem(toJoin, String(Date.now())); } catch { /* they press it again */ } }}>Sign in or create an account</a>}
                </>
              ) : (
                <form onSubmit={(e) => { e.preventDefault(); const said = new FormData(e.currentTarget).get('member'); void joinOnly(typeof said === 'string' ? said.trim() : ''); }}>
                  <label className="valley-field">Your name in {valley.coop.name}<input name="member" required maxLength={80} defaultValue={name} autoComplete="name" /></label>
                  <button type="submit" className="valley-go" disabled={busy}>{busy ? 'Joining…' : valley.coop.open ? `Join ${valley.coop.name}` : 'Ask to join'}</button>
                </form>
              )}
              <button type="button" className="valley-quiet" onClick={home}>Back</button>
              <small>{valley.coop.open ? '' : 'A steward lets new members in. '}Joining commits you to nothing, and you can leave at any time.</small>
            </>
          )}
          {step === 'welcome' && (
            <>
              <h1>{valley.coop.member === 'active' ? `Welcome to ${valley.coop.name}` : 'Your request is with a steward'}</h1>
              <p>{valley.coop.member === 'active' ? 'Say hello, see what is coming up, and bring in someone who has land here.' : `Once ${valley.coop.name} lets you in, its posts and walks show under Neighbors.`}</p>
              {valley.coop.member === 'active' && (app ? (appCan('neighbors') ? <button type="button" className="valley-go" onClick={() => tellApp('neighbors')}>Say hello</button> : <button type="button" className="valley-go" onClick={() => tellApp('invite', { coop: coopId })}>Bring in a neighbor</button>) : <Link className="valley-go" href="/home/">Say hello</Link>)}
              <button type="button" className="valley-quiet" onClick={home}>Back to the landscape</button>
            </>
          )}
          {step === 'seek' && (
            <>
              <h1>Tap your land</h1>
              <p>Move the map and zoom in until you see your place, then tap it.</p>
              <button type="button" className="valley-quiet" onClick={home}>Back</button>
              {patchy && <p className="valley-note">Some of the map did not load. Check your connection.</p>}
              <small className="valley-photo-note">{MAP_NOTICE}</small>
            </>
          )}
          {step === 'find' && <FindWoods way={way} close={() => setStep('valley')} />}
          {step === 'place' && place && (
            <>
              <h1>{lines ? 'Tap inside your land' : 'Is your land here?'}</h1>
              {nearer?.town && <div className="valley-note" data-nearer>This is near {nearer.town.label}, which has its own landscape. <button type="button" className="valley-quiet" onClick={() => void way.town(nearer.town!, place).then((wrong) => { if (wrong) setError(wrong); })}>Go there</button></div>}
              {nearer && !nearer.town && !anywhere && <div className="valley-note" data-nearer>This is far from {town ?? valley.coop.name}. <button type="button" className="valley-quiet" onClick={() => way.map(place)}>Start here instead</button></div>}
              {here && !lines && <p className="valley-join" data-link={Math.round(here.metres)}><i aria-hidden="true" /><span>{here.metres === 0 ? 'The path runs right through here.' : `The path is ${farWords(here.metres)} from here. The gold line is the shortest way to join it. Only you see it, and it may cross a neighbor’s land.`}</span></p>}
              {lines ? <p>The white lines are public property lines. If you do not see yours, tap closer to it.</p> : <p>{parcelSource(place) ? 'Show the property lines and tap yours, or draw it yourself.' : 'Draw your land by tapping its corners.'} Not here? Tap the map to move.</p>}
              {parcelSource(place) && !lines && <button type="button" className="valley-go" disabled={busy} onClick={() => void showLines(place)}>{busy ? 'Asking for the lines…' : 'Show property lines'}</button>}
              <button type="button" className={parcelSource(place) ? 'valley-quiet' : 'valley-go'} onClick={() => { setNearer(null); setStep('draw'); setLines(null); setError(''); scene.current?.show({ link: null, outlines: [], draft: [] }); }}>{parcelSource(place) ? 'Draw it myself' : 'Draw my land'}</button>
              {parcelSource(place) && <small>{lines ? `These are tax-map lines, not a survey. Source: ${parcelSource(place)!.credit}.` : parcelsNotice(parcelSource(place)!)}</small>}
              {seaButton}
              <a className="valley-quiet valley-link" href={googleMaps(place)} rel="noreferrer" {...(app ? {} : { target: '_blank' })}>Look at this place in Google Maps</a>
              <small className="valley-photo-note">{flat ? '' : PHOTO_CREDIT}</small>
            </>
          )}
          {step === 'sea' && sea && (
            <>
              <h1>{sea.end.kind === 'closed' ? 'Where your water goes' : `From ${town ?? valley.coop.name} to the sea`}</h1>
              <p>{seaWords(sea)}</p>
              {sea.towns.length > 1 && <p>It passes near {sea.towns.map((t) => t.split(',')[0].replace(/ in .*(County|Region)$/, '')).join(', ').replace(/, ([^,]*)$/, ' and $1')}.</p>}
              <button type="button" className="valley-go" onClick={() => void shareSea()}>Ask a friend where theirs goes</button>
              <button type="button" className="valley-quiet" onClick={() => { home(); if (slug) look(false); }}>Back to the landscape</button>
              {said && <output className="valley-note">{said}</output>}
              <small>The blue line joins the points where each small watershed drains into the next, from US Geological Survey maps. It shows where water runs, not where animals travel.</small>
            </>
          )}
          {step === 'draw' && (
            <>
              <h1>Draw your land</h1>
              <p>{corners.text.replace(' Drag a corner to move it, or tap to add another.', ' Tap to add another, or use this outline.')}</p>
              <button type="button" className="valley-go" disabled={!corners.ready} onClick={() => openLand([...draft, draft[0]])}>Use this outline</button>
              <div className="valley-row"><button type="button" className="valley-quiet" disabled={!draft.length} onClick={() => { const d = draft.slice(0, -1); setDraft(d); scene.current?.show({ draft: d }); }}>Undo last corner</button><button type="button" className="valley-quiet" onClick={() => place && goTo(place)}>Cancel</button></div>
              <small>Your outline stays on this device until you add your part.</small>
            </>
          )}
          {step === 'pick' && land && !land.pieces.pieces.length && (
            <>
              <h1>{!land.plain ? words.beside : land.landId ? (land.name ?? 'Your land') : 'This is your land'}</h1>
              {!land.plain ? <p>It runs past to the {land.pieces.toward}. {words.besideWhy}</p> : <p>{plan ? 'It lies outside this drawing. It counts all the same.' : valley.drawing?.state === 'drawing' ? 'The 3D drawing is still being made. When it is ready, you will see the path near your land.' : 'There is no 3D drawing here. Your land and your neighbors’ land still go on one map.'}</p>}
              {land.landId ? <p className="valley-note">{land.name ?? 'Your land'} is in {valley.coop.name}.</p> : <button type="button" className="valley-go" onClick={next}>{valley.coop.member === 'active' ? 'Add my land' : anywhere ? 'Start a co-op here' : valley.founding ? `Start ${valley.coop.name}` : `Join ${valley.coop.name}`}</button>}
              <button type="button" className="valley-quiet" onClick={home}>Look somewhere else</button>
            </>
          )}
          {step === 'pick' && land && land.pieces.pieces.length > 0 && (
            <>
              <h1>{picks.length ? 'Your part' : 'The path runs through your land'}</h1>
              {sum || <p>{words.pick}</p>}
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
                  <label key={p.id}><input type="checkbox" checked={picks.includes(p.id)} onChange={() => choose(picks.includes(p.id) ? picks.filter((x) => x !== p.id) : [...picks, p.id].sort((a, b) => a - b))} /><span>Piece {p.id + 1}, {p.side} side, about {inUnit(partM2(land.pieces, [p.id]))} {unit}</span></label>
                ))}
              </details>
              <small>{OPEN_PART_NOTE} {words.small}</small>
            </>
          )}
          {step === 'about' && land && (
            valley.coop.member === 'pending' ? (
              <>
                <h1>Your request is with a steward</h1>
                <p>Your choice is kept on this device. Once {valley.coop.name} lets you in, open this page again and press “Go on where I left off”.</p>
                <button type="button" className="valley-go" onClick={home}>Back to the landscape</button>
              </>
            ) : !known ? (
              <>
                <h1>{land.pieces.pieces.length ? 'Sign in to add your part' : `Sign in to ${pull} ${valley.coop.name}`}</h1>
                {sum}
                <p>Your choice is kept on this device, so you come straight back to it.</p>
                {app ? <button type="button" className="valley-go" onClick={() => tellApp('signin')}>Sign in or create an account</button> : <a className="valley-go" target="_top" href={signInPath}>Sign in or create an account</a>}
                <button type="button" className="valley-quiet" onClick={() => setStep('pick')}>{land.pieces.pieces.length ? 'Change my part' : 'Back'}</button>
              </>
            ) : (
              <form onSubmit={(e) => { e.preventDefault(); const f = new FormData(e.currentTarget), v = (k: string) => { const x = f.get(k); return typeof x === 'string' ? x : ''; }; void save({ ...(land.landId ? {} : { name: v('land'), confirmed: f.get('confirmed') === 'on', ...(land.plain ? { land: v('kind') } : {}), ...(anywhere ? { elsewhere: v('elsewhere') } : {}) }), ...(valley.coop.member ? {} : { memberName: v('member') }) }); }}>
                <h1>{pull === 'start' ? `Start ${valley.coop.name}` : valley.coop.member === 'active' && land.plain ? 'Add your land' : land.pieces.pieces.length ? 'Add your part' : `Join ${valley.coop.name}`}</h1>
                {anywhere && <label className="valley-field">Nearest town and country<input name="elsewhere" required maxLength={110} placeholder="Keswick, England" autoComplete="off" /></label>}
                {pull === 'start' && <p className="valley-note">You are the first here. This starts a <b>public co-op</b> for {valley.founding || 'that place'}, so neighbors can find it and join. The name and outline of your land stay private.{anywhere && ' Neighbors see the town you write and a map of the area around it, to about 10 km.'}</p>}
                {sum}
                {!land.landId && <label className="valley-field">What do you call this land?<input name="land" required maxLength={100} placeholder={land.plain || plan?.cover === 'open' ? 'Home place' : 'Back woods'} autoComplete="off" /></label>}
                {!land.landId && land.plain && <label className="valley-field">{LAND_QUESTION}<select name="kind" required defaultValue=""><option value="" disabled>Choose one</option>{LAND_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></label>}
                {!valley.coop.member && pull === 'join' && <label className="valley-field">Your name in {valley.coop.name}<input name="member" required maxLength={80} defaultValue={name} autoComplete="name" /></label>}
                {!land.landId && <label className="valley-check"><input type="checkbox" name="confirmed" required /><span>{QUICK_CONFIRM}</span></label>}
                <button type="submit" className="valley-go" disabled={busy}>{busy ? 'Saving…' : pull === 'start' ? (land.pieces.pieces.length ? `Start ${valley.coop.name} with my part` : `Start ${valley.coop.name}`) : valley.coop.member ? (land.plain ? 'Add my land' : 'Add my part') : valley.coop.open ? (land.pieces.pieces.length ? 'Join and add my part' : 'Join') : 'Ask to join'}</button>
                <button type="button" className="valley-quiet" disabled={busy} onClick={() => setStep('pick')}>{land.pieces.pieces.length ? 'Change my part' : 'Back'}</button>
                <small>{valley.coop.member || valley.coop.open ? '' : 'A steward lets new members in. Your outline and your choice stay on this device until then. '}{land.plain ? 'Joining commits you to nothing.' : `${TOPICS.seen} ${OPEN_PART_NOTE}`}</small>
              </form>
            )
          )}
          {step === 'done' && land && (
            <>
              <h1>{first.founding !== undefined ? `You started ${valley.coop.name}` : !land.pieces.pieces.length ? `You are in ${valley.coop.name}` : j!.ok ? 'You joined the path' : 'You started the path here'}</h1>
              {sum}
              <p>{land.plain ? `Your land is on the map. ${valley.drawing?.state === 'drawing' ? 'The 3D drawing will be here when you come back.' : 'Every neighbor you bring makes it a landscape.'}` : !land.pieces.pieces.length ? `The path runs past you to the ${land.pieces.toward}. The neighbor on that side is the one to ask.` : j!.missing.length ? `The next piece is next door, to the ${sidesWords(j!.missing)}.` : j!.all.length ? `The path goes on next door, to the ${sidesWords(j!.all)}.` : 'Every part your neighbors add makes the path longer.'}</p>
              {meter}
              {app ? <button type="button" className="valley-go" onClick={() => tellApp('invite', { coop: coopId })}>{land.plain ? 'Invite a neighbor' : 'Ask that neighbor'}</button> : <Link className="valley-go" href="/home/#invite">{land.plain ? 'Invite a neighbor' : 'Ask that neighbor'}</Link>}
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
                <button type="button" className="valley-quiet" onClick={() => void shareValley()}>Share this landscape</button>
              </div>
              {said && <output className="valley-note">{said}</output>}
              <small>{land.plain ? 'Only you and your co-op’s stewards see the name and outline of your land. Nothing changes on it.' : `${TOPICS.after} ${TOPICS.seen}`}</small>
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

/** AR3 to AR6 (lib/landscape-around.mjs): what the public maps and people's sightings say of the whole landscape. */
function Here({ around, open, close }: { around: Around; open: boolean; close: () => void }) {
  const { cover, path, life, kept, roads } = around;
  const list = (items: { name: string; share: number }[]) => <ul>{items.map((x) => <li key={x.name}>{x.name}, about {Math.round(x.share)}%</li>)}</ul>;
  return (
    <div className="valley-here">
      <button type="button" className="valley-quiet" onClick={close}>Back</button>
      <h1>What lives here</h1>
      {life && <p>Plants and animals people have seen and recorded in and around this landscape. The ones seen most come first.</p>}
      {life?.map((g) => (
        <details key={g.id} className="valley-more" open={g.id === 'trees' || g.id === 'mammals' ? true : undefined}><summary>{g.title} ({g.kinds})</summary><ul>{g.most.map((x) => <li key={x.latin + x.name}>{x.name} <i>{x.latin}</i></li>)}</ul></details>
      ))}
      {cover && cover.natural.length > 0 && <details className="valley-more" open><summary>What would grow here by itself</summary><p>The vegetation the national map expects where nothing was cleared or built.</p>{list(cover.natural)}</details>}
      {cover && cover.now.length > 0 && <details className="valley-more"><summary>What grows here now</summary><p>About {cover.land.trees}% of the land is under trees, {cover.land.farmed}% is farmed and {cover.land.built}% is built on or paved.</p>{list(cover.now)}</details>}
      {(path || roads) && <details className="valley-more"><summary>What the path runs into</summary><ul>{path && !open && <li>About {path.woods}% of it is under trees already.</li>}{path && <li>About {path.farmed}% of it is farmed and {path.built}% is built on or paved.</li>}{path?.conserved !== undefined && <li>About {path.conserved}% of it is land managed for nature.</li>}{roads && <li>Main roads come onto it in about {roads.crossings} {roads.crossings === 1 ? 'place' : 'places'}. Each needs a look on the ground.</li>}</ul></details>}
      {kept && kept.signs.length > 0 && <details className="valley-more"><summary>Land managed for nature</summary><ul>{kept.signs.map((s) => <li key={s.text}>{s.text}</li>)}</ul></details>}
      <small>A list like this is not a survey. Some of these were brought here by people, and much that lives here has not been recorded. We never show where a plant or animal was seen. Gathered {around.at}. {around.credits.join('. ')}.</small>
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
