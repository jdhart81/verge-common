'use client';
// The page a co-op takes to its town (docs/LIVING_VALLEY.md, LV5).
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { KINDS } from '@/lib/living-valley.mjs';
import { askForPlan } from '@/lib/second-neighbor.mjs';
import { inHectares, sizeWords, unitWords } from '@/lib/valley-part.mjs';
import { planFrame, planRings } from '@/lib/valley-plan.mjs';
import type { TownPage } from '@/server/valley';
import './valley-page.css';

const path = (packed: string[], frame: ReturnType<typeof planFrame>) => (planRings(packed, frame) as number[][][]).map((r) => `M${r.map(([x, y]) => `${Math.round(x)} ${Math.round(y)}`).join('L')}Z`).join('');

const never = () => () => {};

export function ValleyTown({ page, contact }: { page: TownPage; contact: string | null }) {
  const { plan, coop } = page, frame = planFrame(plan.box), living = !!plan.living, abroad = inHectares(plan), unit = unitWords(abroad), inUnit = (m2: number) => sizeWords(m2, abroad);
  const [open, setOpen] = useState(page.open), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const change = async () => {
    setBusy(true); setError('');
    const r = await fetch('/api/valley/part', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ do: 'town', open: !open, coopId: coop.id, requestId: crypto.randomUUID() }) }).catch(() => null);
    setBusy(false);
    if (r?.ok) setOpen(!open); else setError(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'No answer came back. Check your connection and try again.');
  };
  const address = `${useSyncExternalStore(never, () => location.origin, () => '')}/landscape/town/?coop=${coop.id}`;
  return (
    <article className="valley-town">
      {page.steward && (
        <aside className="panel valley-town-tools">
          <h2>{open ? 'This page is open to your town' : 'Only your co-op sees this page'}</h2>
          <p>{open ? 'Anyone with its address can read it. Close it at any time.' : 'Open it when your co-op is ready. Anyone with its address can then read it. It shows no names, no land and no place that anyone marked.'}</p>
          <div className="valley-row">
            <button type="button" className={open ? 'button outline' : 'button primary'} disabled={busy} onClick={() => void change()}>{busy ? 'Saving…' : open ? 'Close it' : 'Open it to our town'}</button>
            <button type="button" className="button outline" onClick={() => window.print()}>Print it</button>
            {living && contact && <a className="button outline" href={`mailto:${contact}?subject=${encodeURIComponent(`The full landscape plan: ${plan.title}`)}&body=${encodeURIComponent(`We are ${coop.name}. We have started a living model of ${plan.place} and would like to talk about the full, reviewed plan for our town.\n\nOur page: ${address}\nOur town or towns:\nWho we have talked to there:\n`)}`}>Ask for the full plan</a>}
          </div>
          {living && <p className="small">“Ask for the full plan” opens an email to Viridis Conservation, which reviews and completes landscape plans as paid work. Nothing is sent until you send it.</p>}
          {error && <p role="alert" className="valley-error">{error}</p>}
        </aside>
      )}
      <p className="eyebrow">{coop.name}</p>
      <h1>{living ? 'A landscape plan, started by the people who own the land' : 'The plan for our landscape'}</h1>
      <p className="lede">This is {plan.place}. The green is a path where woods could grow old and stay joined, from the ridges to the river.{page.together ? ` So far ${page.together.neighbors} landowners have said they are open to adding about ${inUnit(page.together.areaM2)} ${unit} of it.` : ' Landowners are finding their own land in it now.'}</p>
      <figure>
        <svg viewBox={`0 0 ${Math.round(frame.width)} ${Math.round(frame.height)}`} aria-labelledby="valley-map">
          <title id="valley-map">{`Map of ${plan.place} with the path in green${page.shown.rings.length ? ' and the parts landowners agreed to show in dark green inside a gold line' : ''}.`}</title>
          <defs><clipPath id="shed"><path d={path(plan.shed, frame)} clipRule="evenodd" /></clipPath></defs>
          <g clipPath="url(#shed)">
            <image href={plan.ground} width={frame.width} height={frame.height} preserveAspectRatio="none" />
            <path d={path(plan.corridor, frame)} fillRule="evenodd" fill="#2f7d4e" fillOpacity="0.8" />
            {page.shown.rings.length > 0 && <path d={path(page.shown.rings, frame)} fillRule="evenodd" fill="#0f4a2f" stroke="#f2c14e" strokeWidth={frame.width / 75} strokeLinejoin="round" paintOrder="stroke" />}
          </g>
          <path d={path(plan.shed, frame)} fill="none" stroke="#17342b" strokeWidth={frame.width / 300} />
        </svg>
        <figcaption>{plan.title}. {living ? 'First drawing by the engine from public maps. Nobody has checked it.' : `Reviewed ${plan.reviewed}.`}{page.shown.rings.length > 0 && ' Dark green in gold: parts whose owners agreed to show them.'}</figcaption>
      </figure>
      <h2>What it shows today</h2>
      <dl className="valley-facts">
        {page.hectares && <div><dt>The landscape</dt><dd>{inUnit(page.hectares * 10_000)} {unit}</dd></div>}
        <div><dt>The path</dt><dd>about {inUnit(plan.acres * 4046.8564224)} {unit}{page.share ? `, ${Math.round(page.share * 100)}% of the landscape` : ''}</dd></div>
        {plan.of && <div><dt>Streams it follows</dt><dd>{plan.of.lines.toLocaleString('en-US')} mapped stream lines</dd></div>}
        <div><dt>Landowners open to adding a part</dt><dd>{page.together ? `${page.together.neighbors}, about ${inUnit(page.together.areaM2)} ${unit}` : 'Told here from three on'}</dd></div>
        {page.known.length > 0 && <div><dt>What they know about their land</dt><dd>{page.known.map(({ kind, count }) => `${count} ${KINDS[kind as keyof typeof KINDS][count === 1 ? 'single' : 'many']}`).join(', ')}</dd></div>}
      </dl>
      {living && (
        <>
          <h2>What the full plan adds</h2>
          <ul>
            <li>A person checks every line and sets the widths for this landscape.</li>
            <li>Every place where a road breaks the path, and which of them matter most.</li>
            <li>Second ways round, so one break does not cut off a branch.</li>
            <li>How the path ties into the forest and protected land already there.</li>
            <li>A ranked list of places to start, with the map files and a 3D model for the town.</li>
          </ul>
        </>
      )}
      {living && contact && !page.steward && (
        <section className="panel" data-ask>
          <h2>For a town, a land trust or a district</h2>
          <p>Viridis Conservation reviews and completes plans like this one as paid work. Tell us what you need and we will answer.</p>
          <a className="button outline" href={askForPlan(contact, plan, coop.name)}>Ask about the full plan</a>
          <p className="small">It opens an email. Nothing is sent until you send it.</p>
        </section>
      )}
      {coop.public && <p className="valley-town-tools"><Link className="button primary" href={`/landscape/?coop=${coop.id}`}>See it in 3D and find your land</Link></p>}
      <p className="small">Being open to adding a part is not a contract or an easement. It binds nobody and protects nothing by itself. The map shows how woods lie on the land and whether they touch. It does not show that any animal uses them, and it is not a survey. {plan.credit}</p>
    </article>
  );
}
