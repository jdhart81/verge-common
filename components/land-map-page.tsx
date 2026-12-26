'use client';
// The land map (docs/LAND_MAP.md, LV1 to LV4): land and corridor from GET /api/map, and one way to
// add land: tap its corners or walk its edge, answer four questions, save (POST /api/land).
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BoundaryMap } from '@/components/boundary-map';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ControlLabel } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import content from '@/content/land-map.json';
import { draftText } from '@/lib/boundary-editor.mjs';
import { middle, sizeWords } from '@/lib/coverage.mjs';
import { corners, chosenCorner, drawWords, movedCorner, withCorner, withoutCorner, withoutLast } from '@/lib/draw-land.mjs';
import { landFeatures } from '@/lib/land-map.mjs';
import { LAND_KINDS, LAND_QUESTION, QUICK_CONFIRM, QUICK_OUTSIDE } from '@/lib/quick-start.mjs';
import { walkedCorners, walkedMetres, withFix } from '@/lib/walk-land.mjs';
import './land-map-page.css';

type Fix = { lon: number; lat: number; at: number };
type Coop = { id: string; name: string; visibility: string; steward: boolean; version: number; hidden: number; canAdd: boolean };
type Land = { id: string; coopId: string; coopName: string; who: 'mine' | 'record' | 'shown'; name: string; woods: boolean; reviewed: boolean; shown: boolean; squareMetres: number | null; ring: number[][] };
type LandMap = { coops: Coop[]; land: Land[]; more: number; corridor: { coopId: string; rings: number[][][] }[] };
const { words, colors } = content;

async function read<T>(r: Response): Promise<T> {
  const value = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (r.status === 401) throw new Error('Your session ended. Sign in again to continue.');
  if (!r.ok) throw new Error(value.error ?? 'That did not work. Try again.');
  return value;
}
const says = (piece: Land) =>
  piece.who === 'shown' ? 'A neighbor’s land, shown with their agreement'
    : piece.who === 'record' ? 'A neighbor’s land. You see it because you are a steward'
      : piece.shown ? 'Yours. Members of this co-op can see its outline' : 'Yours. Only you and the stewards see it';
const about = (l: Land) => [l.coopName === l.name ? '' : l.coopName, l.squareMetres ? sizeWords(l.squareMetres, middle(l.ring)) : '', says(l)].filter(Boolean).map((t) => ` · ${t}`).join('');

export function LandMapPage() {
  const [data, setData] = useState<LandMap | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'look' | 'tap' | 'walk' | 'answers'>('look');
  const [outline, setOutline] = useState('');
  const [choice, setChoice] = useState<{ index: number; text: string } | null>(null);
  const [tooFarOut, setTooFarOut] = useState(false);
  const [path, setPath] = useState<Fix[]>([]);
  const [weak, setWeak] = useState(false);
  const [picked, setPicked] = useState('');
  const [focus, setFocus] = useState<{ point: number[]; request: number; zoom: number } | null>(null);
  const watch = useRef<number | null>(null);

  useEffect(() => {
    let gone = false;
    fetch('/api/map').then((r) => read<LandMap>(r)).then(
      (map) => { if (!gone) setData(map); },
      (e: Error) => { if (!gone) setError(e.message); },
    );
    return () => { gone = true; };
  }, []);

  // LV2, WK4: the position is watched only during a walk, and stops with it or with the page
  const stopWatching = useCallback(() => {
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    watch.current = null;
  }, []);
  useEffect(() => stopWatching, [stopWatching]);
  const goTo = (ring: number[][]) => {
    const point = middle(ring);
    if (point) setFocus((f) => ({ point, request: (f?.request ?? 0) + 1, zoom: content.landZoom - 1 }));
  };
  const walk = () => {
    if (!navigator.geolocation) return setError('This browser cannot give a position. Tap the corners instead.');
    setOutline(''); setPath([]); setWeak(true); setError(''); setMessage(''); setMode('walk');
    let first = true;
    watch.current = navigator.geolocation.watchPosition(
      ({ coords, timestamp }) => {
        const fix = { lon: coords.longitude, lat: coords.latitude, accuracy: coords.accuracy, at: timestamp };
        setWeak(coords.accuracy > content.walk.accuracyMetres);
        setPath((now) => withFix(now, fix) as Fix[]);
        if (first) { first = false; setFocus((f) => ({ point: [fix.lon, fix.lat], request: (f?.request ?? 0) + 1, zoom: 17 })); }
      },
      (problem) => {
        if (problem.code !== problem.PERMISSION_DENIED) return setWeak(true);
        stopWatching(); setMode('look');
        setError('This page may not use your position. Allow it in your browser, or tap the corners instead.');
      },
      { enableHighAccuracy: true, maximumAge: 0 },
    );
  };
  const finishWalk = () => {
    stopWatching();
    const walked = walkedCorners(path);
    if (walked.length < 3) { setMode('look'); setError('That walk was too short to make an outline. Try again, or tap the corners instead.'); return; }
    setOutline(draftText(walked)); setPath([]); setMode('tap');
  };
  const cancel = () => { stopWatching(); setMode('look'); setOutline(''); setPath([]); setError(''); };

  const features = useMemo(() => landFeatures((data ?? {}) as Parameters<typeof landFeatures>[0]) as GeoJSON.FeatureCollection, [data]);
  const points = useMemo(() => (mode === 'walk' ? [] : corners(outline).points), [mode, outline]);
  const trail = useMemo(() => (mode === 'walk' ? path.map((f) => [f.lon, f.lat]) : undefined), [mode, path]);
  if (!data) return error ? <p role="alert" className="form-error">{error}</p> : <output>Loading your land…</output>;

  const status = drawWords(outline);
  const chosen = chosenCorner(choice, outline);
  const piece = data.land.find((l) => l.id === picked);
  const first = data.land.find((l) => l.who === 'mine') ?? data.land[0];
  const hidden = data.coops.reduce((n, c) => n + c.hidden, 0) + data.more;
  return (
    <div className="land-map">
      <p>{data.land.length ? 'Your land and your co-ops’ land in one place.' : words.empty}</p>
      {message && <output className="notice block">{message}</output>}
      {error && <p role="alert" className="form-error">{error}</p>}
      {!open ? (
        <div className="panel">
          <p>{words.providers}</p>
          <Button type="button" className="h-11" onClick={() => setOpen(true)}>Show the map</Button>
        </div>
      ) : (
        <>
          <BoundaryMap
            label="Live map of your land and your co-ops’ land"
            points={points}
            reference={trail}
            near={first?.ring[0]}
            land={features}
            follow
            drawing={mode === 'tap'}
            photoToggle
            tapToDraw={mode === 'tap'}
            disabled={mode === 'answers'}
            focus={focus}
            onPick={(id) => setPicked(id)}
            onAdd={(point) => setOutline(withCorner(outline, point))}
            onMove={(index, point) => setOutline(movedCorner(outline, index, point))}
            onTooFarOut={setTooFarOut}
            onSelect={(index) => setChoice({ index, text: outline })}
            selected={mode === 'tap' ? chosen : undefined}
            onRemove={mode === 'tap' ? (index) => setOutline(withoutCorner(outline, index)) : undefined}
            onOutline={mode === 'tap' ? setOutline : undefined}
            under={
              <>
              <div className="land-map-words" aria-live="polite">
                {mode === 'tap' && <p>{tooFarOut && !points.length ? words.zoom : status.text}</p>}
                {mode === 'walk' && <p data-walk>{weak ? words.walkWeak : words.walkStart} {path.length > 1 && `${Math.round(walkedMetres(path))} m walked.`}</p>}
                {mode === 'look' && piece && (
                  <p data-picked><strong>{piece.name || (piece.woods ? 'Woods' : 'Land')}</strong>{about(piece)}</p>
                )}
              </div>
          <div className="button-row land-map-buttons">
            {mode === 'look' && <>
              <Button type="button" onClick={() => { setOutline(''); setPicked(''); setMessage(''); setMode('tap'); }}>Draw land by tapping</Button>
              <Button type="button" variant="outline" onClick={walk}>Walk the edge</Button>
            </>}
            {mode === 'tap' && <>
              <Button type="button" disabled={!status.ready} onClick={() => setMode('answers')}>Use this outline</Button>
              <Button type="button" variant="outline" disabled={!points.length} onClick={() => setOutline(withoutLast(outline))}>Undo last corner</Button>
              <Button type="button" variant="outline" onClick={cancel}>Cancel</Button>
            </>}
            {mode === 'walk' && <>
              <Button type="button" disabled={path.length < 3} onClick={finishWalk}>I’m back at the start</Button>
              <Button type="button" variant="outline" onClick={cancel}>Cancel</Button>
            </>}
          </div>
              </>
            }
          />
          <p className="small">{mode === 'walk' ? `${words.walkNote} ` : ''}{words.location}</p>
          {mode === 'answers' && (
            <AddLand
              coops={data.coops.filter((c) => c.canAdd)}
              outline={outline}
              back={() => setMode('tap')}
              done={(map, landId) => {
                setData(map); setMode('look'); setOutline(''); setPicked(landId);
                setMessage('Your land is saved.');
                const ring = map.land.find((l) => l.id === landId)?.ring;
                if (ring) goTo(ring);
              }}
            />
          )}
          <ul className="land-map-key" aria-label="What the colors mean">
            {([['mine', 'Yours'], ['record', 'Records you review as a steward'], ['shown', 'Shown by neighbors'], ['corridor', words.corridor]] as const)
              .filter(([who]) => (who === 'corridor' ? data.corridor.length : data.land.some((l) => l.who === who)))
              .map(([who, text]) => <li key={who}><span style={{ background: colors[who] }} aria-hidden="true" />{text}</li>)}
          </ul>
        </>
      )}
      {data.land.length > 0 && (
        <section className="panel" aria-label="Land on the map">
          <h2>Land on the map</h2>
          <ul className="land-map-list">
            {data.land.map((l, i) => (
              <li key={l.id} data-land={l.who}>
                <div>
                  <strong>{l.name || (l.woods ? 'Woods' : 'Land')}</strong>
                  <p className="small">{about(l).slice(3)}</p>
                </div>
                <div className="button-row">
                  {open && mode === 'look' && <Button type="button" variant="outline" aria-label={`Show ${l.name || `land ${i + 1}`} on the map`} onClick={() => { setPicked(l.id); goTo(l.ring); }}>Show</Button>}
                  {l.who !== 'shown' && <Link href={`/workspace/?coop=${l.coopId}&tab=land`}>Open co-op</Link>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {hidden > 0 && <p className="small">{hidden === 1 ? '1 more piece is not shown, because its owner has not chosen to show it.' : `${hidden} more pieces are not shown.`}</p>}
    </div>
  );
}

/** LV3: four answers, nothing assumed, one request ID until it is saved. */
function AddLand({ coops, outline, back, done }: { coops: Coop[]; outline: string; back: () => void; done: (map: LandMap, landId: string) => void }) {
  const [name, setName] = useState('');
  const [land, setLand] = useState('');
  const [coopId, setCoopId] = useState(coops.length === 1 ? coops[0].id : '');
  const [confirmed, setConfirmed] = useState(false);
  const [outside, setOutside] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef({ key: '', id: '' });
  return (
    <form className="panel" aria-label="About this land" onSubmit={async (e) => {
      e.preventDefault();
      if (busy) return;
      setBusy(true); setError('');
      const answers = { name, land, geometry: JSON.parse(outline), confirmed, outside, locale: navigator.language, ...(coopId ? { coopId } : {}) };
      const key = JSON.stringify(answers);
      if (request.current.key !== key) request.current = { key, id: crypto.randomUUID() };
      try {
        const saved = await read<{ map: LandMap; landId: string }>(await fetch('/api/land', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...answers, requestId: request.current.id }) }));
        done(saved.map, saved.landId);
      } catch (problem) {
        setError((problem as Error).message);
        setBusy(false);
      }
    }}>
      <h2>About this land</h2>
      <ControlLabel>What do you call it? <Input name="name" value={name} maxLength={100} required placeholder="Back woods" onChange={(e) => setName(e.target.value)} /></ControlLabel>
      <fieldset className="quick-start-share">
        <legend>{LAND_QUESTION}</legend>
        {LAND_KINDS.map((kind) => (
          <label className="quick-start-check" key={kind.id}>
            <input type="radio" name="land" value={kind.id} required checked={land === kind.id} onChange={() => setLand(kind.id)} /><span>{kind.label}</span>
          </label>
        ))}
      </fieldset>
      {coops.length > 0 && (
        <ControlLabel>Which co-op? 
          <NativeSelect name="coop" value={coopId} onChange={(e) => setCoopId(e.target.value)}>
            {coops.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>)}
            <NativeSelectOption value="">Start a private co-op for this land</NativeSelectOption>
          </NativeSelect>
        </ControlLabel>
      )}
      <label className="quick-start-check"><input type="checkbox" name="confirmed" required checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} /><span>{QUICK_CONFIRM}</span></label>
      <label className="quick-start-check"><input type="checkbox" name="outside" checked={outside} onChange={(e) => setOutside(e.target.checked)} /><span>{QUICK_OUTSIDE}</span></label>
      <p className="small">{words.private}{coopId ? '' : ' This starts a private co-op with only you in it, named after your land.'}</p>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="button-row">
        <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save my land'}</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={back}>Back to the map</Button>
      </div>
    </form>
  );
}
