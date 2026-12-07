'use client';

// The short start (lib/quick-start.mjs, QS1 to QS6): name the land, draw it, confirm, go.
import { useState } from 'react';
import { BoundaryEditor } from '@/components/boundary-editor';
import { Button } from '@/components/ui/button';
import {
  QUICK_CONFIRM,
  QUICK_DEFAULTS,
  QUICK_OUTSIDE,
  quickStart,
  runQuickStart,
} from '@/lib/quick-start.mjs';

export function QuickStart({
  onDone,
}: {
  onDone: (coopId: string, planned: boolean) => void;
}) {
  const [landName, setLandName] = useState('');
  const [outline, setOutline] = useState('');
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
    });
    if (!plan.ok) return setError(plan.error);
    setBusy(true);
    setError('');
    const result = await runQuickStart(plan.steps, async (body: unknown) => {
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
    });
    setBusy(false);
    if (!result.ok) setError(result.message);
    if (result.id) onDone(result.id, result.ok);
  };

  return (
    <section className="panel quick-start" data-quick-start>
      <p className="eyebrow">Plan my land</p>
      <h2>Start with your own land</h2>
      <p>
        Name it, draw its edges, and see ready sketches for your woods, field
        or yard.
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
      <p className="quick-start-hint">
        Press “Load background map”, find your land, then tap each corner of
        it. Rough is fine; you can redraw it later.
      </p>
      <BoundaryEditor value={outline} onChange={setOutline} disabled={busy} />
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
      <p className="small">{QUICK_DEFAULTS}</p>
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
