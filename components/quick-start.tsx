'use client';

// The short start (lib/quick-start.mjs, QS1 to QS6): name the land, draw it, confirm, go.
import { useState } from 'react';
import { DrawLand } from '@/components/draw-land';
import { Button } from '@/components/ui/button';
import {
  QUICK_CONFIRM,
  QUICK_DEFAULTS,
  QUICK_JOINED,
  QUICK_OUTSIDE,
  quickStart,
  runQuickStart,
} from '@/lib/quick-start.mjs';
import { takeOutline } from '@/lib/try-plan.mjs';

export function QuickStart({
  onDone,
  coop,
}: {
  onDone: (coopId: string, planned: boolean) => void;
  // NL5: the co-op a member has joined; their land is added to it instead of a new co-op.
  coop?: { id: string; version: number };
}) {
  const [landName, setLandName] = useState('');
  // TP3: an outline kept on the try page is offered here once. This screen is drawn in the
  // browser only, after the member's co-ops have loaded.
  const [outline, setOutline] = useState(() =>
    typeof window === 'undefined' ? '' : takeOutline(window.sessionStorage),
  );
  const [confirmed, setConfirmed] = useState(false);
  const [outside, setOutside] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = async () => {
    let geometry: unknown = null;
    try {
      geometry = JSON.parse(outline);
    } catch {
      geometry = null;
    }
    const plan = quickStart({
      landName,
      geometry,
      confirmed,
      outside,
      locale: navigator.language,
      joined: !!coop,
    });
    if (!plan.ok) return setError(plan.error);
    setBusy(true);
    setError('');
    const result = await runQuickStart(
      plan.steps,
      async (body: unknown) => {
        const response = await fetch('/api/workspaces', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
        });
        const answer = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        if (!response.ok)
          throw new Error(answer.error ?? 'The server did not answer.');
        return answer;
      },
      coop,
    );
    setBusy(false);
    if (!result.ok) setError(result.message);
    if (result.id) onDone(result.id, result.ok);
  };

  return (
    <section
      className="panel quick-start"
      data-quick-start={coop ? 'joined' : 'new'}
    >
      <p className="eyebrow">Plan my land</p>
      <h2>{coop ? 'Add your own land' : 'Start with your own land'}</h2>
      <p>
        Name it, draw its edges, and see ready sketches for your woods, field or
        yard.
      </p>
      <label className="quick-start-field">
        <span>What do you call this land?</span>
        <input
          name="landName"
          value={landName}
          maxLength={100}
          placeholder="Back woods"
          disabled={busy}
          onChange={(event) => setLandName(event.target.value)}
        />
      </label>
      <DrawLand value={outline} onChange={setOutline} disabled={busy} />
      <label className="quick-start-check">
        <input
          type="checkbox"
          name="confirmed"
          checked={confirmed}
          disabled={busy}
          onChange={(event) => setConfirmed(event.target.checked)}
        />
        <span>{QUICK_CONFIRM}</span>
      </label>
      <label className="quick-start-check">
        <input
          type="checkbox"
          name="outside"
          checked={outside}
          disabled={busy}
          onChange={(event) => setOutside(event.target.checked)}
        />
        <span>{QUICK_OUTSIDE}</span>
      </label>
      <p className="small">{coop ? QUICK_JOINED : QUICK_DEFAULTS}</p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <Button type="button" className="h-11" disabled={busy} onClick={start}>
        {busy ? 'Setting up…' : 'Show me plans for my land'}
      </Button>
    </section>
  );
}
