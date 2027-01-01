'use client';
// The first thing on the no-account page (TM1 to TM3 in docs/OPEN_DOOR.md): a person's own land on the
// real map. The sketch below it reads only the outline a person draws, so it cannot show the plan.
import Link from 'next/link';
import { useState } from 'react';
import { TownSearch } from '@/components/valley-door';
import './valley-page.css';

export function TryRealMap({ coop }: { coop: { id: string; name: string } | null }) {
  const [busy, setBusy] = useState(false);
  const go = (path: string) => { setBusy(true); window.location.assign(path); };
  return (
    <section className="panel quick-start try-real" data-try-real>
      <p className="eyebrow">No account needed</p>
      <h1>{coop ? `See your land with ${coop.name}` : 'See your land on the real map'}</h1>
      <p>One living path could join it to your neighbors’ land. See it in 3D, with the roads, streams and woods around you.</p>
      {coop ? <Link className="button primary" href={`/landscape/?coop=${coop.id}&invited=1`}>See the landscape</Link> : (
        <div className="try-town">
          <TownSearch busy={busy} pick={(t) => go(`/landscape/?town=${encodeURIComponent(t.label)}`)} coop={(id) => go(`/landscape/?coop=${id}`)} />
          <Link className="text-link" href="/landscape/?find=map">Not in the United States? Find it on the map</Link>
        </div>
      )}
      {busy && <output className="small">Flying there…</output>}
    </section>
  );
}
