'use client';

// The short start (lib/quick-start.mjs, QS1 to QS7): name the land, say what it is, draw it, confirm, go.
// Shown and done are each counted once by name only (lib/step-counts.mjs, SC1 to SC3).
import { useEffect, useState } from 'react';
import { TOWNS } from '@/lib/valley-towns.mjs';
import { DrawLand } from '@/components/draw-land';
import { Button } from '@/components/ui/button';
import {
  LAND_KINDS,
  LAND_QUESTION,
  QUICK_CONFIRM,
  QUICK_DEFAULTS,
  QUICK_JOINED,
  QUICK_OUTSIDE,
  SHARE_PLACE,
  SHARE_PRIVATE,
  SHARE_PUBLIC,
  SHARE_QUESTION,
  quickStart,
  runQuickStart,
} from '@/lib/quick-start.mjs';
import { dropOutline, keptOutline } from '@/lib/try-plan.mjs';
import { WoodsPicture } from '@/components/woods-picture';
import { corners } from '@/lib/draw-land.mjs';
import { STEP_KEYS, countStep } from '@/lib/step-counts.mjs';

export function QuickStart({
  onDone,
  coop,
  woodland = false,
}: {
  onDone: (coopId: string, planned: boolean) => void;
  // NL5: the co-op a member has joined; their land is added to it instead of a new co-op.
  coop?: { id: string; version: number; projects?: unknown };
  // QS7: whether the corridor tools are on, so woods can go under the corridor project
  woodland?: boolean;
}) {
  const [landName, setLandName] = useState('');
  // TP3: an outline kept on the try page is offered here. This screen is drawn in the browser
  // only, after the member's co-ops have loaded.
  const [kept] = useState(() =>
    typeof window === 'undefined' ? '' : keptOutline(window.sessionStorage),
  );
  const [outline, setOutline] = useState(kept);
  // QS7: the try page draws woods, so a kept sketch answers this already; it can be changed
  const [land, setLand] = useState<string>(kept ? 'woods' : '');
  const [confirmed, setConfirmed] = useState(false);
  const [outside, setOutside] = useState(false);
  // GS1: a landowner starting alone chooses; neither answer is picked for them
  const [share, setShare] = useState<'' | 'public' | 'private'>('');
  const [place, setPlace] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    countStep(STEP_KEYS.qsShown);
  }, []);

  const start = async () => {
    let geometry: unknown = null;
    try {
      geometry = JSON.parse(outline);
    } catch {
      geometry = null;
    }
    const plan = quickStart({
      landName,
      land,
      projects: coop?.projects,
      woodland,
      geometry,
      confirmed,
      outside,
      locale: navigator.language,
      joined: !!coop,
      share: !coop && share === 'public' ? { place } : null,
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
      { ...coop, projectId: plan.projectId },
    );
    setBusy(false);
    if (result.ok && result.id) {
      dropOutline(window.sessionStorage);
      countStep(STEP_KEYS.qsDone);
    }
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
      <fieldset className="quick-start-share" data-land-kind>
        <legend>{LAND_QUESTION}</legend>
        {LAND_KINDS.map((kind) => (
          <label className="quick-start-check" key={kind.id}>
            <input
              type="radio"
              name="land"
              value={kind.id}
              checked={land === kind.id}
              disabled={busy}
              onChange={() => setLand(kind.id)}
            />
            <span>{kind.label}</span>
          </label>
        ))}
      </fieldset>
      {kept && outline === kept && (
        <div className="notice" data-kept-outline>
          <p>
            <strong>Your sketch is here.</strong> This is the outline you drew.
            Show the map only if you want to change it.
          </p>
          <WoodsPicture ring={corners(outline).points} />
        </div>
      )}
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
      {!coop && (
        <fieldset className="quick-start-share" data-quick-share>
          <legend>{SHARE_QUESTION}</legend>
          <label className="quick-start-check">
            <input
              type="radio"
              name="share"
              value="public"
              checked={share === 'public'}
              disabled={busy}
              onChange={() => setShare('public')}
            />
            <span>{SHARE_PUBLIC}</span>
          </label>
          {share === 'public' && (
            <label className="quick-start-field">
              <span>{SHARE_PLACE}</span>
              <input
                name="place"
                value={place}
                maxLength={60}
                placeholder="Moretown, Vermont"
                list="quick-start-towns"
                disabled={busy}
                onChange={(event) => setPlace(event.target.value)}
              />
              <datalist id="quick-start-towns">{TOWNS.map((t) => <option key={t.label} value={t.label}>{t.label}</option>)}</datalist>
            </label>
          )}
          <label className="quick-start-check">
            <input
              type="radio"
              name="share"
              value="private"
              checked={share === 'private'}
              disabled={busy}
              onChange={() => setShare('private')}
            />
            <span>{SHARE_PRIVATE}</span>
          </label>
        </fieldset>
      )}
      <p className="small">
        {coop ? QUICK_JOINED : share === 'private' ? QUICK_DEFAULTS : ''}
      </p>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <Button
        type="button"
        className="h-11"
        disabled={busy || (!coop && !share)}
        onClick={start}
      >
        {busy ? 'Setting up…' : 'Show me plans for my land'}
      </Button>
    </section>
  );
}
