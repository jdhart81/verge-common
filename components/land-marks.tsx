'use client';
// A person's own field marks on the land map (lib/land-marks.mjs, FM1 to FM6). Nobody else sees them.
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ControlLabel } from '@/components/ui/label';
import content from '@/content/land-map.json';
import { middle, sizeWords } from '@/lib/coverage.mjs';
import { lengthWords, lineMetres } from '@/lib/land-marks.mjs';
import { validateBoundary } from '@/lib/monitoring.mjs';

export type MarkKind = 'tree' | 'point' | 'line' | 'area';
export type Mark = { id: string; version: number; kind: MarkKind; points: number[][]; name: string; note: string; species: string; trunkCm: number | null; markedAt: number };
type Result = { id: string; status: 'saved' | 'conflict' | 'refused'; version?: number; error?: string; mark?: Mark | null };
export const KINDS: { kind: MarkKind; label: string; add: string }[] = [
  { kind: 'tree', label: 'Tree', add: 'A tree' }, { kind: 'point', label: 'Place', add: 'A place' },
  { kind: 'line', label: 'Line', add: 'A line' }, { kind: 'area', label: 'Area', add: 'An area' },
];
const label = (kind: MarkKind) => KINDS.find((k) => k.kind === kind)!.label;
export const markTitle = (m: Mark) => m.name || m.species || label(m.kind);
export function aboutMark(m: Mark) {
  let size = '';
  if (m.kind === 'line') size = lengthWords(lineMetres(m.points), m.points[0]);
  if (m.kind === 'area') { try { size = sizeWords(validateBoundary({ type: 'Polygon', coordinates: [[...m.points, m.points[0]]] }).areaSquareMetres, middle(m.points)); } catch { size = ''; } }
  if (m.trunkCm) size = `trunk ${m.trunkCm} cm (${(m.trunkCm / 2.54).toFixed(1)} in) across`;
  return [label(m.kind), m.name && m.species, size, new Date(m.markedAt).toLocaleDateString(undefined, { dateStyle: 'medium' })].filter(Boolean).join(' · ');
}
async function send(change: Record<string, unknown>): Promise<Result> {
  const r = await fetch('/api/marks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ marks: [change] }) });
  const value = (await r.json().catch(() => ({}))) as { results?: Result[]; error?: string };
  if (r.status === 401) throw new Error('Your session ended. Sign in again to continue.');
  if (!r.ok || !value.results) throw new Error(value.error ?? 'That did not work. Try again.');
  if (value.results[0].status === 'refused') throw new Error(value.results[0].error);
  return value.results[0];
}
const contentOf = (m: Mark) => ({ kind: m.kind, points: m.points, name: m.name, note: m.note, species: m.species, trunkCm: m.trunkCm, markedAt: m.markedAt });

export function MarkForm({ kind, points, mark, back, done }: { kind: MarkKind; points: number[][]; mark: Mark | null; back: () => void; done: (mark: Mark) => void }) {
  const [name, setName] = useState(mark?.name ?? '');
  const [note, setNote] = useState(mark?.note ?? '');
  const [species, setSpecies] = useState(mark?.species ?? '');
  const [trunk, setTrunk] = useState(mark?.trunkCm ? String(mark.trunkCm) : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [other, setOther] = useState<Result | null>(null);
  // FM2: one ID for this mark, however often it is sent
  const made = useRef<{ id: string; at: number } | null>(null);
  const save = async (base: number) => {
    if (busy) return;
    made.current ??= { id: mark?.id ?? crypto.randomUUID(), at: mark?.markedAt ?? Date.now() };
    setBusy(true); setError('');
    const next: Mark = { id: made.current.id, version: base, kind, points, name: name.trim(), note: note.trim(), species: species.trim(), trunkCm: trunk.trim() ? Number(trunk) : null, markedAt: made.current.at };
    try {
      const result = await send({ id: next.id, base, ...contentOf(next) });
      if (result.status === 'conflict') setOther(result);
      else return done({ ...next, version: result.version! });
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  return (
    <form className="panel" aria-label="About this mark" onSubmit={(e) => { e.preventDefault(); void save(mark?.version ?? 0); }}>
      <h2>{mark ? 'Change this mark' : 'About this mark'}</h2>
      <ControlLabel>Name (optional) <Input name="name" value={name} maxLength={100} placeholder={kind === 'tree' ? 'The big maple' : 'Old stone wall'} onChange={(e) => setName(e.target.value)} /></ControlLabel>
      {kind === 'tree' && <>
        <ControlLabel>Kind of tree (optional) <Input name="species" value={species} maxLength={80} placeholder="Sugar maple" onChange={(e) => setSpecies(e.target.value)} /></ControlLabel>
        <ControlLabel>Trunk width at chest height, in centimetres (optional) <Input name="trunkCm" type="number" inputMode="decimal" min="0.1" max="1500" step="0.1" value={trunk} onChange={(e) => setTrunk(e.target.value)} /></ControlLabel>
      </>}
      <ControlLabel>Note (optional) <Textarea name="note" value={note} maxLength={1000} rows={3} onChange={(e) => setNote(e.target.value)} /></ControlLabel>
      <p className="small">{content.words.marks}</p>
      {error && <p role="alert" className="form-error">{error}</p>}
      {other ? (
        <div role="alert" className="notice">
          <p>{content.words.markConflict}</p>
          {other.mark ? <p><strong>{markTitle(other.mark)}</strong> · {aboutMark(other.mark)}{other.mark.note && ` · ${other.mark.note}`}</p> : <p>There, it was removed. Yours can be kept as a new mark.</p>}
          <div className="button-row">
            <Button type="button" disabled={busy} onClick={() => { const at = other.version!; if (!other.mark) made.current = { id: crypto.randomUUID(), at: made.current!.at }; setOther(null); void save(other.mark ? at : 0); }}>Keep mine</Button>
            {other.mark && <Button type="button" variant="outline" onClick={() => done(other.mark!)}>Use the other</Button>}
          </div>
        </div>
      ) : (
        <div className="button-row">
          <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save my mark'}</Button>
          <Button type="button" variant="outline" disabled={busy} onClick={back}>Back to the map</Button>
        </div>
      )}
    </form>
  );
}

export function MarkList({ marks, busy, show, edit, removed }: { marks: Mark[]; busy: boolean; show: (m: Mark) => void; edit: (m: Mark) => void; removed: (id: string) => void }) {
  const [asking, setAsking] = useState('');
  const [error, setError] = useState('');
  const [all, setAll] = useState(false);
  if (!marks.length) return null;
  const remove = async (m: Mark) => {
    setError('');
    try {
      const result = await send({ id: m.id, base: m.version, removed: true });
      if (result.status === 'conflict' && result.mark) return setError('This mark was changed on another device. Reload the page, then remove it.');
      setAsking(''); removed(m.id);
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <section className="panel" aria-label="Your marks">
      <h2>Your marks</h2>
      <p className="small">{content.words.marks}</p>
      {error && <p role="alert" className="form-error">{error}</p>}
      <ul className="land-map-list">
        {(all ? marks : marks.slice(0, 20)).map((m) => (
          <li key={m.id} data-mark={m.kind}>
            <div><strong>{markTitle(m)}</strong><p className="small">{aboutMark(m)}</p>{m.note && <p className="small">{m.note}</p>}</div>
            <div className="button-row">
              {asking === m.id ? <>
                <Button type="button" onClick={() => void remove(m)}>Remove it</Button>
                <Button type="button" variant="outline" onClick={() => setAsking('')}>Keep it</Button>
              </> : <>
                {!busy && <><Button type="button" variant="outline" aria-label={`Show ${markTitle(m)} on the map`} onClick={() => show(m)}>Show</Button>
                <Button type="button" variant="outline" aria-label={`Change ${markTitle(m)}`} onClick={() => edit(m)}>Change</Button></>}
                <Button type="button" variant="outline" aria-label={`Remove ${markTitle(m)}`} onClick={() => setAsking(m.id)}>Remove</Button>
              </>}
            </div>
          </li>
        ))}
      </ul>
      {!all && marks.length > 20 && <Button type="button" variant="outline" onClick={() => setAll(true)}>Show all {marks.length}</Button>}
    </section>
  );
}
