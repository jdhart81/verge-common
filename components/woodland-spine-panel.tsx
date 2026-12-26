'use client';
// Old-growth spine analyses for a woodland project (dfm-core 0.3.0). Each analysis runs on the
// co-op server, in its analysis worker, against the current reviewed layers and the co-op's
// consent records; this component only displays what the server returns for this viewer.
// Native old growth (NO1-NO4 in lib/woodland-spine.mjs): the panel says what the reviewed layers
// record about stand origin and native species, and the outlook shows committed forest that is
// plantation or below the native share, which never counts at old-growth age.
import { useId, useState, type ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ControlLabel } from '@/components/ui/label';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import { consentParcels } from '@/lib/woodland-input.mjs';
import type { WoodlandState } from './woodland-panel';

type Save = (op: string, payload: Record<string, unknown>) => Promise<boolean>;
type Pair = { a: string; b: string };
type Feature = { properties?: Record<string, unknown> };
type Base = {
  status: 'ok' | 'incomplete';
  engine: string;
  inputChecksum: string | null;
  reasons: string[];
  warnings: string[];
  limitations?: string[];
};
type NetworkResult = Base & {
  summary?: {
    sections: number;
    severedSections: number;
    loops: number;
    loopsThroughCores: number;
    dendritic: boolean;
    linkedPairs: number;
    robustPairs: number | null;
    totalPairs: number;
    rho2: number | null;
    lengthM: number;
    disturbanceWidthM: number;
  };
  coreLinks?: (Pair & { robust: boolean | null })[];
  singlePointsOfFailure?:
    | {
        separates: Pair[];
        verified: boolean;
        nearLines: string[];
        extentM: number;
      }[]
    | null;
  severed?: { sourceId?: string; id?: string; severedBy?: string }[];
};
type OutlookResult = Base & {
  parameters?: {
    oldGrowthAgeYears: number | null;
    oldGrowthAgeSource: string | null;
  };
  milestones?: {
    year: number;
    committedParcels: string[];
    committedParcelCount?: number;
    committedLinks: Pair[];
    committedM2: number;
    oldGrowthAgeLinks: Pair[] | null;
    oldGrowthAgeM2: number | null;
    /** Committed forest outside cores recorded as plantation; present when origin is recorded. */
    plantationM2?: number;
    /** Committed forest outside cores below the minimum native share; present when one is set. */
    belowNativeShareM2?: number;
  }[];
  assumptions?: string[];
};
type ClimateResult = Base & {
  target?: { warmingC: number; source: string } | null;
  temperatureSource?: string;
  cores?: {
    id: string;
    tempC: number | null;
    status: string;
    coolest: { id: string; tempC: number; via: string[] } | null;
    coolingC: number | null;
  }[];
};
type FrontierResult = Base & {
  committed?: {
    parcels: string[];
    parcelCount?: number;
    spineM2: number;
    mappedSpineM2: number;
    share: number;
    links: Pair[];
  };
  frontier?: {
    parcel: string;
    spineM2: number;
    completesLinks: Pair[];
    direction?: string;
    distanceM?: number;
  }[];
  laterParcels?: string[];
  /** Members other than stewards get the co-op total only (WS8). */
  frontierForStewards?: boolean;
};
type SharesRow = {
  parcel: string;
  consent: string;
  areaM2: number;
  keptM2: number;
  spineM2: number;
  workingM2: number;
  share: number;
  band?: 'below' | 'within' | 'above';
};
type SharesResult = Base & {
  parcels?: SharesRow[];
  total?: Omit<SharesRow, 'parcel' | 'consent'> & { parcels: number };
  parameters?: { retainedShareBand?: number[]; retainedShareBandSource?: string };
  limitations?: string[];
  /** Members other than stewards get the co-op total and their own woodlots (SH3). */
  parcelsForStewards?: boolean;
};
type LoopsFigures = {
  robustPairs: number | null;
  totalPairs: number;
  singlePointsOfFailure: number | null;
};
type LoopsResult = Base & {
  before?: LoopsFigures;
  after?: LoopsFigures;
  proposals?: {
    feature: { geometry: { coordinates: number[][] }; properties: { dfm_id: string } };
    lengthM: number;
    robustPairsGained: number;
    separationsRemoved: number;
    crosses: { parcel: string; consent: string }[];
    needsConsent: string[];
  }[];
  unresolved?: { separates: Pair[]; reason: string }[];
  trials?: number;
  limitations?: string[];
  loopsForStewards?: boolean;
};
type LandscapeResult = Base & {
  summary?: {
    landscapeHa: number;
    branches: number;
    planHa: number;
    planShare: number;
    joinedHa: number;
    joinedShare: number;
    cutOffHa: number;
    removedHa: number;
    band: [number, number];
    inBand: 'below' | 'inside' | 'above';
    outlets: { line: string; why: string }[];
  };
  branches?: { id: string; order: number | null; widthM: number; state: string }[];
  parcels?: {
    id: string;
    areaHa: number;
    planHa: number;
    corridorHa: number;
    shareOfParcel: number;
    shareOfPlan: number;
    branches: string[];
    /** Branches the owner switched off on this woodlot, and what that cuts off upstream (ND5). */
    changes?: string[];
    cuts?: { branches: number; ha: number };
  }[];
  /** The stored plan lines the plan was drawn on, when the project has them (PL6). */
  planLines?: { stored: number; fetchedAt: number };
  /** Owners' changes the plan was drawn with, and stale ones set aside (ND4). */
  changes?: { applied: number; setAside: { parcel: string; branch: string }[] };
  limitations?: string[];
  /** Public parcel outlines kept with the landscape, apart from the woodlots (CX5). */
  public?: {
    stored: number;
    joined: number;
    notJoined: number;
    crossed: number;
    planHa: number;
    woodlotPlanHa: number;
    rows: {
      id: string;
      areaHa: number;
      planHa: number;
      shareOfParcel: number;
      shareOfPlan: number;
    }[];
  };
  /** Members other than stewards get the landscape's numbers and their own woodlots (LA4). */
  parcelsForStewards?: boolean;
};
type JoinPlace = { kind?: 'stream' | 'gap'; gapM: number; at: [number, number]; ends?: number[][]; roads: number; highway: boolean };
type JoinsResult = Base & {
  summary?: {
    blocks: number; blocksReached: number; blocksUnreached: number;
    groupsBefore: number; largestBefore: number; groupsAfter: number;
    joins: number; joinsKm: number; joinsCrossingARoad: number; joinsOnAHighway: number;
    corridorHa: number; insideHa: number; betweenHa: number; insideShare: number;
    pairsClose: number; places: number; streamPlaces: number; placesCrossingNoRoad: number; placesOnAHighway: number;
  };
  joins?: JoinPlace[];
  places?: JoinPlace[];
  stored?: { blocks: number; roads: number; fetchedAt: number; credits: string[] };
  planLines?: { stored: number; fetchedAt: number };
};
type TieLink = {
  to: string;
  toKind: 'line' | 'node';
  lengthM: number;
  adjoins?: boolean;
  line?: number[][] | null;
  roads?: number;
  highway?: boolean;
  linesGivenASecondWay?: number;
};
type BackupLink = { line: number[][]; lengthM: number; purpose: string; linesGivenASecondWay: number; roads?: number; highway?: boolean };
type BackupResult = Base & {
  summary?: {
    singleWayBefore: number; singleWayAfter: number; exposureHaBefore: number; exposureHaAfter: number;
    shareBefore: number; shareAfter: number; links: number; loopLinks: number; coverLinks: number; linkKm: number;
    linksCrossingARoad?: number;
  };
  links?: BackupLink[];
  roadsRead?: boolean;
  planLines?: { stored: number; fetchedAt: number };
};
type ConnectedRow = { pieces: number; areaHa: number; connectedHa: number; connectedShare: number; groups: number; largestGroupHa: number; pairsBeyondReach: number };
type ConnectedResult = Base & {
  summary?: {
    coresAlone: ConnectedRow | null;
    withCorridors: ConnectedRow;
    change?: { areaRatio: number; connectedRatio: number; connectedHa: number };
    reachM: number;
  };
};
type TieResult = Base & {
  summary?: {
    woodlots: number; woodlotsHa: number; reached: number; reachedHa: number;
    tied: number; tiedHa: number; outOfReach: number; outOfReachHa: number;
    withSecondWay: number; linkKm: number; linesGivenASecondWay: number;
    planShareBefore: number; planShareWithLinks: number; linksCrossingARoad?: number;
  };
  woodlots?: { id: string; node?: 'woodlot' | 'kept ground'; areaHa: number; state: 'joined' | 'tied' | 'out of reach'; nearestM: number; tie: TieLink | null; secondWay: TieLink | null }[];
  woodlotsForStewards?: boolean;
  roadsRead?: boolean;
  planLines?: { stored: number; fetchedAt: number };
};
type Analysis<R> = {
  kind: string;
  layersVersionId: string;
  analysisYear: number;
  ageAsOfYear: number;
  ageShiftYears: number;
  planId: string | null;
  warnings: string[];
  viewer: 'steward' | 'member';
  /** The woodlots this viewer recorded (ND1, lib/node-changes.mjs). */
  ownParcelIds?: string[];
  result: R;
};
type Results = {
  network?: Analysis<NetworkResult>;
  outlook?: Analysis<OutlookResult>;
  climate?: Analysis<ClimateResult>;
  frontier?: Analysis<FrontierResult>;
  shares?: Analysis<SharesResult>;
  loops?: Analysis<LoopsResult>;
  landscape?: Analysis<LandscapeResult>;
  joins?: Analysis<JoinsResult>;
  tiein?: Analysis<TieResult>;
  backups?: Analysis<BackupResult>;
  connected?: Analysis<ConnectedResult>;
};
type Kind = keyof Results;
export type SpineLayers = {
  id: string;
  layers: Record<string, Feature[]> | null;
  params: Record<string, unknown>;
};

const LABELS: Record<Kind, string> = {
  network: 'Test the network',
  outlook: 'Project the years ahead',
  climate: 'Find climate routes',
  frontier: 'Find the next woodlots',
  shares: 'See what the spine asks of each woodlot',
  loops: 'Propose a loop for the weakest point',
  landscape: 'See the plan for the whole landscape',
  joins: 'See where the forest blocks join',
  tiein: 'See how woodlots off the plan tie in',
  backups: 'Find second ways round the network',
  connected: 'See how much of the kept ground works as one piece',
};
const CLIMATE_STATUS: Record<string, string> = {
  route: 'Route to a cooler core',
  short: 'Cooler core reachable, short of the target',
  none: 'No cooler core reachable',
  coolest: 'Coolest core',
  unknown: 'Unknown: a temperature is missing',
};
const ha = (m2?: number | null) =>
  m2 == null ? '—' : `${(m2 / 10000).toFixed(1)} ha`;
const pct = (v?: number | null) =>
  v == null ? 'not determined' : `${Math.round(v * 100)}%`;
const text = (v: unknown) =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : '';

function Notes({ result, extra = [] }: { result: Base; extra?: string[] }) {
  const warnings = [...extra, ...result.warnings];
  return (
    <>
      {result.reasons.length > 0 && (
        <ul>
          {result.reasons.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      )}
      {warnings.length > 0 && (
        <details>
          <summary>{warnings.length} warning(s)</summary>
          <ul>
            {warnings.map((w, i) => (
              <li key={i}>{w}</li>
            ))}
          </ul>
        </details>
      )}
      {!!result.limitations?.length && (
        <details>
          <summary>What this does not establish</summary>
          <ul>
            {result.limitations.map((l, i) => (
              <li key={i}>{l}</li>
            ))}
          </ul>
        </details>
      )}
      <p className="muted small break-all">
        {result.engine}
        {result.inputChecksum ? ` · input checksum ${result.inputChecksum}` : ''}
      </p>
    </>
  );
}
function Table({
  label,
  head,
  rows,
  nowrap = [],
}: {
  label: string;
  head: string[];
  rows: ReactNode[][];
  nowrap?: number[];
}) {
  return (
    // A focusable labelled region lets keyboard users scroll a wide table (WCAG 2.1.1).
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <section className="spine-table-scroll" aria-label={label} tabIndex={0}>
      <table className="spine-table">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {row.map((cell, j) => (
                <td key={j} className={nowrap.includes(j) ? 'nowrap' : undefined}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function WoodlandSpinePanel({
  coopId,
  projectId,
  current,
  state,
  steward,
  disabled,
  mutate,
  onJoins,
  onTies,
  onBackups,
}: {
  /** TI5: the tie-in links last read, for the map above. */
  onTies?: (
    ties: { line: number[][]; second?: boolean; label?: string }[],
  ) => void;
  /** JN2: the joins and places last read, for the map above. */
  /** LL3 (lib/loop-links.mjs): the second ways last read, for the map and the draft. */
  onBackups?: (links: { line: number[][]; second?: boolean; label?: string }[]) => void;
  onJoins?: (shown: { joins: JoinPlace[]; places: JoinPlace[] }) => void;
  coopId: string;
  projectId: string;
  current: SpineLayers;
  state: WoodlandState;
  steward: boolean;
  disabled: boolean;
  mutate: Save;
}) {
  const ids = { plan: useId() };
  const [results, setResults] = useState<Results>({});
  const [running, setRunning] = useState<Kind | null>(null);
  const [error, setError] = useState('');
  const [planId, setPlanId] = useState('');
  const [years, setYears] = useState<Record<string, string>>({});
  const layers = current.layers ?? {};
  // Features are labelled by name; unnamed ones by their kind and place in the layer.
  const KIND: Record<string, string> = {
    coreAreas: 'Core area',
    retained: 'Corridor',
    streams: 'Stream',
    connectors: 'Link',
    roads: 'Road',
    water: 'Open water',
    crossings: 'Crossing',
  };
  const name = new Map<string, string>();
  for (const [layer, list] of Object.entries(layers))
    list.forEach((f, i) => {
      const id = text(f.properties?.dfm_id);
      if (id)
        name.set(
          id,
          text(f.properties?.name) || `${KIND[layer] ?? 'Feature'} ${i + 1}`,
        );
    });
  for (const p of state.parcels ?? []) name.set(p.id, p.name || 'Woodlot');
  const cores = layers.coreAreas?.length ?? 0;
  const totalPairs = (cores * (cores - 1)) / 2;
  const label = (id: string) => name.get(id) ?? id;
  const pair = (p: Pair) => `${label(p.a)} – ${label(p.b)}`;
  const names = (ids: string[]) =>
    ids
      .map(label)
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
      .join(', ');
  const pairs = (list?: Pair[] | null) =>
    list?.length ? list.map(pair).join('; ') : 'none';
  const lines =
    (layers.streams?.length ?? 0) + (layers.connectors?.length ?? 0);
  // FL5: the joins analysis needs the project's stored forest blocks and roads
  const forestStored = (state.forestLayers ?? []).some(
    (r) => r.projectId === projectId,
  );
  const temps = (layers.coreAreas ?? []).some((f) =>
    Number.isFinite(f.properties?.temp_c),
  );
  const drafted = (layers.retained ?? []).filter(
    (f) => f.properties?.spine === true,
  ).length;
  // NO1, NO2: what the reviewed layers record about how stands were established.
  const stands = [...(layers.retained ?? []), ...(layers.coreAreas ?? [])];
  const plantations = stands.filter(
    (f) => f.properties?.stand_origin === 'plantation',
  ).length;
  const remnants = stands.filter((f) => f.properties?.remnant === true).length;
  const noOrigin = stands.filter(
    (f) => f.properties?.stand_origin == null && f.properties?.remnant !== true,
  ).length;
  // A plan redacted by account erasure has no units to apply (E1).
  const plans = (state.treatmentPlans ?? []).filter(
    (p) => p.projectId === projectId && !p.erasureRedacted,
  );
  type Parcel = NonNullable<WoodlandState['parcels']>[number];
  // Woodlots this viewer can see that have no current consent: owner-or-steward, as everywhere.
  const uncommitted: Parcel[] = (
    consentParcels(state, projectId) as {
      properties: { dfm_id: string; consent: string };
    }[]
  )
    .filter((f) => f.properties.consent !== 'covered')
    .map((f) =>
      (state.parcels ?? []).find((p: Parcel) => p.id === f.properties.dfm_id),
    )
    .filter((p): p is Parcel => p !== undefined);
  // WS8: the outlook and build-out depend on woodlot consents, so only stewards apply a plan
  // to them; network and climate results never use consents.
  const appliesPlan = (kind: Kind) =>
    !!planId &&
    kind !== 'shares' &&
    kind !== 'loops' &&
    kind !== 'landscape' &&
    (steward || kind === 'network' || kind === 'climate');
  // ND1: an owner switches a branch off, or back on, on their own woodlot; the plan is then
  // drawn again so the cost is on the screen.
  const [changing, setChanging] = useState(false);
  const change = async (parcelId: string, branch: string, off: boolean) => {
    setChanging(true);
    try {
      if (await mutate('set_node_change', { parcelId, branch, off }))
        await run('landscape');
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setChanging(false);
    }
  };
  const run = async (kind: Kind) => {
    setError('');
    setRunning(kind);
    try {
      const response = await fetch('/api/woodland-analysis', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          id: coopId,
          projectId,
          kind,
          ...(appliesPlan(kind) ? { planId } : {}),
        }),
        signal: AbortSignal.timeout(35000),
      });
      const data: { analysis?: Results[Kind]; error?: string } =
        await response.json();
      if (!response.ok || !data.analysis)
        throw new Error(data.error || 'The analysis did not complete.');
      setResults((r) => ({ ...r, [kind]: data.analysis }));
      if (kind === 'tiein') {
        const read = (data.analysis as Analysis<TieResult>).result;
        onTies?.(
          (read.woodlots ?? []).flatMap((w) => [
            ...(w.tie?.line
              ? [
                  {
                    line: w.tie.line,
                    label: `Tie for ${name.get(w.id) ?? 'a woodlot'}, ${Math.round(w.tie.lengthM)} m`,
                  },
                ]
              : []),
            ...(w.secondWay?.line
              ? [
                  {
                    line: w.secondWay.line,
                    second: true,
                    label: `Second way out for ${name.get(w.id) ?? 'a woodlot'}, ${Math.round(w.secondWay.lengthM)} m`,
                  },
                ]
              : []),
          ]),
        );
      }
      if (kind === 'backups') {
        const read = (data.analysis as Analysis<BackupResult>).result;
        onBackups?.(
          (read.links ?? []).map((l) => ({
            line: l.line,
            second: true,
            label: `Second way round, ${Math.round(l.lengthM)} m${l.roads ? `, across ${l.roads} ${l.roads === 1 ? 'road' : 'roads'}` : ''}`,
          })),
        );
      }
      if (kind === 'joins') {
        const read = (data.analysis as Analysis<JoinsResult>).result;
        onJoins?.({ joins: read.joins ?? [], places: read.places ?? [] });
      }
    } catch (e) {
      setError(
        e instanceof Error && e.name === 'TimeoutError'
          ? 'The analysis took too long. Try again shortly.'
          : e instanceof Error
            ? e.message
            : String(e),
      );
    } finally {
      setRunning(null);
    }
  };
  const saveYear = async (parcelId: string, year: number | null) => {
    setError('');
    try {
      await mutate('plan_parcel_join', { parcelId, year });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  const { network, outlook, climate, frontier, shares, loops, landscape, joins, tiein, backups, connected } =
    results;
  const tieWords = (l: TieLink | null) =>
    !l
      ? 'None'
      : l.adjoins
        ? `Adjoins ${l.to === 'another woodlot' ? 'another woodlot' : (name.get(l.to) ?? 'a woodlot')}`
        : `${Math.round(l.lengthM).toLocaleString('en-US')} m to ${l.toKind === 'line' ? (name.get(l.to) ?? 'a stream') : l.to === 'another woodlot' ? 'another woodlot' : (name.get(l.to) ?? 'a woodlot')}${l.roads == null ? '' : l.roads === 0 ? ', no road' : `, ${l.roads} ${l.roads === 1 ? 'road' : 'roads'}${l.highway ? ' (a state highway)' : ''}`}`;
  const whole = (v: number) => Math.round(v).toLocaleString('en-US');
  const mapLink = (at: [number, number]) =>
    `https://www.openstreetmap.org/?mlat=${at[1]}&mlon=${at[0]}#map=17/${at[1]}/${at[0]}`;
  const roadWords = (p: JoinPlace) =>
    p.roads === 0
      ? 'no mapped road'
      : `${p.roads} ${p.roads === 1 ? 'road' : 'roads'}${p.highway ? ', a state highway' : ''}`;
  const percent = (v: number) => `${Math.round(v * 100)}%`;
  const bandWord = (b?: string) =>
    b === 'below' ? 'below the band' : b === 'above' ? 'above the band' : b === 'within' ? 'within the band' : '';
  const context = (a: Analysis<Base>) =>
    `Reviewed layers ${a.layersVersionId.slice(0, 8)} · ${a.analysisYear}${
      a.planId
        ? ` · with plan “${plans.find((p) => p.id === a.planId)?.name ?? a.planId}”`
        : ' · no treatment plan applied'
    }`;
  return (
    <section
      className="mt-6 woodland-spine"
      aria-label="Old-growth spine"
      data-woodland-spine
    >
      <h3>Old-growth spine</h3>
      <p className="small">
        The old-growth corridor that runs through your woods: the branching
        network of retained forest along streams, valleys and ridges. It is
        mapped whole, then built woodlot by woodlot as owners consent, and it
        ages toward old growth of the place’s own species while the woods around
        it are worked. These analyses use the reviewed layers and the co-op’s
        consent records, run on the co-op server and take a few seconds. They
        are structural only: they do not establish species movement, genetics,
        regulatory compliance or old-growth condition. Age and origin are
        reported as recorded, never condition.
      </p>
      <p className="small">
        Reviewed spine: {layers.streams?.length ?? 0} streams,{' '}
        {layers.connectors?.length ?? 0} ridge, valley and saddle links,{' '}
        {drafted} drafted corridors.
        {current.params.oldGrowthAgeYears != null
          ? ` Old-growth age ${text(current.params.oldGrowthAgeYears)} years (${text(current.params.oldGrowthAgeSource)}).`
          : ' No old-growth age threshold is recorded.'}
      </p>
      <p className="small" data-native-summary>
        Native old growth: {remnants} never plowed or clear-cut, {plantations}{' '}
        recorded as plantation, which never{' '}
        {plantations === 1 ? 'counts' : 'count'} at old-growth age; {noOrigin}{' '}
        of {stands.length} corridors and core areas record no origin.
        {current.params.nativeShareMin != null
          ? ` Old-growth age needs a native share of at least ${text(current.params.nativeShareMin)} (${text(current.params.nativeShareSource)}).`
          : ' No minimum native share is recorded.'}
        {current.params.nativeStatusSource
          ? ` Only native species may be planted inside corridors and cores (${text(current.params.nativeStatusSource)}).`
          : ' No native-status source is recorded, so a corridor planting is held to native species only when it lists them.'}
      </p>
      {plans.length > 0 && (
        <>
          <ControlLabel htmlFor={ids.plan}>Apply a treatment plan</ControlLabel>
          <NativeSelect
            className="w-full max-w-md"
            id={ids.plan}
            value={planId}
            onChange={(e) => {
              setPlanId(e.target.value);
              setResults({});
            }}
          >
            <NativeSelectOption value="">
              None: the layers as reviewed
            </NativeSelectOption>
            {plans.map((p) => (
              <NativeSelectOption key={p.id} value={p.id}>
                {p.name} ({p.period}, {p.status})
              </NativeSelectOption>
            ))}
          </NativeSelect>
          {!steward && planId && (
            <p className="small">
              The plan applies to the network and climate routes. Stewards
              apply plans to the years ahead and the committed spine, which
              depend on neighbours’ consent records.
            </p>
          )}
        </>
      )}
      <div className="actions mt-3">
        {(Object.keys(LABELS) as Kind[])
          .filter((kind) => kind !== 'loops' || steward)
          .map((kind) => (
          <Button
            key={kind}
            type="button"
            variant={results[kind] ? 'outline' : 'default'}
            disabled={
              !!running ||
              ((kind === 'network' ||
                kind === 'loops' ||
                kind === 'landscape' ||
                kind === 'joins' ||
                kind === 'backups' ||
                kind === 'tiein') &&
                !lines) ||
              (kind === 'joins' && !forestStored) ||
              (kind === 'climate' && !temps)
            }
            onClick={() => void run(kind)}
          >
            {kind === 'frontier' && !steward
              ? 'See the committed spine'
              : kind === 'shares' && !steward
                ? 'See the share of land kept'
                : LABELS[kind]}
          </Button>
        ))}
      </div>
      {!lines && (
        <p className="small">
          A steward adds streams and links (over a ridge or saddle, or along a shoreline, hedgerow or other line) to the
          layers to test the spine as a network.
        </p>
      )}
      {!temps && (
        <p className="small">
          Record core temperatures, with their source, to find climate routes.
        </p>
      )}
      {lines && !forestStored && (
        <p className="small">
          {steward
            ? 'Fetch the forest blocks and roads (above) to see where the forest blocks join.'
            : 'A steward fetches the public forest blocks and roads to show where the forest blocks join.'}
        </p>
      )}
      <output className="small block" aria-live="polite">
        {running ? `${LABELS[running]}… This can take up to half a minute.` : ''}
      </output>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}

      {network && (
        <article
          className="network-card mt-4"
          aria-label="Spine network"
          data-spine-result="network"
          data-status={network.result.status}
        >
          <h4>Network</h4>
          <p className="muted small">{context(network)}</p>
          {network.result.summary && (
            <>
              <p>
                {network.result.summary.linkedPairs} of{' '}
                {network.result.summary.totalPairs} core-area pairs are linked
                through the spine.{' '}
                {network.result.summary.robustPairs == null
                  ? 'Whether they survive a single disturbance was not determined.'
                  : `${network.result.summary.robustPairs} ${network.result.summary.robustPairs === 1 ? 'stays' : 'stay'} linked after any single disturbance up to ${network.result.summary.disturbanceWidthM} m wide (ρ₂ ${pct(network.result.summary.rho2)}).`}
              </p>
              <p>
                {network.result.summary.loops} loop(s),{' '}
                {network.result.summary.loopsThroughCores} closing through
                core areas
                {network.result.summary.dendritic
                  ? '. A pure tree: one break on a branch cuts everything beyond it.'
                  : '.'}{' '}
                {network.result.summary.sections} sections,{' '}
                {(network.result.summary.lengthM / 1000).toFixed(1)} km
                {network.result.summary.severedSections
                  ? `; ${network.result.summary.severedSections} severed by a road without a recorded crossing`
                  : ''}
                .
              </p>
              <Table
                label="Core links"
                nowrap={[1]}
                head={['Link', 'Survives one disturbance']}
                rows={(network.result.coreLinks ?? []).map((l) => [
                  pair(l),
                  l.robust == null ? 'not determined' : l.robust ? 'yes' : 'no',
                ])}
              />
              {!!network.result.singlePointsOfFailure?.length && (
                <>
                  <h5 className="mt-3">Where one disturbance would cut a link</h5>
                  <ul>
                    {network.result.singlePointsOfFailure.map((z, i) => (
                      <li key={i}>
                        Near {z.nearLines.map(label).join(', ') || 'the spine'}{' '}
                        (about {z.extentM} m of corridor): separates{' '}
                        {pairs(z.separates)}.{' '}
                        {z.verified
                          ? 'Confirmed at the stated width.'
                          : 'Not confirmed at the stated width; it may still be real.'}
                      </li>
                    ))}
                  </ul>
                  <p className="small">
                    A new loop around these places, such as a saddle or ridge
                    link, would give each link a second route.
                  </p>
                </>
              )}
            </>
          )}
          <Notes result={network.result} extra={network.warnings} />
        </article>
      )}

      {outlook && (
        <article
          className="network-card mt-4"
          aria-label="Spine outlook"
          data-spine-result="outlook"
          data-status={outlook.result.status}
        >
          <h4>The years ahead</h4>
          <p className="muted small">
            {context(outlook)} · stand ages rolled forward{' '}
            {outlook.ageShiftYears} year(s) from {outlook.ageAsOfYear}
          </p>
          {outlook.result.milestones &&
            (() => {
              // Shown only when recorded, as the engine reports them (O5).
              const origin = outlook.result.milestones.some(
                (m) => m.plantationM2 != null,
              );
              const share = outlook.result.milestones.some(
                (m) => m.belowNativeShareM2 != null,
              );
              return (
                <>
                  <Table
                    label="Projected links by year"
                    nowrap={[0, 1, 2, 3, 4]}
                    head={[
                      'Year',
                      'Links through committed forest',
                      'Links at old-growth age',
                      'Committed forest',
                      'At old-growth age',
                      ...(origin ? ['Plantation, never old growth'] : []),
                      ...(share ? ['Below the native share'] : []),
                      'Woodlots committed',
                    ]}
                    rows={outlook.result.milestones.map((m) => [
                      m.year,
                      `${m.committedLinks.length} of ${totalPairs}`,
                      m.oldGrowthAgeLinks == null
                        ? 'no threshold'
                        : `${m.oldGrowthAgeLinks.length} of ${totalPairs}`,
                      ha(m.committedM2),
                      ha(m.oldGrowthAgeM2),
                      ...(origin ? [ha(m.plantationM2)] : []),
                      ...(share ? [ha(m.belowNativeShareM2)] : []),
                      outlook.viewer === 'steward'
                        ? names(m.committedParcels) || 'none'
                        : `${m.committedParcelCount ?? m.committedParcels.length}${
                            m.committedParcels.length
                              ? ` (yours: ${names(m.committedParcels)})`
                              : ''
                          }`,
                    ])}
                  />
                  <details>
                    <summary>Which links, by year</summary>
                    <ul>
                      {outlook.result.milestones.map((m) => (
                        <li key={m.year}>
                          {m.year}: through committed forest{' '}
                          {pairs(m.committedLinks)}
                          {m.oldGrowthAgeLinks
                            ? `; at old-growth age ${pairs(m.oldGrowthAgeLinks)}`
                            : ''}
                          .
                        </li>
                      ))}
                    </ul>
                  </details>
                </>
              );
            })()}
          {!!outlook.result.assumptions?.length && (
            <details>
              <summary>Assumptions</summary>
              <ul>
                {outlook.result.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            </details>
          )}
          {outlook.viewer !== 'steward' && (
            <p className="small">
              Your projection counts planned join years only for woodlots you
              recorded; stewards see the co-op’s full projection.
            </p>
          )}
          <Notes result={outlook.result} extra={outlook.warnings} />
        </article>
      )}

      {climate && (
        <article
          className="network-card mt-4"
          aria-label="Climate routes"
          data-spine-result="climate"
          data-status={climate.result.status}
        >
          <h4>Climate routes</h4>
          <p className="muted small">{context(climate)}</p>
          {climate.result.cores && (
            <>
              <p className="small">
                {climate.result.target
                  ? `Planning for ${climate.result.target.warmingC} °C of warming (${climate.result.target.source}).`
                  : 'No warming target is recorded: any cooler linked core counts as a route.'}{' '}
                Temperatures: {climate.result.temperatureSource}.
              </p>
              <Table
                label="Climate routes by core"
                nowrap={[1, 4]}
                head={['Core area', '°C', 'Status', 'Coolest reachable', 'Cooler by']}
                rows={climate.result.cores.map((c) => [
                  label(c.id),
                  c.tempC ?? '—',
                  CLIMATE_STATUS[c.status] ?? c.status,
                  c.coolest
                    ? `${label(c.coolest.id)} via ${c.coolest.via.map(label).join(' → ')}`
                    : '—',
                  c.coolingC == null ? '—' : `${c.coolingC} °C`,
                ])}
              />
            </>
          )}
          <Notes result={climate.result} extra={climate.warnings} />
        </article>
      )}

      {frontier && (
        <article
          className="network-card mt-4"
          aria-label="Next woodlots"
          data-spine-result="frontier"
          data-status={frontier.result.status}
        >
          <h4>
            {frontier.viewer === 'steward'
              ? 'The next woodlots'
              : 'The committed spine'}
          </h4>
          <p className="muted small">{context(frontier)}</p>
          {frontier.result.committed && (
            <p>
              {pct(frontier.result.committed.share)} of the mapped spine is
              committed, across{' '}
              {frontier.result.committed.parcelCount ??
                frontier.result.committed.parcels.length}{' '}
              woodlot(s). Links held through committed forest:{' '}
              {pairs(frontier.result.committed.links)}.
            </p>
          )}
          {!frontier.result.frontierForStewards &&
            frontier.result.frontier &&
            (frontier.result.frontier.length ? (
              <Table
                label="Woodlots that would extend the committed spine"
                nowrap={[0, 2]}
                head={[
                  'Woodlot',
                  'Links it would complete',
                  'Spine in the woodlot',
                  'Direction from the committed spine',
                ]}
                rows={frontier.result.frontier.map((e) => [
                  label(e.parcel),
                  pairs(e.completesLinks),
                  ha(e.spineM2),
                  e.direction
                    ? `${e.direction}, about ${e.distanceM} m`
                    : 'first woodlot',
                ])}
              />
            ) : (
              <p className="small">
                No woodlot without consent adjoins the committed spine.
              </p>
            ))}
          {!!frontier.result.laterParcels?.length && (
            <p className="small">
              Holding spine but not yet adjoining the committed stretch:{' '}
              {names(frontier.result.laterParcels)}.
            </p>
          )}
          <p className="small">
            A woodlot’s stretch is committed once its holder’s pooling consent
            is recorded and another steward reviews it, in Land &amp; parcels.
            {frontier.result.frontierForStewards
              ? ' Stewards see which woodlots would extend it next: where a neighbour’s woodlot sits on that list would show whether they have consented, so members see the co-op total.'
              : ''}
          </p>
          <Notes result={frontier.result} extra={frontier.warnings} />
        </article>
      )}

      {tiein && (
        <article
          className="network-card mt-4"
          aria-label="How woodlots off the plan tie in"
          data-spine-result="tiein"
          data-status={tiein.result.status}
          data-tied={tiein.result.summary?.tied ?? 0}
          data-rows={tiein.result.woodlots?.length ?? 0}
        >
          <h3>How woodlots off the plan tie in</h3>
          <p className="muted small">{context(tiein)}</p>
          {tiein.result.summary && (
            <>
              <p>
                Of <strong>{tiein.result.summary.woodlots}</strong> mapped{' '}
                {tiein.result.summary.woodlots === 1 ? 'woodlot' : 'woodlots'}, the
                plan’s corridors already reach{' '}
                <strong>{tiein.result.summary.reached}</strong>.{' '}
                {tiein.result.summary.tied > 0
                  ? `${tiein.result.summary.tied} off the plan (${tiein.result.summary.tiedHa.toFixed(1)} ha) can be tied in with ${tiein.result.summary.linkKm} km of links, ${tiein.result.summary.withSecondWay} of them with a second way out.`
                  : 'None is off the plan and within reach.'}{' '}
                {tiein.result.summary.outOfReach > 0 &&
                  `${tiein.result.summary.outOfReach} ${tiein.result.summary.outOfReach === 1 ? 'is' : 'are'} out of reach (over 1.5 km from the plan and from every tied woodlot): a woodlot kept between would be the stepping stone.`}
              </p>
              {tiein.result.summary.linesGivenASecondWay > 0 && (
                <p>
                  The links also give{' '}
                  <strong>{tiein.result.summary.linesGivenASecondWay}</strong> stream{' '}
                  {tiein.result.summary.linesGivenASecondWay === 1 ? 'line' : 'lines'} of
                  the plan a second way round: land off the plan makes the plan
                  itself harder to break.
                </p>
              )}
              {!!tiein.result.woodlots?.length && (
                <Table
                  label="How each woodlot ties in"
                  head={['Woodlot', 'Area', 'Plan', 'Tie', 'Second way out']}
                  nowrap={[1]}
                  rows={tiein.result.woodlots.map((w) => [
                    name.get(w.id) ?? 'Woodlot',
                    `${w.areaHa.toFixed(1)} ha${w.node === 'kept ground' ? ' kept' : ''}`,
                    w.state === 'joined'
                      ? 'Reached already'
                      : w.state === 'tied'
                        ? 'Off the plan, tied in'
                        : `Out of reach (${Math.round(w.nearestM).toLocaleString('en-US')} m)`,
                    w.state === 'joined' ? 'Not needed' : tieWords(w.tie),
                    w.state === 'joined' ? 'Not needed' : tieWords(w.secondWay),
                  ])}
                />
              )}
              {tiein.result.woodlotsForStewards && (
                <p className="small">
                  You see the woodlots you recorded. Stewards see every woodlot.
                </p>
              )}
              <p className="small">
                {tiein.result.planLines
                  ? `Read on the ${tiein.result.planLines.stored} stream lines stored for the plan. `
                  : 'Read on the reviewed lines. '}
                The links are drawn on the background map above when it is
                loaded (a second way out is dashed). This reading changes nothing
                in the project: each link is a straight line on a map for a
                person to walk.
              </p>
            </>
          )}
          <Notes result={tiein.result} extra={tiein.warnings} />
        </article>
      )}
      {backups && (
        <article
          className="project-card"
          data-spine-result="backups"
          data-status={backups.result.status}
          data-links={backups.result.summary?.links ?? 0}
          data-single-way-after={backups.result.summary?.singleWayAfter ?? 0}
        >
          <h4>Second ways round the network</h4>
          <p className="muted small">{context(backups)}</p>
          {backups.result.summary && (
            <>
              <p>
                A stream network is a tree: each line is the only way out for
                what lies upstream of it. Today{' '}
                <strong>{backups.result.summary.singleWayBefore}</strong>{' '}
                {backups.result.summary.singleWayBefore === 1 ? 'line is' : 'lines are'} a
                single way out, with{' '}
                <strong>{backups.result.summary.exposureHaBefore.toFixed(1)} ha</strong> of
                corridor that one break would cut off.{' '}
                {backups.result.summary.links > 0
                  ? `${backups.result.summary.links} ${backups.result.summary.links === 1 ? 'link' : 'links'} (${backups.result.summary.linkKm} km) between branches would leave ${backups.result.summary.singleWayAfter} and ${backups.result.summary.exposureHaAfter.toFixed(1)} ha.`
                  : 'No link within reach would give a line a second way.'}
              </p>
              <p className="small">
                With the links the corridor would cover{' '}
                {(backups.result.summary.shareAfter * 100).toFixed(1)}% of the landscape
                (now {(backups.result.summary.shareBefore * 100).toFixed(1)}%).
                {backups.result.summary.linksCrossingARoad != null &&
                  ` ${backups.result.summary.linksCrossingARoad} of them ${backups.result.summary.linksCrossingARoad === 1 ? 'crosses' : 'cross'} a road.`}
              </p>
              {!!backups.result.links?.length && (
                <Table
                  label="The links, in the order they do most"
                  head={['Link', 'For', 'Length', 'Lines given a second way', 'Roads']}
                  nowrap={[2]}
                  rows={backups.result.links.slice(0, 20).map((l, i) => [
                    <a key={i} href={mapLink([(l.line[0][0] + l.line[1][0]) / 2, (l.line[0][1] + l.line[1][1]) / 2])} target="_blank" rel="noreferrer">
                      {`Link ${i + 1}`}
                    </a>,
                    l.purpose === 'loop' ? 'A second way' : 'Cover',
                    `${whole(l.lengthM)} m`,
                    String(l.linesGivenASecondWay),
                    l.roads == null ? 'Not read' : l.roads === 0 ? 'None' : `${l.roads}${l.highway ? ' (a state highway)' : ''}`,
                  ])}
                />
              )}
              <p className="small">
                {backups.result.links && backups.result.links.length > 20
                  ? `The first 20 of ${backups.result.links.length} links are listed; all are drawn dashed on the background map above when it is loaded. `
                  : 'The links are drawn dashed on the background map above when it is loaded. '}
                {backups.result.planLines
                  ? `Read on the ${backups.result.planLines.stored} stream lines stored for the plan. `
                  : 'Read on the reviewed lines. '}
                This reading changes nothing in the project: each link is a
                straight line on a map for a person to walk.
              </p>
            </>
          )}
          <Notes result={backups.result} extra={backups.warnings} />
        </article>
      )}
      {connected && (
        <article
          className="project-card"
          data-spine-result="connected"
          data-status={connected.result.status}
          data-connected-ha={connected.result.summary?.withCorridors.connectedHa ?? 0}
          data-pieces={connected.result.summary?.withCorridors.pieces ?? 0}
        >
          <h4>How much of the kept ground works as one piece</h4>
          <p className="muted small">{context(connected)}</p>
          {connected.result.summary && (
            <>
              <p>
                The same hectares are worth more joined than scattered. The
                core areas and retained corridors in the reviewed layers come
                to{' '}
                <strong>{connected.result.summary.withCorridors.areaHa.toFixed(1)} ha</strong>{' '}
                in {connected.result.summary.withCorridors.pieces}{' '}
                {connected.result.summary.withCorridors.pieces === 1 ? 'piece' : 'pieces'}, and
                work like one unbroken patch of{' '}
                <strong>{connected.result.summary.withCorridors.connectedHa.toFixed(1)} ha</strong>{' '}
                ({(connected.result.summary.withCorridors.connectedShare * 100).toFixed(0)}%
                of it connected).
                {connected.result.summary.coresAlone &&
                  connected.result.summary.change &&
                  ` Without the corridors the core areas alone are ${connected.result.summary.coresAlone.areaHa.toFixed(1)} ha in ${connected.result.summary.coresAlone.pieces} ${connected.result.summary.coresAlone.pieces === 1 ? 'piece' : 'pieces'} and work like ${connected.result.summary.coresAlone.connectedHa.toFixed(1)} ha: the corridors multiply the kept area by ${connected.result.summary.change.areaRatio.toFixed(2)} and what works as one piece by ${connected.result.summary.change.connectedRatio.toFixed(2)}.`}
              </p>
              <Table
                label="Kept ground, alone and joined"
                head={['', 'Pieces', 'Area', 'Works like', 'Connected', 'Separate groups']}
                rows={[
                  ...(connected.result.summary.coresAlone
                    ? [['Core areas alone', connected.result.summary.coresAlone] as const]
                    : []),
                  ['With the retained corridors', connected.result.summary.withCorridors] as const,
                ].map(([name, r]) => [
                  name,
                  String(r.pieces),
                  `${r.areaHa.toFixed(1)} ha`,
                  `${r.connectedHa.toFixed(1)} ha`,
                  `${(r.connectedShare * 100).toFixed(0)}%`,
                  String(r.groups),
                ])}
              />
              <p className="small">
                &ldquo;Works like&rdquo; is the equivalent connected area: the size of one
                unbroken patch that would be as well joined. Pieces that do
                not touch are linked by the gap between them, out to{' '}
                {connected.result.summary.reachM / 1000} km. This is the
                shape of the kept ground, read from the reviewed layers. It
                does not show that any plant or animal moves between pieces,
                kept is not the same as old, and the reading changes nothing
                in the project.
              </p>
            </>
          )}
          <Notes result={connected.result} extra={connected.warnings} />
        </article>
      )}
      {joins && (
        <article
          className="network-card mt-4"
          aria-label="Where the forest blocks join"
          data-spine-result="joins"
          data-status={joins.result.status}
          data-joins={joins.result.joins?.length ?? 0}
          data-places={joins.result.summary?.places ?? 0}
        >
          <h3>Where the forest blocks join</h3>
          <p className="muted small">{context(joins)}</p>
          {joins.result.summary && (
            <>
              <p>
                <strong>{joins.result.summary.blocks}</strong> forest{' '}
                {joins.result.summary.blocks === 1 ? 'block' : 'blocks'} lie in this
                landscape. The stream lines join them into{' '}
                <strong>
                  {joins.result.summary.groupsBefore}{' '}
                  {joins.result.summary.groupsBefore === 1 ? 'group' : 'groups'}
                </strong>
                {joins.result.summary.blocksUnreached > 0 &&
                  ` (${joins.result.summary.blocksUnreached} ${joins.result.summary.blocksUnreached === 1 ? 'block is' : 'blocks are'} reached by no stream)`}
                .{' '}
                {joins.result.summary.joins > 0
                  ? `${joins.result.summary.joins} ${joins.result.summary.joins === 1 ? 'join' : 'joins'}, ${joins.result.summary.joinsKm} km in all, would make ${joins.result.summary.groupsAfter === 1 ? 'them one network' : `${joins.result.summary.groupsAfter} groups`}; ${joins.result.summary.joinsCrossingARoad} of ${joins.result.summary.joins} ${joins.result.summary.joinsCrossingARoad === 1 ? 'crosses' : 'cross'} a road.`
                  : joins.result.summary.groupsBefore === 1
                    ? 'They are already one network.'
                    : 'No gap of 300 m or less joins the groups.'}
              </p>
              <p>
                <strong>{percent(joins.result.summary.insideShare)}</strong> of the
                plan’s corridor ({whole(joins.result.summary.insideHa)} of{' '}
                {whole(joins.result.summary.corridorHa)} ha) lies inside a forest
                block. The other {whole(joins.result.summary.betweenHa)} ha lies in
                the open between blocks, where a join has to be kept or restored.
              </p>
              {!!joins.result.joins?.length && (
                <>
                  <h4>The joins to look at first</h4>
                  <Table
                    label="Joins between forest blocks"
                    head={['Gap', 'Crosses', 'Where']}
                    nowrap={[0]}
                    rows={joins.result.joins.map((j) => [
                      `${whole(j.gapM)} m`,
                      roadWords(j),
                      <a key="a" href={mapLink(j.at)} rel="noreferrer">
                        {j.at[1].toFixed(5)}, {j.at[0].toFixed(5)}
                      </a>,
                    ])}
                  />
                </>
              )}
              {!!joins.result.places?.length && (
                <details>
                  <summary>
                    {joins.result.summary.places} places where two blocks come
                    within 150 m ({joins.result.summary.streamPlaces} where a stream
                    passes; {joins.result.summary.placesCrossingNoRoad} crossing no
                    mapped road; {joins.result.summary.placesOnAHighway} on a state
                    highway)
                  </summary>
                  <Table
                    label="Places two forest blocks come close"
                    head={['Kind', 'Length', 'Crosses', 'Where']}
                    nowrap={[0, 1]}
                    rows={joins.result.places.map((p) => [
                      p.kind === 'stream' ? 'Stream passes' : 'Narrow gap',
                      `${whole(p.gapM)} m`,
                      roadWords(p),
                      <a key="a" href={mapLink(p.at)} rel="noreferrer">
                        {p.at[1].toFixed(5)}, {p.at[0].toFixed(5)}
                      </a>,
                    ])}
                  />
                </details>
              )}
              <p className="small">
                {joins.result.planLines
                  ? `Read on the ${joins.result.planLines.stored} stream lines stored for the plan. `
                  : 'Read on the reviewed lines. '}
                The joins (rings) and places (dots) are also drawn on the
                background map above, with the forest blocks and roads, when
                it is loaded. Places open in OpenStreetMap, another site. This reading changes
                nothing in the project: each place is somewhere to go and look.
              </p>
            </>
          )}
          <Notes result={joins.result} extra={joins.warnings} />
        </article>
      )}
      {shares && (
        <article
          className="network-card mt-4"
          aria-label="Share of land kept"
          data-spine-result="shares"
          data-status={shares.result.status}
        >
          <h3>What the spine asks of each woodlot</h3>
          <p className="muted small">{context(shares)}</p>
          {shares.result.total && (
            <p>
              The mapped corridor and core areas keep{' '}
              <strong>{percent(shares.result.total.share)}</strong> of the co-op’s
              mapped woodlots standing ({ha(shares.result.total.keptM2)} of{' '}
              {ha(shares.result.total.areaM2)}), {bandWord(shares.result.total.band)}.
              The method designs toward 20 to 30 percent. It is a target to
              design toward, not a rule, and no woodlot is refused for being
              outside it.
            </p>
          )}
          {!!shares.result.parcels?.length && (
            <Table
              label="Ground kept in each woodlot"
              nowrap={[0, 1, 2]}
              head={[
                'Woodlot',
                'Kept standing',
                'Share of the woodlot',
                'Against 20 to 30 percent',
                'Consent',
              ]}
              rows={shares.result.parcels.map((e) => [
                label(e.parcel),
                `${ha(e.keptM2)} of ${ha(e.areaM2)}`,
                percent(e.share),
                bandWord(e.band),
                e.consent === 'covered' ? 'reviewed' : 'none recorded',
              ])}
            />
          )}
          <p className="small">
            A spine follows the streams, so it does not fall evenly: a woodlot
            on a stream keeps more than one on a hilltop. A co-op can use this
            table to decide how members share what the corridor costs and
            earns. A share is ground, not timber or value.
            {shares.result.parcelsForStewards
              ? ' You see the co-op total and the woodlots you recorded; stewards see every woodlot.'
              : ''}
          </p>
          <Notes result={shares.result} extra={shares.warnings} />
        </article>
      )}

      {landscape && (
        <article
          className="network-card mt-4"
          aria-label="The plan for the whole landscape"
          data-spine-result="landscape"
          data-status={landscape.result.status}
        >
          <h3>The plan for the whole landscape</h3>
          <p className="muted small">{context(landscape)}</p>
          {landscape.result.summary && (
            <>
              <p>
                {landscape.result.changes?.applied
                  ? `With owners’ changes, a corridor on every ${landscape.result.planLines ? 'line of the plan' : 'reviewed line'} puts`
                  : `A corridor on every ${landscape.result.planLines ? 'line of the plan' : 'reviewed line'} would put`}{' '}
                <strong>{percent(landscape.result.summary.joinedShare)}</strong>{' '}
                of the landscape in corridor joined to the spine (
                {landscape.result.summary.joinedHa.toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                })}{' '}
                of{' '}
                {landscape.result.summary.landscapeHa.toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                })}{' '}
                ha),{' '}
                {landscape.result.summary.inBand === 'inside'
                  ? 'inside'
                  : landscape.result.summary.inBand}{' '}
                the 20 to 30 percent the method aims for across a landscape.
                That is a number for the whole landscape: one woodlot may carry
                far more of it and another none.
              </p>
              <p className="small">
                {landscape.result.summary.branches}{' '}
                {landscape.result.summary.branches === 1 ? 'branch' : 'branches'}
                , draining to{' '}
                {landscape.result.summary.outlets.length === 1
                  ? 'one outlet'
                  : `${landscape.result.summary.outlets.length} separate outlets`}
                .{' '}
                {landscape.result.planLines
                  ? `Drawn on the ${landscape.result.planLines.stored} stream lines of every order stored for the plan, and the reviewed links. `
                  : ''}
                This is what {landscape.result.planLines ? 'those' : 'the reviewed'}{' '}
                lines could carry at the reviewed widths, not what is kept
                today.
              </p>
            </>
          )}
          {!!landscape.result.changes?.applied && landscape.result.summary && (
            <p data-landscape-changes>
              Owners have switched{' '}
              {landscape.result.changes.applied === 1
                ? 'one branch'
                : `${landscape.result.changes.applied} branches`}{' '}
              off on their own land. That takes{' '}
              <strong>
                {landscape.result.summary.removedHa.toFixed(1)} ha
              </strong>{' '}
              of corridor out there and leaves{' '}
              <strong>
                {landscape.result.summary.cutOffHa.toFixed(1)} ha
              </strong>{' '}
              upstream cut off from the spine. The whole plan is{' '}
              {percent(landscape.result.summary.planShare)} of the landscape;
              what stays joined is{' '}
              {percent(landscape.result.summary.joinedShare)}.
            </p>
          )}
          {!!landscape.result.parcels?.length && (
            <Table
              label="What the plan asks of each woodlot"
              nowrap={[0, 1, 2, 3]}
              head={[
                'Woodlot',
                'The plan asks',
                'Share of the woodlot',
                'Its part of the plan',
                'Branches crossing it',
                'Left off by its owner',
              ]}
              rows={landscape.result.parcels.map((e) => [
                label(e.id),
                `${e.planHa.toFixed(1)} of ${e.areaHa.toFixed(1)} ha`,
                percent(e.areaHa > 0 ? e.planHa / e.areaHa : 0),
                percent(e.shareOfPlan),
                String(e.branches.length),
                String(e.changes?.length ?? 0),
              ])}
            />
          )}
          {(landscape.result.parcels ?? [])
            .filter(
              (e) =>
                landscape.ownParcelIds?.includes(e.id) && e.branches.length,
            )
            .map((e) => (
              <div key={e.id} data-node={e.id}>
                <h4>{label(e.id)}: the branches on your land</h4>
                <ul>
                  {e.branches.map((b) => {
                    const off = !!e.changes?.includes(b);
                    return (
                      <li key={b} data-node-branch={b} data-off={off}>
                        {label(b)}:{' '}
                        {off ? 'switched off on your land. ' : 'in the plan. '}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={disabled || changing || running !== null}
                          onClick={() => void change(e.id, b, !off)}
                        >
                          {off ? 'Put it back' : 'Leave it off my land'}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
                {!!e.changes?.length && (
                  <p className="small">
                    With {e.changes.length === 1 ? 'that' : 'those'} off, your
                    woodlot carries {e.corridorHa.toFixed(1)} ha of corridor
                    where the plan asks {e.planHa.toFixed(1)} ha
                    {e.cuts && e.cuts.branches > 0
                      ? `, and ${e.cuts.ha.toFixed(1)} ha in ${e.cuts.branches === 1 ? 'one branch' : `${e.cuts.branches} branches`} upstream ${e.cuts.branches === 1 ? 'is' : 'are'} cut off from the spine because of it`
                      : ', and nothing upstream is cut off by it'}
                    .
                  </p>
                )}
              </div>
            ))}
          {!!landscape.ownParcelIds?.length &&
            !!landscape.result.parcels?.some((e) =>
              landscape.ownParcelIds?.includes(e.id),
            ) && (
              <p className="small" data-node-note>
                You decide about your own land only. Leaving a branch off is
                your position on this plan and is shown to the co-op with what
                it costs the whole. It does not change the reviewed corridor
                layers or any harvest check: those stay as the stewards
                reviewed them.
              </p>
            )}
          {!!landscape.result.changes?.setAside.length && (
            <p className="small" data-node-aside>
              Set aside, because the branch no longer crosses the woodlot:{' '}
              {landscape.result.changes.setAside
                .map((c) => `${label(c.branch)} on ${label(c.parcel)}`)
                .join('; ')}
              .
            </p>
          )}
          {landscape.result.public && (
            <div data-landscape-public>
              <p>
                Of the {landscape.result.public.stored} public parcel outlines
                stored for this landscape, the plan crosses{' '}
                <strong>{landscape.result.public.crossed}</strong> whose owners
                have not joined, carrying{' '}
                {landscape.result.public.planHa.toLocaleString(undefined, {
                  maximumFractionDigits: 0,
                })}{' '}
                ha of it. {landscape.result.public.joined}{' '}
                {landscape.result.public.joined === 1
                  ? 'outline is'
                  : 'outlines are'}{' '}
                covered by a member’s woodlot and counted there
                {landscape.result.public.woodlotPlanHa > 0
                  ? ` (${landscape.result.public.woodlotPlanHa.toLocaleString(undefined, { maximumFractionDigits: 0 })} ha of the plan)`
                  : ''}
                .
              </p>
              {!!landscape.result.public.rows.length && (
                <Table
                  label="Public parcels the plan asks most of"
                  nowrap={[0, 1, 2, 3]}
                  head={[
                    'Public parcel',
                    'Corridor on it',
                    'Share of the parcel',
                    'Its part of the plan',
                  ]}
                  rows={landscape.result.public.rows.map((e) => [
                    `No. ${e.id.replace('public:', '')}`,
                    `${e.planHa.toFixed(1)} of ${e.areaHa.toFixed(1)} ha`,
                    percent(e.shareOfParcel),
                    percent(e.shareOfPlan),
                  ])}
                />
              )}
              <p className="small">
                A public parcel is a shape from the tax map and a number.
                Nothing about its owner is held, and nothing here is agreed by
                them: it shows where the plan would need a neighbour.
                {landscape.result.public.rows.length <
                  landscape.result.public.crossed &&
                !landscape.result.parcelsForStewards
                  ? ` The ${landscape.result.public.rows.length} the plan asks most of are listed.`
                  : ''}
              </p>
            </div>
          )}
          <p className="small">
            The plan comes first and each woodlot’s part of it second. An owner
            decides about their own land only, and what a change costs the
            whole is shown to everyone.
            {landscape.result.parcelsForStewards
              ? ' You see the landscape’s numbers and the woodlots you recorded; stewards see every woodlot.'
              : ''}
          </p>
          <Notes result={landscape.result} extra={landscape.warnings} />
        </article>
      )}

      {loops && (
        <article
          className="network-card mt-4"
          aria-label="Proposed loop"
          data-spine-result="loops"
          data-status={loops.result.status}
        >
          <h3>A loop for the weakest point</h3>
          <p className="muted small">{context(loops)}</p>
          {loops.result.before && loops.result.after && (
            <p>
              {loops.result.proposals?.length ? (
                <>
                  The engine proposes one link,{' '}
                  <strong>{loops.result.proposals[0].lengthM} m</strong> long.
                  With it,{' '}
                  {loops.result.after.singlePointsOfFailure} place(s) are left
                  where one disturbance would part core areas (
                  {loops.result.before.singlePointsOfFailure} now), and{' '}
                  {loops.result.after.robustPairs} of{' '}
                  {loops.result.after.totalPairs} core-area pairs stay linked
                  after any single one ({loops.result.before.robustPairs} now).
                </>
              ) : loops.result.before.singlePointsOfFailure ? (
                <>
                  No link the engine tried removed a weak point (
                  {loops.result.trials} re-test(s) run).
                </>
              ) : (
                <>
                  No single disturbance parts any pair of core areas, so no
                  loop is proposed.
                </>
              )}
            </p>
          )}
          {(loops.result.proposals ?? []).map((p, i) => {
            const c = p.feature.geometry.coordinates;
            const at = (q: number[]) =>
              `${q[1].toFixed(6)}, ${q[0].toFixed(6)}`;
            return (
              <div key={i}>
                <p className="small">
                  From <code>{at(c[0])}</code> to{' '}
                  <code>{at(c[c.length - 1])}</code> (latitude, longitude).{' '}
                  {p.crosses.length
                    ? p.needsConsent.length
                      ? `It crosses ${names(p.needsConsent)} with no reviewed consent: those holders would need to be asked.`
                      : 'It stays on woodlots with reviewed consent.'
                    : 'It crosses no recorded woodlot.'}
                </p>
                <p className="small">
                  To use it: in Draw corridor layers, add a link of kind
                  “planned” between those two points, save, and have another
                  steward review it. Then ask again for the next one. It is a
                  straight line on a map, not a route on the ground: walk it
                  and redraw it first. Nothing is committed by a proposal.
                </p>
              </div>
            );
          })}
          {!!loops.result.unresolved?.length && (
            <ul>
              {loops.result.unresolved.map((u, i) => (
                <li key={i} className="small">
                  Still parting {pairs(u.separates)}:{' '}
                  {/limit of \d+ proposed links? was reached/.test(u.reason)
                    ? 'not tried in this run. Ask again once this link is in the reviewed layers.'
                    : u.reason}
                </li>
              ))}
            </ul>
          )}
          <Notes result={loops.result} extra={loops.warnings} />
        </article>
      )}

      {uncommitted.length > 0 && (
        <details className="mt-4" data-planned-join>
          <summary>Planned join years (projection only)</summary>
          <p className="small">
            A planned year lets the outlook show a woodlot joining later. It is
            an assumption, never consent, and only a future year counts.
          </p>
          {uncommitted.map((p) => (
            <form
              key={p.id}
              className="action-form mt-2"
              onSubmit={(e) => {
                e.preventDefault();
                void saveYear(p.id, Number(years[p.id]));
              }}
            >
              <ControlLabel htmlFor={`${ids.plan}-${p.id}`}>
                {p.name || p.id}
                {p.plannedJoinYear ? ` · planned ${p.plannedJoinYear}` : ''}
              </ControlLabel>
              <Input
                id={`${ids.plan}-${p.id}`}
                type="number"
                inputMode="numeric"
                value={years[p.id] ?? ''}
                placeholder="Year"
                disabled={disabled}
                onChange={(e) =>
                  setYears((y) => ({ ...y, [p.id]: e.target.value }))
                }
              />
              <div className="actions">
                <Button
                  type="submit"
                  variant="outline"
                  disabled={disabled || !years[p.id]}
                >
                  Save planned year
                </Button>
                {p.plannedJoinYear && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    onClick={() => void saveYear(p.id, null)}
                  >
                    Clear
                  </Button>
                )}
              </div>
            </form>
          ))}
        </details>
      )}
    </section>
  );
}
