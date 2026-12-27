'use client';
// Woodland (DFM) panel: corridor layers and treatment plans. Crown trees are never cut
// (lib/woodland-no-cut.mjs); override votes from before that rule are shown as history.
// The server checks every submitted plan; local previews are advisory.
import {
  WoodlandPlanLines,
  type PlanRecord,
} from '@/components/woodland-plan-lines';
import {
  WoodlandForestLayers,
  type ForestRecord,
} from '@/components/woodland-forest-layers';
import {
  WoodlandContextParcels,
  type ContextRecord,
} from '@/components/woodland-context-parcels';
import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from 'react';
import { offeredLinks } from '@/lib/offered-links.mjs';
import { BACKUP_LIMITS } from '@/lib/loop-links.mjs';
import {
  WoodlandKeptGround,
  type KeptRecord,
} from '@/components/woodland-kept-ground';
import {
  type ReserveReading,
  WoodlandReserveRecord,
} from '@/components/woodland-reserve-record';
import { useWaitingFile } from '@/hooks/use-waiting-file';
import { Button } from '@/components/ui/button';
import {
  WoodlandProgress,
  type CorridorProgress,
} from '@/components/woodland-progress';
import {
  WoodlandMapEditor,
  type WoodlandLayers,
  type WoodlandFeature,
  type WoodlandParams,
} from './woodland-map-editor';
import { consentParcels, planCheckInput } from '@/lib/woodland-input.mjs';
import {
  CORRIDOR_PROJECT,
  landOutsideCorridor,
  sharedRegion,
} from '@/lib/shared-land.mjs';
import {
  CorridorGuide,
  SubmittedCorridor,
  type FirstDrawing,
} from './corridor-guide';
import { mayStart } from '@/lib/corridor-start.mjs';
import { declinedLand } from '@/lib/corridor-reroute.mjs';
import { emptyLayers } from '@/lib/woodland-editor.mjs';
import { DFM_SITE_URL } from '@/lib/dfm-site.mjs';
import { WoodlandCarePanel, type CareParcel } from './woodland-care-panel';
import { NO_CUT_BASIS, NO_CUT_RULE } from '@/lib/woodland-no-cut.mjs';
import { Textarea } from '@/components/ui/textarea';
import { ControlLabel } from '@/components/ui/label';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import {
  WoodlandRecreationPanel,
  type CorridorUse,
} from './woodland-recreation-panel';
import { featureNames, withNames } from '@/lib/feature-names.mjs';
// Loaded only when a woodland project has reviewed layers.
const WoodlandSpinePanel = lazy(() =>
  import('./woodland-spine-panel').then((m) => ({
    default: m.WoodlandSpinePanel,
  })),
);

type Save = (op: string, payload: Record<string, unknown>) => Promise<boolean>;
type Feature = {
  type: 'Feature';
  geometry: unknown;
  properties?: Record<string, unknown>;
};
type Pair = { a: string; b: string };
type Check = {
  status: 'pass' | 'fail' | 'incomplete';
  engine: string;
  inputChecksum: string;
  reasons: string[];
  warnings: string[];
  linkedAfter?: Pair[];
  lostLinks?: (Pair & { causes: string[] })[];
  pinchedLinks?: Pair[];
  consent?: { committedM2: number; proposedM2: number };
  /** Set on checks made with the Landscape Package's canonical input (v0.10.0 on). */
  inputForm?: string;
};
type LayersVersion = {
  id: string;
  projectId: string;
  status: string;
  createdAt: number;
  notes: string;
  params: WoodlandParams;
  layers: Record<string, Feature[]> | null;
  canReview?: boolean;
};
type Override = {
  status: string;
  reason: string;
  electorate: string[];
  quorum: number;
  closesAt: number;
  votes: { memberId: string; choice: string }[];
};
type Plan = {
  id: string;
  projectId: string;
  name: string;
  period: string;
  status: string;
  layersVersionId: string;
  check: Check;
  treatments?: Feature[];
  erasureRedacted?: boolean;
  createdAt: number;
  canReview?: boolean;
  override?: Override;
  reviewNote?: string;
};
export type WoodlandState = {
  region?: string;
  parcels?: {
    id: string;
    projectId: string;
    name?: string;
    plannedJoinYear?: number;
    status: string;
    boundaries?: { status: string; geometry: unknown }[];
    consents?: { status: string; landSnapshot: unknown }[];
    landReference?: string;
    areaSquareMetres?: number;
    /** Whether this viewer recorded the woodlot. */
    mine?: boolean;
  }[];
  /** Ground members marked as kept, as this viewer may see it (KG5, lib/kept-ground.mjs). */
  keptGround?: KeptRecord[];
  /** The co-op's name. */
  name?: string;
  projects: { id: string; name: string; kind: string }[];
  members?: { role?: string; status?: string; isYou?: boolean }[];
  woodlandLayers?: LayersVersion[];
  treatmentPlans?: Plan[];
  /** Recreation uses along the corridor, as this viewer may see them (RC8). */
  corridorUses?: CorridorUse[];
  /** Public parcel outlines kept with a landscape (CX2, lib/context-parcels.mjs). */
  contextParcels?: ContextRecord[];
  /** Stream lines of every order kept for the landscape plan alone (PL2, lib/plan-lines.mjs). */
  planLines?: PlanRecord[];
  /** Public forest blocks and roads kept for the joins analysis alone (FL2, lib/forest-layers.mjs). */
  forestLayers?: ForestRecord[];
  reserveReadings?: ReserveReading[];
  /** Corridor progress by woodland project, as this viewer may see it (CP2). */
  corridorProgress?: Record<string, CorridorProgress>;
};

const ha = (m2?: number) => `${((m2 ?? 0) / 10000).toFixed(2)} ha`;
function downloadJson(value: unknown, filename: string) {
  downloadText(JSON.stringify(value, null, 2) + '\n', filename);
}
function downloadText(text: string, filename: string) {
  const url = URL.createObjectURL(
    new Blob([text], {
      type: 'application/json',
    }),
  );
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const pairs = (list?: Pair[]) =>
  list?.length ? list.map((p) => `${p.a}–${p.b}`).join(', ') : 'none';
const LAYER_KEYS = [
  'coreAreas',
  'retained',
  'roads',
  'water',
  'crossings',
  'streams',
  'connectors',
];
const LAYER_NAMES: Record<string, string> = {
  coreAreas: 'core areas',
  retained: 'retained corridors',
  roads: 'roads',
  water: 'open water',
  crossings: 'crossings',
  streams: 'streams',
  connectors: 'ridge, valley and saddle links',
};

// SL1, SL3 (lib/shared-land.mjs): one press puts a member's own woods into the co-op's shared
// corridor project, or starts that project when there is none.
function CorridorStart({
  state,
  disabled,
  mutate,
}: {
  state: WoodlandState;
  disabled: boolean;
  mutate: (op: string, payload: never) => Promise<boolean>;
}) {
  const [error, setError] = useState('');
  const started = (state.projects ?? []).some((p) => p.kind === 'woodland');
  const lands = landOutsideCorridor(state) as { id: string; name: string }[];
  if (started && !lands.length) return null;
  const go = async (op: string, payload: Record<string, unknown>) => {
    setError('');
    try {
      await mutate(op, payload as never);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <section className="crew-ask mb-4" data-corridor-start>
      <h3 className="crew-question">
        {started ? 'Add your woods to the corridor' : 'Start our corridor'}
      </h3>
      <p>
        {lands.length
          ? 'Pick the land that is mostly woods. It becomes part of the co-op’s corridor project. This commits you to nothing: agreeing to leave trees standing is a separate step, and only you can take it.'
          : 'This makes the co-op’s shared corridor project. Members then add their own woods to it.'}
      </p>
      <div className="button-row">
        {lands.map((land) => (
          <Button
            key={land.id}
            type="button"
            disabled={disabled}
            onClick={() =>
              void go('add_woods_to_corridor', { parcelId: land.id })
            }
          >
            Add {land.name}
          </Button>
        ))}
        {!started && !lands.length && (
          <Button
            type="button"
            disabled={disabled}
            onClick={() =>
              void go('create_project', {
                ...CORRIDOR_PROJECT,
                region: sharedRegion(state.region),
                kind: 'woodland',
              })
            }
          >
            Start our corridor
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </section>
  );
}

function CheckSummary({
  check,
  names,
}: {
  check: Check;
  names: Map<string, string>;
}) {
  return (
    <div className="small">
      <p>
        <strong>Corridor check: {check.status}</strong> · links held:{' '}
        {pairs(check.linkedAfter)}
        {check.pinchedLinks?.length
          ? ` · pinch points: ${pairs(check.pinchedLinks)}`
          : ''}
        {check.consent
          ? ` · committed ${ha(check.consent.committedM2)}, proposed ${ha(check.consent.proposedM2)}`
          : ''}
      </p>
      {check.reasons.length > 0 && (
        <ul>
          {check.reasons.map((r) => (
            <li key={r}>{withNames(r, names)}</li>
          ))}
        </ul>
      )}
      {check.warnings.length > 0 && (
        <details>
          <summary>{check.warnings.length} warning(s)</summary>
          <ul>
            {check.warnings.map((w) => (
              <li key={w}>{withNames(w, names)}</li>
            ))}
          </ul>
        </details>
      )}
      <p className="muted">
        {check.engine} · Stored plan checksum:{' '}
        <span
          className="break-all"
          data-stored-plan-checksum={check.inputChecksum}
        >
          {check.inputChecksum}
        </span>
      </p>
    </div>
  );
}

export function WoodlandPanel({
  state,
  steward,
  busy,
  memberId,
  growthPaused = false,
  mutate,
  requestEnvelope,
  onOpenTab,
}: {
  state: WoodlandState;
  steward: boolean;
  busy: boolean;
  memberId: string;
  growthPaused?: boolean;
  mutate: Save;
  requestEnvelope: { id: string; version: number };
  onOpenTab?: (tab: string) => void;
}) {
  const ids = { project: useId() };
  const woodland = state.projects.filter((p) => p.kind === 'woodland');
  const [projectId, setProjectId] = useState(woodland[0]?.id ?? '');
  const [error, setError] = useState('');
  const [notes, setNotes] = useState('');
  // CG8: a first drawing handed to the map tools, and whether those tools are open
  const [handed, setHanded] = useState<{
    projectId: string;
    made: FirstDrawing;
    n: number;
  } | null>(null);
  const tools = useRef<HTMLDetailsElement>(null);
  // A map that arrived from another tool is used in the map tools, so they open for it.
  const waiting = useWaitingFile();
  useEffect(() => {
    if (waiting && tools.current) tools.current.open = true;
  }, [waiting, projectId]);
  // JN2: the joins last read in this project, drawn on its maps
  const [joinsShown, setJoinsShown] = useState<{
    projectId: string;
    joins: { at: number[]; gapM: number; roads: number; ends?: number[][] }[];
    places: { at: number[]; kind?: string }[];
  } | null>(null);
  // TI5: the tie-in links last read in this project, drawn on its maps
  const [tiesShown, setTiesShown] = useState<{
    projectId: string;
    ties: { line: number[][]; second?: boolean; label?: string }[];
  } | null>(null);
  // LL3: the second ways round the network last read in this project
  const [backupsShown, setBackupsShown] = useState<{
    projectId: string;
    links: { line: number[][]; second?: boolean; label?: string }[];
  } | null>(null);
  const linesShown = useMemo(
    () => [
      ...(tiesShown?.projectId === projectId ? tiesShown.ties : []),
      ...(backupsShown?.projectId === projectId ? backupsShown.links : []),
    ],
    [tiesShown, backupsShown, projectId],
  );
  // FL6, JN2: the stored public layers, and the joins once they have been read, for the maps
  const forestRecord =
    (state.forestLayers ?? []).find((r) => r.projectId === projectId) ?? null;
  const forestOnMap = useMemo(
    () =>
      forestRecord || linesShown.length
        ? {
            blocks: forestRecord?.blocks ?? [],
            roads: forestRecord?.roads ?? [],
            ...(forestRecord && joinsShown?.projectId === projectId
              ? { joins: joinsShown.joins, places: joinsShown.places }
              : {}),
            ...(linesShown.length ? { ties: linesShown } : {}),
          }
        : null,
    [forestRecord, joinsShown, linesShown, projectId],
  );
  // OF1: what the readings run in this visit offer a steward for the layers draft
  const offered = useMemo(
    () =>
      offeredLinks({
        joins: joinsShown?.projectId === projectId ? joinsShown.joins : [],
        // the ties, then the first few second ways round (BACKUP_LIMITS.offered)
        ties: [
          ...(tiesShown?.projectId === projectId ? tiesShown.ties : []),
          ...(backupsShown?.projectId === projectId
            ? backupsShown.links.slice(0, BACKUP_LIMITS.offered)
            : []),
        ],
      }) as { id: string; label: string; line: number[][] }[],
    [joinsShown, tiesShown, backupsShown, projectId],
  );
  // Per-record text, so typing in one card never fills another.
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const reviewNote = (id: string, fallback: string) =>
    reviewNotes[id]?.trim() || fallback;
  const disabled = busy || growthPaused;
  const reference = consentParcels(state, projectId);
  if (!woodland.length)
    return (
      <section>
        <p>
          A corridor is a band of woods left to grow old that runs from one
          member’s land to the next. On the Dendritic Forest Management site
          the whole network of corridors is called the spine.
        </p>
        <CorridorStart
          state={state}
          disabled={disabled}
          mutate={mutate}
        />
        <p className="woodland-credit">
          Corridor check by{' '}
          <a href={DFM_SITE_URL}>Dendritic Forest Management</a>, open source.
        </p>
      </section>
    );
  const contextRecord =
    (state.contextParcels ?? []).find((r) => r.projectId === projectId) ?? null;
  const versions = (state.woodlandLayers ?? []).filter(
    (v) => v.projectId === projectId,
  );
  const current = [...versions].reverse().find((v) => v.status === 'reviewed');
  // CG7: the guided drawing, for a steward, while no map made another way is there
  const guided = steward && mayStart(versions);
  const given = handed?.projectId === projectId ? handed : null;
  const plans = (state.treatmentPlans ?? [])
    .filter((p) => p.projectId === projectId)
    .slice()
    .reverse();
  const run = async (fn: () => Promise<unknown>) => {
    setError('');
    try {
      await fn();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <section className="woodland-panel">
      <CorridorStart state={state} disabled={disabled} mutate={mutate} />
      <p>
        {NO_CUT_RULE} A plan that takes crown trees in the corridor or
        breaks a link between core areas is blocked, with no override. The check is structural: it does not establish species
        movement, genetics or old-growth condition.
      </p>
      <p className="small">
        {NO_CUT_BASIS}
      </p>
      <p className="woodland-credit">
        Corridor check by <a href={DFM_SITE_URL}>Dendritic Forest Management</a>
        , open source.
      </p>
      <ControlLabel htmlFor={ids.project}>Woodland project</ControlLabel>
      <NativeSelect
        className="w-full max-w-md"
        id={ids.project}
        value={projectId}
        onChange={(e) => setProjectId(e.target.value)}
      >
        {woodland.map((p) => (
          <NativeSelectOption key={p.id} value={p.id}>
            {p.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {state.corridorProgress?.[projectId] && (
        <WoodlandProgress
          progress={state.corridorProgress[projectId]}
          steward={steward}
          onOpenTab={onOpenTab}
        />
      )}
      {guided && (
        <CorridorGuide
          key={`${projectId}-${versions.length}`}
          state={state}
          projectId={projectId}
          otherSteward={(state.members ?? []).some(
            (m) => m.role === 'steward' && m.status === 'active' && !m.isYou,
          )}
          redraw={!!current}
          disabled={disabled}
          mutate={mutate}
          onOpenTab={onOpenTab}
          onOpenInTools={(made) => {
            setHanded((was) => ({ projectId, made, n: (was?.n ?? 0) + 1 }));
            if (tools.current) {
              tools.current.open = true;
              tools.current.scrollIntoView({ block: 'start' });
            }
          }}
        />
      )}
      <WoodlandCarePanel
        parcels={
          (state.parcels ?? []).filter(
            (p) => p.projectId === projectId && p.status !== 'withdrawn',
          ) as CareParcel[]
        }
        joinedIds={
          new Set(
            (state.corridorProgress?.[projectId]?.rows ?? [])
              .filter((row) => row.joined)
              .map((row) => row.parcelId),
          )
        }
        steward={steward}
        disabled={disabled}
        run={run}
        mutate={mutate}
      />

      <h3 className="mt-6">{current ? 'Corridor layers' : 'The co-op’s corridor map'}</h3>
      {current ? (
        <p className="small">
          Current reviewed layers: minimum width {current.params.minWidthM} m (
          {current.params.minWidthSource}).{' '}
          {current.layers
            ? LAYER_KEYS.filter(
                (k) => k in (current.layers ?? {}) || !k.match(/^(streams|connectors)$/),
              )
                .map(
                  (k) =>
                    `${current.layers?.[k]?.length ?? 0} ${LAYER_NAMES[k]}`,
                )
                .join(' · ')
            : ''}
        </p>
      ) : (
        <div className="notice" data-woodland-first-steps>
          <p>
            <strong>No reviewed corridor yet.</strong>{' '}
            {versions.some((v) => v.status === 'submitted')
              ? 'A drawing is waiting for another steward to approve it.'
              : steward
                ? 'Draw a first one above. If a forester or conservation partner has made a map, or you want to draw each part yourself, use the map tools below.'
                : 'A steward draws it and another steward approves it. You will see it on the co-op map.'}
          </p>
        </div>
      )}
      {versions
        .filter((v) => v.status === 'submitted')
        .map((v) => (
          <article key={v.id} className="network-card">
            <p>
              Layers submitted {new Date(v.createdAt).toLocaleDateString()} ·
              minimum width {v.params.minWidthM} m · {v.notes}
            </p>
            {steward && v.layers && (
              <SubmittedCorridor
                state={state}
                projectId={projectId}
                layers={v.layers}
              />
            )}
            {v.canReview && (
              <>
                <Textarea
                  aria-label="Layer review note"
                  placeholder="Review note: what you checked, or what needs correcting"
                  value={reviewNotes[v.id] ?? ''}
                  maxLength={1500}
                  disabled={disabled}
                  onChange={(e) =>
                    setReviewNotes((n) => ({ ...n, [v.id]: e.target.value }))
                  }
                />
                <div className="actions">
                  <Button
                    disabled={disabled}
                    onClick={() =>
                      run(() =>
                        mutate('review_woodland_layers', {
                          id: v.id,
                          decision: 'approve',
                          note: reviewNote(
                            v.id,
                            'Reviewed against the field map.',
                          ),
                        }),
                      )
                    }
                  >
                    Approve layers
                  </Button>
                  <Button
                    variant="outline"
                    disabled={disabled}
                    onClick={() =>
                      run(() =>
                        mutate('review_woodland_layers', {
                          id: v.id,
                          decision: 'reject',
                          note: reviewNote(v.id, 'Needs correction.'),
                        }),
                      )
                    }
                  >
                    Reject
                  </Button>
                </div>
              </>
            )}
          </article>
        ))}
      {steward && (
        <details
          ref={tools}
          className="mt-4"
          data-map-tools
          open={!guided || undefined}
        >
          <summary>
            Map tools: draw each part, or upload a map from a forester or the
            DFM workspace
          </summary>
          <p className="small">
            A corridor map needs at least two core areas, the retained
            corridors that link them, and the roads and open water that cross
            them. Another steward reviews it.
          </p>
          <Textarea
            aria-label="Layer notes"
            placeholder="Notes: data sources, field checks"
            value={notes}
            maxLength={1500}
            disabled={disabled}
            onChange={(e) => setNotes(e.target.value)}
          />
          <WoodlandMapEditor
            key={`${projectId}layers${given?.n ?? ''}`}
            mode="layers"
            projectId={projectId}
            initialLayers={
              (given?.made.layers ??
                current?.layers ??
                versions.at(-1)?.layers ??
                emptyLayers()) as WoodlandLayers
            }
            initialParams={
              (given?.made.params ??
                current?.params ??
                versions.at(-1)?.params ?? {
                  minWidthM: 100,
                  minWidthSource: '',
                  roadWidthM: 6,
                }) as WoodlandParams
            }
            parcels={reference}
            context={contextRecord?.outlines}
            forest={forestOnMap}
            offered={steward ? offered : []}
            declined={
              (steward
                ? declinedLand(state, projectId)
                : []) as unknown as WoodlandFeature[]
            }
            disabled={disabled}
            mutate={mutate}
            notes={notes}
            envelope={{ ...requestEnvelope, op: 'save_woodland_layers' }}
          />
        </details>
      )}
      <WoodlandPlanLines
        key={projectId + 'plan'}
        projectId={projectId}
        layers={current?.layers ?? null}
        reviewedWidths={
          (current?.params as { spineWidthByOrderM?: Record<string, number> })
            ?.spineWidthByOrderM
        }
        record={
          (state.planLines ?? []).find((r) => r.projectId === projectId) ?? null
        }
        steward={steward}
        disabled={disabled}
        mutate={mutate}
      />
      <WoodlandForestLayers
        key={projectId + 'forest'}
        projectId={projectId}
        layers={current?.layers ?? null}
        record={forestRecord}
        steward={steward}
        disabled={disabled}
        mutate={mutate}
      />
      <WoodlandKeptGround
        key={projectId + 'kept'}
        woodlots={(state.parcels ?? [])
          .filter(
            (p) =>
              p.projectId === projectId &&
              p.mine &&
              p.status !== 'withdrawn' &&
              p.boundaries?.at(-1)?.status === 'reviewed',
          )
          .map((p) => ({
            id: p.id,
            name: p.name,
            boundary:
              (
                p.boundaries?.at(-1)?.geometry as {
                  coordinates?: number[][][];
                }
              )?.coordinates?.[0]?.slice(0, -1) ?? null,
          }))}
        kept={state.keptGround ?? []}
        disabled={disabled}
        mutate={mutate}
      />
      <WoodlandReserveRecord
        key={projectId + 'reserve'}
        projectId={projectId}
        coopName={state.name ?? ''}
        projectName={
          state.projects.find((p) => p.id === projectId)?.name ?? ''
        }
        readings={(state.reserveReadings ?? []).filter(
          (r) => r.projectId === projectId,
        )}
        steward={steward}
        reviewed={!!current}
        disabled={disabled}
        mutate={mutate}
      />
      <WoodlandContextParcels
        key={projectId + 'context'}
        projectId={projectId}
        layers={current?.layers ?? null}
        record={contextRecord}
        steward={steward}
        disabled={disabled}
        mutate={mutate}
      />
      {current?.layers && (
        <Suspense fallback={<p className="small">Loading spine tools…</p>}>
          <WoodlandSpinePanel
            key={projectId + current.id}
            coopId={requestEnvelope.id}
            projectId={projectId}
            current={current}
            state={state}
            steward={steward}
            disabled={disabled}
            mutate={mutate}
            onJoins={(shown) => setJoinsShown({ projectId, ...shown })}
            onTies={(ties) => setTiesShown({ projectId, ties })}
            onBackups={(links) => setBackupsShown({ projectId, links })}
          />
        </Suspense>
      )}
      <WoodlandRecreationPanel
        projectId={projectId}
        uses={state.corridorUses ?? []}
        parcelNames={Object.fromEntries(
          (state.parcels ?? []).map((p) => [p.id, p.name || 'Woodlot']),
        )}
        layersReviewed={!!current?.layers}
        layers={(current?.layers ?? undefined) as WoodlandLayers | undefined}
        ownParcels={reference as unknown as WoodlandFeature[]}
        steward={steward}
        memberId={memberId}
        disabled={disabled}
        mutate={mutate}
      />
      <h3 className="mt-6">Treatment plans</h3>
      {current?.layers && (
        <WoodlandMapEditor
          key={projectId + current.id + 'plan'}
          mode="plan"
          context={contextRecord?.outlines}
          forest={forestOnMap}
          projectId={projectId}
          initialLayers={current.layers as WoodlandLayers}
          initialParams={current.params}
          parcels={reference}
          disabled={disabled}
          mutate={mutate}
          envelope={{ ...requestEnvelope, op: 'submit_treatment_plan' }}
        />
      )}
      {plans.map((p) => {
        const o = p.override;
        return (
          <article key={p.id} className="network-card mt-4">
            <h4>
              {p.name}
              {p.period ? ` · ${p.period}` : ''} ·{' '}
              <span className={`status status-${p.status}`}>{p.status}</span>
            </h4>
            {p.erasureRedacted && (
              <p className="small" data-plan-redacted>
                Removed when its author deleted their account. Only the record
                of the co-op’s decision remains; it can no longer be reviewed or
                voted on.
              </p>
            )}
            {!p.erasureRedacted &&
              p.layersVersionId !== current?.id &&
              p.status === 'submitted' && (
                <p className="small">
                  Layers changed since this check. Submit the plan again
                  before review.
                </p>
              )}
            <CheckSummary
              check={p.check}
              names={featureNames(
                versions.find((v) => v.id === p.layersVersionId)?.layers,
                p.treatments,
              )}
            />
            {steward &&
              planCheckInput(state.woodlandLayers ?? [], p, reference) && (
                <div className="actions">
                  <Button
                    variant="outline"
                    onClick={() =>
                      run(async () => {
                        const { toLandscapePackage } =
                          await import('@viridis/dfm-core');
                        downloadJson(
                          toLandscapePackage(
                            planCheckInput(
                              state.woodlandLayers ?? [],
                              p,
                              reference,
                            ),
                            { name: p.name, generator: 'VergeCommon' },
                          ),
                          `woodland-plan-${p.id.slice(0, 8)}.json`,
                        );
                      })
                    }
                  >
                    Download check inputs
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      run(async () => {
                        const { toLandscapePackage } =
                          await import('@viridis/dfm-core');
                        const { dumps, fromDfm } =
                          await import('@/lib/land-package.mjs');
                        const landPackage = await fromDfm(
                          toLandscapePackage(
                            planCheckInput(
                              state.woodlandLayers ?? [],
                              p,
                              reference,
                            ),
                            { name: p.name, generator: 'VergeCommon' },
                          ),
                        );
                        downloadText(
                          dumps(landPackage),
                          `woodland-plan-${p.id.slice(0, 8)}.land-package.json`,
                        );
                      })
                    }
                  >
                    Download as Land Package
                  </Button>
                  <span className="small">
                    A Landscape Package that reproduces this result and its
                    checksum with the open-source engine, while the co-op’s
                    woodlot consents are unchanged. The Land Package holds
                    the same content in the open format other Viridis tools
                    read. It is marked as personal data because it contains
                    woodlot boundaries; keep it within your co-op.
                  </span>
                </div>
              )}
            {p.canReview && !p.erasureRedacted && (
              <>
                <Textarea
                  aria-label="Plan review note"
                  placeholder="Review note: what you checked, or what needs to change"
                  value={reviewNotes[p.id] ?? ''}
                  maxLength={1500}
                  disabled={disabled}
                  onChange={(e) =>
                    setReviewNotes((n) => ({ ...n, [p.id]: e.target.value }))
                  }
                />
                <div className="actions">
                  <Button
                    disabled={disabled}
                    onClick={() =>
                      run(() =>
                        mutate('review_treatment_plan', {
                          id: p.id,
                          decision: 'approve',
                          note: reviewNote(p.id, 'Corridor check reviewed.'),
                        }),
                      )
                    }
                  >
                    Approve plan
                  </Button>
                  <Button
                    variant="outline"
                    disabled={disabled}
                    onClick={() =>
                      run(() =>
                        mutate('review_treatment_plan', {
                          id: p.id,
                          decision: 'reject',
                          note: reviewNote(p.id, 'Plan needs changes.'),
                        }),
                      )
                    }
                  >
                    Reject
                  </Button>
                </div>
              </>
            )}
            {o && (
              <p className="small">
                Override vote {o.status}: {o.reason} · {o.votes.length}/
                {o.electorate.length} voted, quorum {o.quorum}
                {o.status === 'open'
                  ? ` · closes ${new Date(o.closesAt).toLocaleDateString()}`
                  : ''}
              </p>
            )}
            {o?.status === 'open' && !p.erasureRedacted && (
              <div className="actions">
                <p className="small">
                  Override votes have ended: crown trees in the corridor are
                  never cut. The plan stays blocked.
                </p>
                {steward && (
                  <Button
                    variant="outline"
                    disabled={disabled}
                    onClick={() =>
                      run(() => mutate('close_plan_override', { id: p.id }))
                    }
                  >
                    Close vote
                  </Button>
                )}
              </div>
            )}
            {!p.erasureRedacted && p.status === 'blocked' && (
              <p className="small">
                {p.check.status === 'fail'
                  ? 'Crown trees in the corridor are never cut. Redraw the units outside the corridor, or record light work beneath the canopy as a permitted light thinning, and submit the plan again.'
                  : 'The check could not finish. Fix the inputs and submit the plan again.'}
              </p>
            )}
          </article>
        );
      })}
    </section>
  );
}
