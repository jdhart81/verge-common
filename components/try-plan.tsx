'use client';

// Try it without an account (lib/try-plan.mjs, TP1 to TP5), and the neighbor-to-neighbor loop
// around it (lib/viral-loop.mjs, VG1 to VG3). Each step reached is counted once by name only
// (lib/step-counts.mjs, SC1 to SC3).
import { useEffect, useMemo, useState } from 'react';
import { CountDrawSteps, DrawLand, VisitorDrawing } from '@/components/draw-land';
import { WoodsPlan } from '@/components/field-design-panel';
import { TryExample, TryExampleNote } from '@/components/try-example';
import { Button } from '@/components/ui/button';
import { STEP_KEYS, countStep } from '@/lib/step-counts.mjs';
import {
  TRY_EDITOR_WORDS,
  TRY_KEEP_NOTE,
  TRY_SCOPE,
  TRY_SIGNUP,
  stashOutline,
  tryRing,
} from '@/lib/try-plan.mjs';
import {
  joinWithLandLabel,
  joinWithLandPath,
  neighborWords,
} from '@/lib/viral-loop.mjs';

type Coop = { id: string; name: string };

// VG1: `coop` is the public co-op this try started from, read by the page on the server.
export function TryPlan({
  signedIn = false,
  coop = null,
}: {
  signedIn?: boolean;
  coop?: Coop | null;
}) {
  const [outline, setOutline] = useState('');
  const [said, setSaid] = useState('');
  // the corridor being shown is drawn on the map above as well
  const [corridor, setCorridor] = useState<unknown>(null);
  const ring = tryRing(outline);
  // EX4: gone once the map opens, so it never moves the map under a finger, and never beside a usable outline
  const [mapOpen, setMapOpen] = useState(false);
  const example = !mapOpen && !ring;
  const visitor = useMemo(
    () => ({ words: TRY_EDITOR_WORDS, onMap: () => setMapOpen(true) }),
    [],
  );
  // SC1: the page ran in a real browser (link previews and crawlers run no script)
  useEffect(() => {
    countStep(STEP_KEYS.seen);
  }, []);


  // VG3: the visitor shares the try themselves; nothing is sent by this page.
  async function showNeighbor() {
    setSaid('');
    const words = neighborWords({
      origin: window.location.origin,
      coopId: coop?.id ?? '',
      coopName: coop?.name ?? '',
    }) as { title: string; text: string; url: string };
    try {
      if (navigator.share) {
        await navigator.share({ title: words.title, text: words.text });
        return;
      }
      await navigator.clipboard.writeText(words.text);
      setSaid('Copied. Paste it in a text or email to a neighbor.');
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return;
      setSaid(words.text);
    }
  }

  return (
    <section className="panel quick-start" data-try-plan>
      <p className="eyebrow">Or sketch one piece of woods by itself</p>
      <h2>Try it on your woods</h2>
      <p>
        {coop
          ? `Draw the edges of your woods and see where a corridor that grows old could run, together with ${coop.name}.`
          : 'Draw the edges of your woods and see where a corridor that grows old could run.'}
      </p>
      {example && <TryExample />}
      <VisitorDrawing.Provider value={visitor}>
      <CountDrawSteps.Provider value>
        <DrawLand value={outline} onChange={setOutline} disabled={false} corridor={ring ? corridor : null} />
      </CountDrawSteps.Provider>
      </VisitorDrawing.Provider>
      {ring && (
        <WoodsPlan
          ring={ring}
          state={null}
          busy={false}
          solo
          onSketch={setCorridor}
          keepLabel={
            coop
              ? (joinWithLandLabel(coop.name) as string)
              : 'Keep this sketch: make a free account'
          }
          onKeep={() => {
            stashOutline(outline, window.sessionStorage);
            countStep(STEP_KEYS.keep);
            // VG2: back to the co-op's page to join; the outline waits in this tab only
            window.location.assign(
              coop
                ? signedIn
                  ? `/network/?coop=${coop.id}`
                  : (joinWithLandPath(coop.id) as string)
                : TRY_SIGNUP,
            );
          }}
        />
      )}
      {ring && <p className="small">{TRY_KEEP_NOTE}</p>}
      {ring && (
        <section className="crew-ask mt-5" data-show-neighbor>
          <h2>Show a neighbor</h2>
          <p className="small">
            Woods grow old together. Send the people next to you the same
            two-minute try. You send it yourself; it holds a link and nothing
            about your land.
          </p>
          <div>
            <Button type="button" onClick={() => void showNeighbor()}>
              Show a neighbor
            </Button>
          </div>
          {said && <output className="small block">{said}</output>}
        </section>
      )}
      {example && <TryExampleNote />}
      <p className="small">{TRY_SCOPE}</p>
    </section>
  );
}
