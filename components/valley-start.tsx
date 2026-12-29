'use client';
// Where a co-op has no valley plan yet: a steward has a first one drawn (docs/LIVING_VALLEY.md).
import { useEffect, useState } from 'react';
import { ask } from '@/lib/app-bridge.mjs';
import { PLACES } from '@/lib/valley-maker.mjs';
import { TOWNS } from '@/lib/valley-towns.mjs';
import type { Valley } from '@/server/valley';

type Start = { place: number[]; town?: string };
const middle = (ring: number[][]) => [0, 1].map((k) => ring.slice(1).reduce((t, p) => t + p[k], 0) / (ring.length - 1));
const covered = ([x, y]: number[]) => PLACES.some(({ box: [w, s, e, n] }) => x > w && x < e && y > s && y < n);

export function ValleyStart({ valley, known, busy, error, contact, start, update }: { valley: Valley; known: boolean; busy: boolean; error: string; contact: string | null; start: (body: Start) => void; update: (value: Valley) => void }) {
  const { coop, drawing } = valley, [town, setTown] = useState(''), lands = valley.mine.filter((l) => covered(middle(l.ring)));
  const working = drawing?.state === 'drawing';
  useEffect(() => {
    if (!working) return;
    const timer = setInterval(() => {
      void ask(`/api/valley?coop=${coop.id}`).then(({ status, value }) => { if (status === 200) update(value as Valley); }).catch(() => {});
    }, 6000);
    return () => clearInterval(timer);
  }, [working, coop.id, update]);

  if (working)
    return (
      <section className="panel valley-none" data-drawing="yes">
        <h1>Your valley is being drawn</h1>
        <output>We are reading the public maps of {drawing?.town ? `the valley around ${drawing.town}` : 'your valley'}: its streams, its lakes and its hills. {drawing?.slow ? 'Those maps are slow to answer just now. We keep asking by ourselves, so there is nothing you need to do.' : 'It usually takes a few minutes.'}</output>
        <p>It started by itself when your co-op named its town. You can close this page. The valley will be here when you come back.</p>
      </section>
    );
  const at = TOWNS.find((t) => t.label === town);
  return (
    <section className="panel valley-none" data-drawing="no">
      <h1>{drawing?.can ? 'Draw your valley' : 'There is no valley map here yet'}</h1>
      <p>With one, everyone in {coop.name} can see a path of old woods through your whole valley in 3D, find their own land in it, and pick the part they are open to adding. What they add builds the plan you can take to your town.</p>
      {drawing?.state === 'failed' && <p role="alert" className="valley-error">{drawing.why}</p>}
      {drawing?.can ? (
        <form onSubmit={(e) => { e.preventDefault(); if (at) start({ place: [...at.place], town: at.label }); }}>
          {lands.map((l) => <button key={l.landId} type="button" className="button primary" disabled={busy} onClick={() => start({ place: middle(l.ring) })}>Draw the valley around {l.name}</button>)}
          <label className="valley-field">{lands.length ? 'Or pick a town' : 'Which town are your woods in?'}
            <select required value={town} onChange={(e) => setTown(e.target.value)}><option value="">Choose a town</option>{TOWNS.map((t) => <option key={t.label}>{t.label}</option>)}</select>
          </label>
          <button type="submit" className={lands.length ? 'button outline' : 'button primary'} disabled={!at || busy}>{busy ? 'Starting…' : 'Draw our valley'}</button>
          {error && <p role="alert" className="valley-error">{error}</p>}
          <p className="small">It is free. The engine draws it from public maps of the US Geological Survey, which are asked for the valley around one place, rounded to about a kilometer. No land, name or co-op is sent. It is a first drawing that nobody has checked, and it says so.</p>
        </form>
      ) : (
        <p>{coop.member === 'active' ? 'A steward of your co-op can have a first one drawn from this page, for free.' : known ? `A steward of ${coop.name} can have a first one drawn.` : `Are you a steward of ${coop.name}? Sign in to have a first one drawn.`} The first drawing covers Vermont and the Flathead in Montana so far.</p>
      )}
      {contact && <p className="small">Somewhere else? <a href={`mailto:${contact}?subject=${encodeURIComponent(`A valley map for ${coop.name}`)}&body=${encodeURIComponent('Our valley or towns:\nAbout how many landowners we know:\nWhat we hope for:\n')}`}>Ask us for a map of your valley</a>.</p>}
    </section>
  );
}
