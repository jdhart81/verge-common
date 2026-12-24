'use client';
// "Plan my land": a field design for the member's own land, one question at a time
// (lib/field-design-flow.mjs, FX1-FX6; server/field-design.mjs, FS1-FS6). The engine's drawing
// is shown as a picture, every figure keeps its label, and nothing is kept until the member
// saves it. The server applies every rule; this only asks.
import { DesignGuide, type GuideStatus } from '@/components/design-guide';
import { documentHref, proExtras } from '@/lib/pro-extras.mjs';
import {
  canChange,
  currentStep,
  shareSteps,
  withChangedOption,
} from '@/lib/plan-share.mjs';
import { WOODS_CHOICE, woodlotOptions } from '@/lib/woodlot-options.mjs';
import { sketchFromLayout } from '@/lib/land-sketch.mjs';
import { coopNetwork } from '@/lib/woodlot-network.mjs';
import { WoodsPicture } from '@/components/woods-picture';
import { LandFromAbove } from '@/components/land-from-above';
import { afterFailure, waitWords } from '@/lib/plan-wait.mjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  LAND_COVER_CHOICES,
  fieldChoiceBlock,
  REGION_CHOICES,
  REGION_NOTE,
  landChoices,
  optionCards,
  planCards,
  savedCards,
} from '@/lib/field-design-flow.mjs';
import {
  readResume,
  resumeKey,
  resumeNote,
} from '@/lib/field-design-resume.mjs';

type Save = (op: string, payload: Record<string, unknown>) => Promise<boolean>;
type Land = {
  id: string;
  name: string;
  ready: boolean;
  drawn: boolean;
  missing: string | null;
  message: string;
  ring: unknown;
};
type Figure = { id: string; text: string; label: string };
type Option = {
  id: string;
  title: string;
  summary: string;
  treeShare: string | null;
  share: number | null;
  layout: unknown;
  frame?: unknown;
  label: string;
  image: string | null;
  exceptions: string[];
};
type Options = {
  areaHa: string;
  place: string[];
  limits: string[];
  options: Option[];
  notOffered: { id: string; reason: string }[];
  jobLayouts: { id: string; label?: string; layout?: unknown }[];
  sketchOnly: boolean;
  note: string;
  placement: unknown;
  limit: number | null;
  areaValue: number | null;
};
type PlanLayout = {
  id: string;
  label: string;
  refused?: boolean;
  reason?: string;
  verdict?: string;
  held?: boolean;
  figures?: Figure[];
  hedges?: number;
  failing?: string[];
};
type Plan = { note: string; engine: string; date: string; layouts: PlanLayout[] };
type Saved = {
  id: string;
  label: string;
  verdict: string;
  date: string;
  landName: string;
  fromNeighbor: boolean;
  proposal: boolean;
  shared: boolean;
  figures: Figure[];
  canAccept: boolean;
  canShare: boolean;
  canRemove: boolean;
};
type Stage =
  | 'land'
  | 'cover'
  | 'region'
  | 'woods'
  | 'building'
  | 'options'
  | 'scoring'
  | 'result';

const POLL_MS = 4000;

type WoodStep = { widthM: number | null; share: number; overlay: unknown };
type WoodOption = {
  id: string;
  title: string;
  summary: string;
  label: string;
  steps: WoodStep[];
  start: number;
};

// Woods: ready corridor sketches from the DFM engine, worked out here in the browser (WO1-WO5).
export function WoodsPlan({
  ring,
  state,
  onKeep,
  busy,
  solo = false,
  keepLabel = 'Keep this sketch',
  wording = (text: string) => text,
  onSketch,
}: {
  ring: unknown;
  state: unknown;
  onKeep: (sketch: Record<string, unknown>) => void;
  busy: boolean;
  // TP4: a visitor with no co-op is not told about a co-op's network.
  solo?: boolean;
  keepLabel?: string;
  // IM6: an invited neighbor is not yet in the co-op, so the words say "this co-op"
  wording?: (text: string) => string;
  // the corridor being shown, so a map already on the page can draw it too
  onSketch?: (corridor: unknown) => void;
}) {
  const made = useMemo(
    () =>
      woodlotOptions(ring, coopNetwork(state)) as {
        areaHa: number;
        options: WoodOption[];
        note: string;
        network: { state: string; share: number; words: string };
      } | null,
    [ring, state],
  );
  const [picked, setPicked] = useState('');
  const [at, setAt] = useState<Record<string, number>>({});
  const shown = made?.options.find((o) => o.id === picked) ?? made?.options[0];
  const overlay = shown?.steps[at[shown.id] ?? shown.start]?.overlay as
    | { collection: GeoJSON.FeatureCollection }
    | undefined;
  const corridor =
    overlay?.collection.features.find((f) => f.properties?.kind === 'corridor')
      ?.geometry ?? null;
  const drawn = corridor ? JSON.stringify(corridor) : '';
  useEffect(() => {
    onSketch?.(drawn ? JSON.parse(drawn) : null);
  }, [drawn, onSketch]);
  if (!made || !made.options.length)
    return (
      <p data-woods="none">
        These woods are too small or too narrow for a corridor sketch.
      </p>
    );
  const option = made.options.find((o) => o.id === picked) ?? made.options[0];
  const index = at[option.id] ?? option.start;
  const step = option.steps[index];
  const percent = `${Math.round(step.share * 1000) / 10}%`;
  return (
    <div data-woods="options">
      <p>
        {Math.round(made.areaHa * 24.7105) / 10} acres of woods ({made.areaHa}{' '}
        hectares). The dark band is where a corridor that grows old could run.
      </p>
      <WoodsPicture
        ring={ring}
        corridor={corridor}
        title={`Your woods, north at the top, with this sketch drawn on them: ${option.title}`}
      />
      {!solo && (
        <p className="notice" data-woods-network={made.network.state}>
          {wording(made.network.words)}
        </p>
      )}
      <LandFromAbove ready={step.overlay} title={option.title} />
      <div className="plan-options">
        {made.options.map((o) => {
          const s = o.steps[at[o.id] ?? o.start];
          return (
            <button
              key={o.id}
              type="button"
              className="plan-option"
              aria-pressed={option.id === o.id}
              onClick={() => setPicked(o.id)}
            >
              <strong>{wording(o.title)}</strong>
              <span className="small">{wording(o.summary)}</span>
              <span className="plan-figure-line">
                {s.widthM === null ? 'On the mapped network' : `${s.widthM} m wide`}
                , {Math.round(s.share * 1000) / 10}% of the woods
                <span className="plan-label">{o.label}</span>
              </span>
            </button>
          );
        })}
      </div>
      {option.steps.length > 1 && (
        <div className="plan-share" data-plan-share>
          <label htmlFor="woods-share-range" className="crew-question">
            How much of your woods for the corridor?
          </label>
          <input
            id="woods-share-range"
            type="range"
            min={0}
            max={option.steps.length - 1}
            step={1}
            value={index}
            aria-valuetext={`${step.widthM} metres wide`}
            onChange={(e) =>
              setAt({ ...at, [option.id]: Number(e.target.value) })
            }
          />
          <p className="small">
            Now: {step.widthM} m wide, {percent} of the woods.
          </p>
        </div>
      )}
      <button
        type="button"
        className="crew-next-button plan-go"
        disabled={busy}
        onClick={() =>
          onKeep({
            kind: 'woods-corridor',
            direction: option.id,
            ...(step.widthM === null ? {} : { widthM: step.widthM }),
            share: step.share,
          })
        }
      >
        {keepLabel}
      </button>
      <p className="small" data-woods-note>
        {made.note}
      </p>
    </div>
  );
}

function Figures({ figures }: { figures: Figure[] }) {
  if (!figures.length) return null;
  return (
    <ul className="plan-figures">
      {figures.map((figure) => (
        <li key={figure.id}>
          <span>{figure.text}</span>
          <span className="plan-label">{figure.label}</span>
        </li>
      ))}
    </ul>
  );
}

export function FieldDesignPanel({
  coopId,
  version,
  state,
  disabled,
  mutate,
  onWorkspace,
  fields,
}: {
  // OT2: whether the planning services for fields and yards are switched on.
  fields: boolean;
  coopId: string;
  version: number;
  state: unknown;
  disabled: boolean;
  mutate: Save;
  onWorkspace: (data: unknown) => void;
}) {
  const lands = landChoices(state) as Land[];
  const saved = savedCards(state) as Saved[];
  // Land already on the corridor is woods, so with one piece of it the sketch opens at once.
  const [only] = useState(() => {
    const woods = new Set(
      (
        (state as { projects?: { id: string; kind: string }[] })?.projects ?? []
      )
        .filter((project) => project.kind === 'woodland')
        .map((project) => project.id),
    );
    const parcel = (
      state as { parcels?: { id: string; projectId: string }[] }
    )?.parcels?.find((item) => item.id === lands[0]?.id);
    return lands.length === 1 &&
      lands[0].drawn &&
      parcel &&
      woods.has(parcel.projectId)
      ? parcel.id
      : '';
  });
  const [stage, setStage] = useState<Stage>(only ? 'woods' : 'land');
  const [parcelId, setParcelId] = useState(only);
  const [landCover, setLandCover] = useState('');
  const [buildId, setBuildId] = useState('');
  const [site, setSite] = useState<{ siteId: string } | null>(null);
  const [picked, setPicked] = useState('');
  const [keptNote, setKeptNote] = useState('');
  const [job, setJob] = useState<{
    jobId: string;
    layoutIds: string[];
    done: number;
    total: number;
    state?: string;
    ahead?: number;
    layoutsAhead?: number;
  } | null>(null);
  const [result, setResult] = useState<unknown>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [resumedPlace, setResumedPlace] = useState<string[]>([]);
  const resumeChecked = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  async function ask(action: string, payload: Record<string, unknown>) {
    const response = await fetch('/api/field-design', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, id: coopId, parcelId, ...payload }),
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const body = (await response.json()) as { error?: string; fieldDesign?: any };
    if (!response.ok)
      throw Object.assign(
        new Error(body.error ?? 'The planning service did not answer.'),
        { status: response.status },
      );
    return body;
  }
  // PX1: what Pro adds to kept plans, from the server. No answer means nothing is shown.
  const [extras, setExtras] = useState(() => proExtras(null));
  const [guideFor, setGuideFor] = useState('');
  useEffect(() => {
    let live = true;
    fetch('/pro/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (live) setExtras(proExtras(body));
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, []);
  // BP5: a refusal with status 402 is the server saying more scored plans are part of Pro.
  const [proOffer, setProOffer] = useState(false);
  const fail = (e: unknown) => {
    if (!alive.current) return;
    setError(e instanceof Error ? e.message : String(e));
    setProOffer((e as { status?: number })?.status === 402);
  };
  // A plan in progress is remembered on this device (lib/field-design-resume.mjs, RS1-RS4).
  const forget = () => {
    try {
      window.localStorage.removeItem(resumeKey(coopId));
    } catch {
      // storage can refuse; there is then nothing to forget
    }
  };
  const restart = () => {
    forget();
    setResumedPlace([]);
    setStage('land');
    setParcelId('');
    setLandCover('');
    setKeptNote('');
    setBuildId('');
    setSite(null);
    setPicked('');
    setJob(null);
    setResult(null);
    setSavedIds([]);
    setError('');
  };

  // On arrival, pick up a plan that was still being worked out. After that, keep the note current.
  useEffect(() => {
    if (!resumeChecked.current) {
      resumeChecked.current = true;
      let raw: string | null = null;
      try {
        raw = window.localStorage.getItem(resumeKey(coopId));
      } catch {
        raw = null;
      }
      const note = readResume(raw, { coopId, lands, now: Date.now() }) as {
        parcelId: string;
        stage: 'building' | 'scoring';
        buildId?: string;
        siteId?: string;
        job?: { jobId: string; layoutIds: string[] };
        place?: string[];
      } | null;
      if (!note) return;
      setParcelId(note.parcelId);
      if (note.stage === 'building' && note.buildId) {
        setBuildId(note.buildId);
        setStage('building');
      } else if (note.job && note.siteId) {
        setSite({ siteId: note.siteId });
        setResumedPlace(note.place ?? []);
        setJob({ ...note.job, done: 0, total: note.job.layoutIds.length });
        setStage('scoring');
      }
      return;
    }
    const note = resumeNote(
      {
        coopId,
        parcelId,
        stage,
        buildId,
        siteId: site?.siteId,
        job,
        place: resumedPlace.length
          ? resumedPlace
          : ((site as { jurisdiction?: { lines?: string[] } } | null)
              ?.jurisdiction?.lines ?? []),
      },
      Date.now(),
    );
    if (!note) {
      forget();
      return;
    }
    try {
      window.localStorage.setItem(resumeKey(coopId), JSON.stringify(note));
    } catch {
      // storage can refuse; the plan then simply is not remembered
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, buildId, job?.jobId]);

  // Building the site: ask again every few seconds until it is done or has failed.
  useEffect(() => {
    if (stage !== 'building' || !buildId) return;
    // One question at a time: an answer can take longer than the wait between questions, and a
    // late second answer must not replace a site the owner has already started changing.
    let asking = false;
    const timer = window.setInterval(async () => {
      if (asking) return;
      asking = true;
      try {
        const { fieldDesign } = await ask('site', { buildId });
        if (!alive.current || fieldDesign.state === 'running') return;
        window.clearInterval(timer);
        if (fieldDesign.state === 'failed') {
          setError(fieldDesign.reason);
          setStage(landCover ? 'region' : 'land');
        } else {
          setSite((now) => now ?? fieldDesign);
          setStage('options');
        }
      } catch (e) {
        window.clearInterval(timer);
        fail(e);
        if (alive.current) setStage(landCover ? 'region' : 'land');
      } finally {
        asking = false;
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, buildId]);

  // Scoring the plan: the same, then fetch the checked result. A question that fails is asked
  // again (PW4): one dropped answer must not cost the member a plan that is still being made.
  useEffect(() => {
    if (stage !== 'scoring' || !job) return;
    let asking = false;
    let failures = 0;
    const timer = window.setInterval(async () => {
      if (asking) return;
      asking = true;
      try {
        const { fieldDesign: status } = await ask('status', {
          jobId: job.jobId,
        });
        failures = 0;
        if (!alive.current) return;
        setJob({
          ...job,
          done: status.done,
          total: status.total,
          state: status.state,
          ahead: status.ahead,
          layoutsAhead: status.layoutsAhead,
        });
        if (!status.finished) return;
        window.clearInterval(timer);
        const { fieldDesign } = await ask('result', {
          jobId: job.jobId,
          layoutIds: job.layoutIds,
        });
        if (!alive.current) return;
        setResult(fieldDesign);
        setStage('result');
      } catch (e) {
        failures += 1;
        const { giveUp } = afterFailure(
          failures,
          (e as { status?: number }).status,
        );
        if (!giveUp) return;
        window.clearInterval(timer);
        fail(e);
        // a plan picked up after leaving the page has no layouts to go back to
        if (alive.current) setStage(resumedPlace.length || !picked ? 'land' : 'options');
      } finally {
        asking = false;
      }
    }, POLL_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, job?.jobId]);

  const land = lands.find((item) => item.id === parcelId);
  const cards = site ? (optionCards(site) as Options) : null;
  const plan = result ? (planCards(result) as Plan) : null;

  async function start(region: string) {
    setError('');
    setBusy(true);
    try {
      const { fieldDesign } = await ask('start', { landCover, region });
      setBuildId(fieldDesign.buildId);
      setStage('building');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function score() {
    const layout = cards?.jobLayouts.find((item) => item.id === picked);
    if (!site || !layout) return;
    setError('');
    setBusy(true);
    try {
      const { fieldDesign } = await ask('plan', {
        siteId: site.siteId,
        layouts: [layout],
      });
      setJob({
        jobId: fieldDesign.jobId,
        layoutIds: fieldDesign.layoutIds,
        done: fieldDesign.done ?? 0,
        total: fieldDesign.total ?? 1,
      });
      setStage('scoring');
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  // SK1-SK5: keep an unscored design with the land so its owner can share it with the co-op.
  async function keepSketch(sketch: Record<string, unknown> | null) {
    if (!sketch) return;
    setError('');
    setBusy(true);
    try {
      const ok = await mutate('save_land_sketch', { parcelId, ...sketch });
      if (ok && alive.current)
        setKeptNote(
          'Kept with your land. Find it under your saved plans, where you can share it with your co-op.',
        );
    } finally {
      if (alive.current) setBusy(false);
    }
  }
  // PE1: ask the engine for the changed layout and show what it answers.
  async function change(optionId: string, layout: unknown) {
    if (!site) return;
    setError('');
    setBusy(true);
    try {
      const { fieldDesign } = await ask('preview', {
        siteId: site.siteId,
        layout,
      });
      setSite(
        (now) =>
          withChangedOption(now, optionId, layout, fieldDesign) as typeof now,
      );
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }
  async function keep(layoutId: string) {
    if (!job) return;
    setError('');
    setBusy(true);
    try {
      const workspace = await ask('save', {
        version,
        jobId: job.jobId,
        layoutIds: job.layoutIds,
        layoutId,
        requestId: crypto.randomUUID(),
      });
      setSavedIds([...savedIds, layoutId]);
      forget();
      onWorkspace(workspace);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="crew" aria-label="Plan my land" data-field-design={stage}>
      <header className="crew-head">
        <div>{land && <h3>{land.name}</h3>}</div>
        {stage !== 'land' && (
          <button type="button" className="crew-link" onClick={restart}>
            Start over
          </button>
        )}
      </header>
      {error && (
        <p className="notice" role="alert">
          {error}
        </p>
      )}
      {error && proOffer && (
        <form method="post" action="/billing/checkout" data-pro-offer>
          <Button type="submit">See Design and Manage Pro</Button>
          <p className="small">
            Payment is taken by Stripe on Stripe’s own pages. VergeCommon
            never sees your card.
          </p>
        </form>
      )}

      {stage === 'land' && (
        <section className="crew-ask">
          <h4 className="crew-question">Which land?</h4>
          {!lands.length && (
            <p>
              Add your land first, under Parcels. A plan is drawn for land you
              recorded yourself.
            </p>
          )}
          <div className="crew-cards">
            {lands.map((item) => (
              <article className="crew-card" key={item.id} data-land={item.id}>
                <h5>{item.name}</h5>
                {item.drawn ? (
                  <Button
                    type="button"
                    disabled={disabled}
                    onClick={() => {
                      setParcelId(item.id);
                      setStage('cover');
                    }}
                  >
                    Plan this land
                  </Button>
                ) : (
                  <p className="small">{item.message}</p>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {stage === 'cover' && (
        <fieldset className="crew-ask">
          <legend className="crew-question">What is it today?</legend>
          <div className="plan-choices">
            <button
              type="button"
              className="plan-choice"
              onClick={() => setStage('woods')}
            >
              <strong>{WOODS_CHOICE.label}</strong>
              <span className="small">{WOODS_CHOICE.hint}</span>
            </button>
            {LAND_COVER_CHOICES.map((choice) => (
              <button
                key={choice.id}
                type="button"
                className="plan-choice"
                disabled={!!fieldChoiceBlock(land, fields)}
                onClick={() => {
                  setLandCover(choice.id);
                  setStage('region');
                }}
              >
                <strong>{choice.label}</strong>
                <span className="small">{choice.hint}</span>
              </button>
            ))}
          </div>
          {fieldChoiceBlock(land, fields) && (
            <p className="small" data-fields-blocked>
              {fieldChoiceBlock(land, fields)}
            </p>
          )}
        </fieldset>
      )}

      {stage === 'woods' && (
        <WoodsPlan
          ring={land?.ring ?? null}
          state={state}
          busy={busy || disabled}
          onKeep={(sketch) => void keepSketch(sketch)}
        />
      )}
      {keptNote && (
        <p className="notice" data-kept-sketch>
          {keptNote}
        </p>
      )}

      {stage === 'region' && (
        <fieldset className="crew-ask">
          <legend className="crew-question">Where is it?</legend>
          <p className="small">
            This picks the trees and shrubs that belong there. Elevation,
            climate and soil for your outline then come from public United
            States services.
          </p>
          <div className="crew-chips">
            {REGION_CHOICES.map((choice) => (
              <button
                key={choice.id}
                type="button"
                className="crew-chip"
                disabled={busy || disabled}
                onClick={() => void start(choice.id)}
              >
                {choice.label}
              </button>
            ))}
          </div>
          <p className="small" data-region-note>
            {REGION_NOTE}
          </p>
        </fieldset>
      )}

      {stage === 'building' && (
        <section className="crew-ask" aria-live="polite">
          <h4 className="crew-question">Reading your land</h4>
          <p>
            Slope, climate and soil are being gathered. This takes a minute or
            two. You can stay here or come back.
          </p>
          <div className="plan-progress" data-busy="yes">
            <span />
          </div>
        </section>
      )}

      {stage === 'options' && cards && (
        <>
          <p>
            {cards.sketchOnly
              ? `${cards.areaHa} hectares. Here is where a native hedge would go.`
              : `${cards.areaHa} hectares. Here are the layouts that fit. Pick one to see what it would do over 40 years.`}
          </p>
          {cards.options.length > 0 && (
            <LandFromAbove
              placement={cards.placement}
              frame={
                (cards.options.find((o) => o.id === picked) ?? cards.options[0])
                  .frame
              }
              title={
                (cards.options.find((o) => o.id === picked) ?? cards.options[0])
                  .title
              }
            />
          )}
          <div className="plan-options">
            {cards.options.map((option) => (
              <button
                key={option.id}
                type="button"
                className="plan-option"
                aria-pressed={!cards.sketchOnly && picked === option.id}
                disabled={cards.sketchOnly}
                onClick={() => setPicked(option.id)}
              >
                {option.image && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={option.image} alt={`Drawing of ${option.title}`} />
                )}
                <strong>{option.title}</strong>
                <span className="small">{option.summary}</span>
                {option.treeShare && (
                  <span className="plan-figure-line">
                    Trees and shrubs on {option.treeShare} of the land
                    <span className="plan-label">{option.label}</span>
                  </span>
                )}
              </button>
            ))}
          </div>
          {(() => {
            const option = cards.options.find((o) => o.id === picked);
            if (!option || cards.sketchOnly || cards.limit === null) return null;
            const steps = shareSteps(option, {
              areaHa: cards.areaValue,
              limit: cards.limit,
            }) as { share: number; layout: unknown; detail: string }[];
            if (!canChange(steps)) return null;
            const at = currentStep(steps, option) as number;
            return (
              <div className="plan-share" data-plan-share>
                <label htmlFor="plan-share-range" className="crew-question">
                  How much of this land for trees and shrubs?
                </label>
                <input
                  id="plan-share-range"
                  type="range"
                  min={0}
                  max={steps.length - 1}
                  step={1}
                  value={at}
                  disabled={busy || disabled}
                  aria-valuetext={steps[at].detail}
                  onChange={(e) =>
                    void change(option.id, steps[Number(e.target.value)].layout)
                  }
                />
                <p className="small">
                  Now: {steps[at].detail}
                  {option.treeShare ? `, ${option.treeShare} of the land` : ''}.
                  Slide for less or more, up to this land’s limit of{' '}
                  {Math.round(cards.limit * 100)}%.
                </p>
              </div>
            );
          })()}
          {cards.notOffered.map((item) => (
            <p className="small" key={item.id}>
              Not offered here: {item.reason}
            </p>
          ))}
          {(() => {
            const option =
              cards.options.find((o) => o.id === picked) ??
              (cards.sketchOnly ? cards.options[0] : undefined);
            const sketch = option
              ? (sketchFromLayout(option.layout, option.share) as Record<
                  string,
                  unknown
                > | null)
              : null;
            return sketch ? (
              <button
                type="button"
                className="crew-link"
                data-keep-sketch
                disabled={busy || disabled}
                onClick={() => void keepSketch(sketch)}
              >
                Keep this as a sketch to share with my co-op
              </button>
            ) : null;
          })()}
          {cards.sketchOnly ? (
            <p data-sketch-note>{cards.note}</p>
          ) : (
            <button
              type="button"
              className="crew-next-button plan-go"
              disabled={!picked || busy || disabled}
              onClick={() => void score()}
            >
              {picked ? 'Work out this plan' : 'Pick a layout'}
            </button>
          )}
          {cards.place.map((line) => (
            <p className="small" key={line}>
              {line}
            </p>
          ))}
        </>
      )}

      {stage === 'scoring' && job && (
        <section className="crew-ask" aria-live="polite">
          <h4 className="crew-question">{waitWords(job).heading}</h4>
          <p>{waitWords(job).text}</p>
          <div
            className="plan-progress"
            data-busy="yes"
            data-waiting={waitWords(job).waiting ? 'yes' : undefined}
          >
            <span />
          </div>
          <p className="small">{waitWords(job).progress}</p>
        </section>
      )}

      {stage === 'result' && plan && (
        <>
          <div className="crew-cards">
            {plan.layouts.map((layout) =>
              layout.refused ? (
                <article className="crew-card" key={layout.id}>
                  <h5>{layout.label}</h5>
                  <p>This layout did not come back: {layout.reason}</p>
                </article>
              ) : (
                <article
                  className="crew-card"
                  key={layout.id}
                  data-plan-layout={layout.id}
                >
                  <h5>{layout.label}</h5>
                  {cards?.options.find((o) => o.id === layout.id)?.image && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      className="plan-drawing"
                      src={
                        cards.options.find((o) => o.id === layout.id)?.image ??
                        ''
                      }
                      alt={`Drawing of ${layout.label}`}
                    />
                  )}
                  <p className="plan-verdict" data-held={layout.held ? 'yes' : 'no'}>
                    {layout.verdict}
                  </p>
                  {(layout.failing ?? []).map((line) => (
                    <p className="small" key={line}>
                      Did not hold: {line}
                    </p>
                  ))}
                  <Figures figures={layout.figures ?? []} />
                  {savedIds.includes(layout.id) ? (
                    <p className="small">Kept with your land.</p>
                  ) : (
                    <Button
                      type="button"
                      disabled={busy || disabled}
                      onClick={() => void keep(layout.id)}
                    >
                      Keep this plan
                    </Button>
                  )}
                </article>
              ),
            )}
          </div>
          <p className="small">{plan.note}</p>
          <p className="small">
            {plan.engine} · {plan.date}
          </p>
          {(resumedPlace.length ? resumedPlace : (cards?.place ?? [])).map((line) => (
            <p className="small" key={line}>
              {line}
            </p>
          ))}
        </>
      )}

      {saved.length > 0 && (
        <section className="crew-open" aria-label="Plans kept">
          <h4>Plans kept</h4>
          <div className="crew-cards">
            {saved.map((design) => (
              <article
                className="crew-card"
                key={design.id}
                data-saved-design={design.id}
              >
                <h5>{design.label}</h5>
                <p className="small">
                  {design.fromNeighbor
                    ? 'Shared by a neighbor'
                    : design.landName}
                  {design.date && ` · ${design.date}`}
                  {design.proposal && ' · proposal, waiting for the landowner'}
                  {design.shared && !design.fromNeighbor && ' · shared with the co-op'}
                </p>
                <p className="plan-verdict">{design.verdict}</p>
                <Figures figures={design.figures} />
                <div className="crew-chips">
                  {design.canAccept && (
                    <Button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        void mutate('accept_field_design', { id: design.id })
                      }
                    >
                      Accept for my land
                    </Button>
                  )}
                  {design.canShare && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={disabled}
                      onClick={() =>
                        void mutate('share_field_design', {
                          id: design.id,
                          shared: !design.shared,
                        })
                      }
                    >
                      {design.shared
                        ? 'Stop sharing'
                        : 'Share the figures with my co-op'}
                    </Button>
                  )}
                  {extras.documents && (
                    <a
                      className="crew-link"
                      href={documentHref(coopId, design.id)}
                      target="_blank"
                      rel="noopener"
                      data-plan-document
                    >
                      Open as a document
                    </a>
                  )}
                  {extras.guide && (
                    <button
                      type="button"
                      className="crew-link"
                      onClick={() =>
                        setGuideFor(guideFor === design.id ? '' : design.id)
                      }
                    >
                      {guideFor === design.id
                        ? 'Close the AI guide'
                        : 'Ask the AI guide'}
                    </button>
                  )}
                  {design.canRemove && (
                    <button
                      type="button"
                      className="crew-link"
                      disabled={disabled}
                      onClick={() =>
                        void mutate('remove_field_design', { id: design.id })
                      }
                    >
                      Remove
                    </button>
                  )}
                </div>
                {extras.guide && guideFor === design.id && (
                  <DesignGuide
                    coopId={coopId}
                    designId={design.id}
                    status={extras.guide as GuideStatus}
                  />
                )}
              </article>
            ))}
          </div>
          {extras.offer && (
            <form method="post" action="/billing/checkout" data-pro-extras-offer>
              <p className="small">{extras.offer}</p>
              <Button type="submit" variant="outline">
                See Design and Manage Pro
              </Button>
            </form>
          )}
        </section>
      )}
    </section>
  );
}
