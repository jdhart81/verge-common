'use client';

// Try it without an account (lib/try-plan.mjs, TP1 to TP5).
import { useState } from 'react';
import { DrawLand } from '@/components/draw-land';
import { WoodsPlan } from '@/components/field-design-panel';
import {
  TRY_KEEP_NOTE,
  TRY_SCOPE,
  TRY_SIGNUP,
  stashOutline,
  tryRing,
} from '@/lib/try-plan.mjs';

export function TryPlan() {
  const [outline, setOutline] = useState('');
  const ring = tryRing(outline);
  return (
    <section className="panel quick-start" data-try-plan>
      <p className="eyebrow">No account needed</p>
      <h1>Try it on your woods</h1>
      <p>
        Draw the edges of your woods and see where a corridor that grows old
        could run.
      </p>
      <DrawLand value={outline} onChange={setOutline} disabled={false} />
      {ring && (
        <WoodsPlan
          ring={ring}
          state={null}
          busy={false}
          solo
          keepLabel="Keep this sketch: make a free account"
          onKeep={() => {
            stashOutline(outline, window.sessionStorage);
            window.location.assign(TRY_SIGNUP);
          }}
        />
      )}
      {ring && <p className="small">{TRY_KEEP_NOTE}</p>}
      <p className="small">{TRY_SCOPE}</p>
    </section>
  );
}
