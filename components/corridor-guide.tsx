'use client';
// "Draw our corridor" in four plain steps, for a steward who has never used a mapping tool
// (lib/corridor-start.mjs, CG1 to CG9). The specialist map tools stay below, folded away.
import { lazy, Suspense, useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ControlLabel } from '@/components/ui/label';
import { coopLandMap } from '@/lib/coop-land-map.mjs';
import {
  STANDARD_WIDTH,
  START_LIMIT,
  corridorWords,
  firstCorridor,
  startNotes,
  woodsToJoin,
} from '@/lib/corridor-start.mjs';
import type { WoodlandLayers, WoodlandParams } from './woodland-map-editor';
const WoodlandMap = lazy(() =>
  import('./woodland-map').then((m) => ({ default: m.WoodlandMap })),
);

type Woods = { id: string; name: string; ring: number[][]; areaHa: number };
export type FirstDrawing = {
  ok: true;
  layers: WoodlandLayers;
  params: WoodlandParams;
  check: { status: string; reasons: string[] };
  facts: Record<string, number>;
};
type Picture = {
  width: number;
  height: number;
  network: string;
  pieces: { d: string; name: string; at: [number, number]; top: number; bottom: number }[];
  scaleBar: { px: number; words: string };
};

/** The drawing alone: the woods, the hearts and the corridor. No map provider is asked. */
function DrawnCorridor({
  woods,
  layers,
}: {
  woods: Woods[];
  layers: unknown;
}) {
  const picture = useMemo(
    () =>
      coopLandMap({
        projects: [{ id: 'drawing', kind: 'woodland' }],
        parcels: woods.map((w) => ({
          id: w.id,
          name: w.name,
          projectId: 'drawing',
          boundaries: [{ geometry: { type: 'Polygon', coordinates: [w.ring] } }],
        })),
        woodlandLayers: [
          { projectId: 'drawing', status: 'reviewed', layers },
        ],
      }) as Picture | null,
    [woods, layers],
  );
  if (!picture) return null;
  return (
    <figure className="corridor-guide-picture">
      <figcaption className="sr-only">
        The members’ woods and the corridor drawn through them, north at the top.
      </figcaption>
      <svg viewBox={`0 0 ${picture.width} ${picture.height}`} aria-hidden="true">
        {picture.pieces.map((piece, i) => (
          <path key={i} d={piece.d} className="coop-map-land is-record" />
        ))}
        <path d={picture.network} className="coop-map-band" />
        {picture.pieces.map((piece, i) => (
          // Names sit above and below in turn, clear of the corridor and of each other.
          <text
            key={i}
            x={piece.at[0]}
            y={i % 2 ? piece.bottom + 26 : piece.top - 10}
            textAnchor="middle"
          >
            {piece.name.length > 22 ? `${piece.name.slice(0, 21)}…` : piece.name}
          </text>
        ))}
        <text x="16" y="30">
          N ↑
        </text>
        <path
          className="coop-map-scale"
          d={`M16 ${picture.height - 16}v-6m0 6h${picture.scaleBar.px}m0 0v-6`}
        />
        <text x={22 + picture.scaleBar.px} y={picture.height - 14}>
          {picture.scaleBar.words}
        </text>
      </svg>
    </figure>
  );
}

/** What a reviewing steward is asked to approve, drawn over the woods they may see. */
export function SubmittedCorridor({
  state,
  projectId,
  layers,
}: {
  state: unknown;
  projectId: string;
  layers: unknown;
}) {
  const woods = useMemo(
    () => (woodsToJoin(state, projectId) as { woods: Woods[] }).woods,
    [state, projectId],
  );
  return woods.length ? <DrawnCorridor woods={woods} layers={layers} /> : null;
}

export function CorridorGuide({
  state,
  projectId,
  otherSteward,
  redraw,
  disabled,
  mutate,
  onOpenTab,
  onOpenInTools,
}: {
  state: unknown;
  projectId: string;
  /** Whether another steward can review what this one sends. */
  otherSteward: boolean;
  /** Whether a corridor drawn here is already reviewed. */
  redraw: boolean;
  disabled: boolean;
  mutate: (op: string, payload: Record<string, unknown>) => Promise<boolean>;
  onOpenTab?: (tab: string) => void;
  onOpenInTools: (made: FirstDrawing) => void;
}) {
  const id = useId();
  const { woods, undrawn, declined } = useMemo(
    () =>
      woodsToJoin(state, projectId) as {
        woods: Woods[];
        undrawn: number;
        declined: number;
      },
    [state, projectId],
  );
  const [left, setLeft] = useState<string[]>([]);
  const [temperate, setTemperate] = useState<boolean | null>(null);
  const [widthM, setWidthM] = useState('');
  const [source, setSource] = useState('');
  const [made, setMade] = useState<FirstDrawing | null>(null);
  const [crossed, setCrossed] = useState('');
  const [mapOn, setMapOn] = useState(false);
  const [note, setNote] = useState('');
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const picked = woods.filter((w) => !left.includes(w.id));
  // Any change to the answers takes the drawing away, so what is sent is what was shown.
  const change = (fn: () => void) => {
    fn();
    setMade(null);
    setCrossed('');
    setError('');
  };
  const attempt = async (fn: () => Promise<unknown>) => {
    setError('');
    setWorking(true);
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setWorking(false);
    }
  };
  const draw = () =>
    attempt(async () => {
      const core = await import('@viridis/dfm-core');
      const result = firstCorridor(
        state,
        projectId,
        picked.map((w) => w.id),
        { temperate: temperate ?? undefined, widthM, source },
        core,
      ) as FirstDrawing | { ok: false; problem: string };
      if (!result.ok) throw new Error(result.problem);
      setCrossed('');
      setMade(result);
    });
  const words = made
    ? (corridorWords(made) as {
        joined: boolean;
        lines: string[];
        reasons: string[];
      })
    : null;
  // On the steward's own screen each heart carries the name of its woods. What is sent does not (CG3).
  const onMap = useMemo(
    () => ({
      coreAreas: (made?.layers.coreAreas ?? []).map((f, i) => ({
        ...f,
        properties: { ...f.properties, name: picked[i]?.name ?? '' },
      })),
      retained: (made?.layers.retained ?? []).map((f) => ({
        ...f,
        properties: { ...f.properties, name: '' },
      })),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [made],
  );
  const off = disabled || working;

  if (woods.length < 2)
    return (
      <section className="crew-ask mb-4" data-corridor-guide="waiting">
        <h3 className="crew-question">Draw our corridor</h3>
        <p>
          A corridor joins woods to woods, so it needs two pieces.{' '}
          {woods.length === 1
            ? 'You have one so far.'
            : 'No woods with an outline have been added yet.'}
          {undrawn > 0 &&
            ` ${undrawn === 1 ? '1 more piece needs' : `${undrawn} more pieces need`} an outline first.`}
        </p>
        {onOpenTab && (
          <Button type="button" onClick={() => onOpenTab('members')}>
            Invite a neighbor with woods
          </Button>
        )}
      </section>
    );
  return (
    <section className="crew-ask mb-4" data-corridor-guide={made ? 'drawn' : 'ready'}>
      <h3 className="crew-question">
        {redraw ? 'Draw our corridor again' : 'Draw our corridor'}
      </h3>
      <p>
        {redraw
          ? 'Use this when more woods have been added. The corridor you have stays until another steward approves the new one.'
          : 'Answer two questions and see a first corridor through your members’ woods. Nothing is saved until you send it, and it commits nobody.'}
      </p>
      <fieldset disabled={off}>
        <legend>1. Which woods should it join?</legend>
        {woods.map((w) => (
          <label key={w.id} className="corridor-guide-choice">
            <input
              type="checkbox"
              checked={!left.includes(w.id)}
              onChange={(e) =>
                change(() =>
                  setLeft((ids) =>
                    e.target.checked
                      ? ids.filter((x) => x !== w.id)
                      : [...ids, w.id],
                  ),
                )
              }
            />
            <span>
              {w.name}{' '}
              <span className="small">
                about {Math.max(1, Math.round(w.areaHa * 2.471))} acres
              </span>
            </span>
          </label>
        ))}
        {(undrawn > 0 || declined > 0) && (
          <p className="small">
            Not listed:{' '}
            {[
              undrawn > 0 && `${undrawn} with no outline yet`,
              declined > 0 && `${declined} whose owner said no`,
            ]
              .filter(Boolean)
              .join(', ')}
            .
          </p>
        )}
      </fieldset>
      <fieldset disabled={off}>
        <legend>2. What kind of woods are these?</legend>
        <label className="corridor-guide-choice">
          <input
            type="radio"
            name={`${id}-kind`}
            checked={temperate === true}
            onChange={() => change(() => setTemperate(true))}
          />
          <span>
            Temperate forest{' '}
            <span className="small">
              Woods with a winter, such as most of the eastern United States.
              The corridor is drawn at the{' '}
              <a href={STANDARD_WIDTH.url} target="_blank" rel="noreferrer">
                published standard width
              </a>
              , {STANDARD_WIDTH.widthM} m or more.
            </span>
          </span>
        </label>
        <label className="corridor-guide-choice">
          <input
            type="radio"
            name={`${id}-kind`}
            checked={temperate === false}
            onChange={() => change(() => setTemperate(false))}
          />
          <span>
            Something else, or we have our own width{' '}
            <span className="small">
              Grassland, coast, desert or tropics, or a width from your forester.
            </span>
          </span>
        </label>
        {temperate === false && (
          <div className="corridor-guide-width">
            <ControlLabel htmlFor={`${id}-width`}>
              Narrowest width, in meters
            </ControlLabel>
            <Input
              id={`${id}-width`}
              type="number"
              min={10}
              value={widthM}
              onChange={(e) => change(() => setWidthM(e.target.value))}
            />
            <ControlLabel htmlFor={`${id}-source`}>Who set that width?</ControlLabel>
            <Input
              id={`${id}-source`}
              maxLength={300}
              placeholder="Such as your forester’s name, or a guide"
              value={source}
              onChange={(e) => change(() => setSource(e.target.value))}
            />
          </div>
        )}
      </fieldset>
      {!made && (
        <Button
          type="button"
          disabled={off || picked.length < 2 || temperate === null}
          onClick={() => void draw()}
        >
          {working ? 'Drawing…' : 'Show me the corridor'}
        </Button>
      )}
      {made && words && (
        <div aria-live="polite" data-corridor-drawn>
          <h4 className="font-semibold">3. Here is a first corridor</h4>
          <DrawnCorridor woods={picked} layers={made.layers} />
          <ul className="list-disc pl-5">
            {words.lines.map((line) => (
              <li key={line}>{line}</li>
            ))}
            {words.reasons.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="small">{START_LIMIT}</p>
          <p className="small">
            Once it is reviewed, every member sees the corridor on the co-op
            map: a circle inside each of these woods and the bands between them,
            with no names and no outlines.
          </p>
          <fieldset disabled={off}>
            <legend>
              4. Does a public road, a river or a lake cross the corridor between
              these woods?
            </legend>
            <p className="small">
              This drawing does not know about roads or water. Look on a map, or
              ask someone who walks there.
            </p>
            <Button
              type="button"
              variant="outline"
              onClick={() => setMapOn(!mapOn)}
            >
              {mapOn ? 'Put the map away' : 'Show it on a map'}
            </Button>
            {!mapOn && (
              <p className="small">
                The map comes from OpenFreeMap, which will see the area you look
                at.
              </p>
            )}
            {mapOn && (
              <Suspense fallback={<p>Loading the map…</p>}>
                <WoodlandMap
                  layers={onMap}
                  namesOnly
                  treatments={[]}
                  parcels={[]}
                  loss={[]}
                  points={[]}
                  drawing={false}
                  disabled
                  onAdd={() => undefined}
                  onMove={() => undefined}
                  onSelect={() => undefined}
                />
              </Suspense>
            )}
            {(
              [
                ['no', 'No, nothing crosses it'],
                ['yes', 'Yes, or I am not sure'],
              ] as const
            ).map(([value, text]) => (
              <label key={value} className="corridor-guide-choice">
                <input
                  type="radio"
                  name={`${id}-crossed`}
                  checked={crossed === value}
                  onChange={() => setCrossed(value)}
                />
                <span>{text}</span>
              </label>
            ))}
          </fieldset>
          {crossed === 'yes' && (
            <div className="notice" data-corridor-crossed>
              <p>
                A road or water can cut a corridor in two, so it has to be on
                the drawing before anyone reviews it. Open this drawing in the
                map tools and add it there, or ask your forester or conservation
                partner to. If you are not sure, find out first and come back.
              </p>
              <Button
                type="button"
                variant="outline"
                disabled={off}
                onClick={() => onOpenInTools(made)}
              >
                Open this drawing in the map tools
              </Button>
            </div>
          )}
          {crossed === 'no' && (
            <>
              <ControlLabel htmlFor={`${id}-note`}>
                Anything the other steward should know? (optional)
              </ControlLabel>
              <Textarea
                id={`${id}-note`}
                maxLength={600}
                value={note}
                placeholder="Such as who you asked, or what you walked"
                disabled={off}
                onChange={(e) => setNote(e.target.value)}
              />
              {!otherSteward && (
                <p className="notice">
                  Another steward has to approve it, and this co-op has only
                  you. You can send it now; then make a member a steward under
                  Members.
                </p>
              )}
            </>
          )}
          <div className="button-row">
            <Button
              type="button"
              disabled={off || crossed !== 'no' || !words.joined}
              onClick={() =>
                void attempt(() =>
                  mutate('save_woodland_layers', {
                    projectId,
                    layers: made.layers,
                    params: made.params,
                    notes: startNotes(made, note),
                  }),
                )
              }
            >
              Send it to another steward
            </Button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </section>
  );
}
