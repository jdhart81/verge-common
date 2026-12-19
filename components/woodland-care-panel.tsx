'use client';
// Old-growth care for each woodlot the viewer may see (lib/woodland-care.mjs, OG1-OG6): the
// agreed care from the decision tree, a forester's confirmation, field checks and what
// protects the land, shown as one ladder. The server applies every rule; this only asks.
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ControlLabel } from '@/components/ui/label';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import {
  CARE_ALWAYS,
  CARE_PATHS,
  CARE_QUESTIONS,
  CARE_TREE_SOURCES,
  CARE_TREE_STATUS,
  CARE_TREE_VERSION,
  CHECK_INTERVAL_YEARS,
  PROTECTION_KINDS,
  PROTECTION_TERMS,
  careDecision,
  careLadder,
} from '@/lib/woodland-care.mjs';

type Save = (op: string, payload: Record<string, unknown>) => Promise<boolean>;
type Answers = Record<string, string>;
export type CareParcel = {
  id: string;
  projectId: string;
  name?: string;
  status: string;
  /** Set by memberView: the viewer recorded this woodlot. */
  mine?: boolean;
  care?: {
    answers: Answers;
    path: string;
    treeVersion: string;
    note?: string;
    forester?: {
      name: string;
      credential?: string;
      visitDate: string;
      decision: 'confirmed' | 'changes-needed';
      source: string;
      note?: string;
    };
    checks?: { date: string; crownTreesStanding: boolean; note?: string }[];
  };
  protection?: {
    kind: string;
    holder: string;
    source: string;
    term?: { permanent?: boolean; years?: number; startYear?: number };
  };
};

const STEPS: [string, string][] = [
  ['joined', 'Owner joined'],
  ['agreed', 'Care agreed'],
  ['confirmed', 'Forester confirmed'],
  ['checked', 'Checked on the ground'],
  ['protected', 'Protected'],
];
const today = () => new Date().toISOString().slice(0, 10);
const paths = CARE_PATHS as Record<string, string>;
const kinds = PROTECTION_KINDS as Record<string, string>;

function Woodlot({
  parcel,
  joined,
  steward,
  disabled,
  run,
  mutate,
}: {
  parcel: CareParcel;
  joined: boolean;
  steward: boolean;
  disabled: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  mutate: Save;
}) {
  const id = useId();
  const own = parcel.mine === true;
  const care = parcel.care;
  const [answers, setAnswers] = useState<Answers>(care?.answers ?? {});
  const [careNote, setCareNote] = useState(care?.note ?? '');
  const [forester, setForester] = useState({
    name: '',
    credential: '',
    visitDate: today(),
    decision: 'confirmed',
    source: '',
    note: '',
  });
  const [check, setCheck] = useState({
    date: today(),
    standing: 'yes',
    note: '',
  });
  const [protection, setProtection] = useState({
    kind: parcel.protection?.kind ?? 'easement',
    holder: parcel.protection?.holder ?? '',
    source: parcel.protection?.source ?? '',
    term: parcel.protection?.term
      ? parcel.protection.term.permanent
        ? 'permanent'
        : 'years'
      : 'unrecorded',
    termYears: String(parcel.protection?.term?.years ?? ''),
    startYear: String(
      parcel.protection?.term?.startYear ?? new Date().getUTCFullYear(),
    ),
  });
  const ladder = careLadder(parcel, { joined });
  const complete = CARE_QUESTIONS.every((q) => answers[q.key]);
  const preview = complete ? careDecision(answers) : null;
  const canEdit = own || steward;
  return (
    <li data-woodlot-care={parcel.id} data-next={ladder.next ?? 'done'}>
      <strong>{parcel.name || 'Unnamed woodlot'}</strong>
      <ol
        className="corridor-progress-steps"
        aria-label="Old-growth care ladder"
      >
        {STEPS.map(([key, label]) => {
          const done = (ladder.steps as Record<string, boolean>)[key];
          const next = ladder.next === key;
          return (
            <li key={key} data-state={done ? 'done' : next ? 'next' : 'later'}>
              <strong>
                {label}
                <span className="corridor-progress-state">
                  {done ? ' · done' : next ? ' · next' : ''}
                </span>
              </strong>
              <span>
                {key === 'joined' &&
                  (done
                    ? 'The owner’s consent is reviewed.'
                    : 'The owner records consent for this woodlot under Parcels.')}
                {key === 'agreed' &&
                  (care
                    ? `${paths[care.path] ?? care.path}.${ladder.treeCurrent ? '' : ' The questions have changed since: answer them again.'}`
                    : 'Answer seven questions about this stretch to agree its care.')}
                {key === 'confirmed' &&
                  (care?.forester
                    ? `${care.forester.name}, visit ${care.forester.visitDate}: ${care.forester.decision === 'confirmed' ? 'confirmed' : 'asked for changes'}. Source: ${care.forester.source}.`
                    : 'A forester walks the stretch and confirms the care fits the ground. Another steward records it.')}
                {key === 'checked' &&
                  (ladder.lastCheck
                    ? `Last check ${ladder.lastCheck}: crown trees ${ladder.crownTreesStanding ? 'standing' : 'NOT all standing'}.${ladder.checkDue ? ` Due again (every ${CHECK_INTERVAL_YEARS} years).` : ''}`
                    : `Walk it and record what you see, at least every ${CHECK_INTERVAL_YEARS} years and after any work.`)}
                {key === 'protected' &&
                  (parcel.protection
                    ? `${kinds[parcel.protection.kind] ?? parcel.protection.kind}, held by ${parcel.protection.holder}. ${ladder.protectionTerm === 'permanent' ? 'For good.' : ladder.protectionTerm === 'running' ? `Until ${ladder.protectionEndsYear}.` : ladder.protectionTerm === 'ended' ? `Its term ended in ${ladder.protectionEndsYear}: record what protects it now.` : 'How long it lasts is not recorded.'} Source: ${parcel.protection.source}.`
                    : 'Record an easement, covenant, land trust or Reserve Forestland enrollment, and how long it lasts. That is what makes the care last.')}
              </span>
            </li>
          );
        })}
      </ol>
      {canEdit && (
        <details>
          <summary>
            {care
              ? 'Change the agreed care'
              : 'Agree the care for this woodlot'}
          </summary>
          <form
            className="action-form mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() =>
                mutate('record_woodlot_care', {
                  parcelId: parcel.id,
                  answers,
                  note: careNote,
                }),
              );
            }}
          >
            <p className="small">{CARE_TREE_STATUS}</p>
            {CARE_QUESTIONS.map((q) => (
              <div key={q.key}>
                <ControlLabel htmlFor={`${id}-${q.key}`}>
                  {q.question}
                </ControlLabel>
                <NativeSelect
                  className="w-full"
                  id={`${id}-${q.key}`}
                  value={answers[q.key] ?? ''}
                  onChange={(e) =>
                    setAnswers((a) => ({ ...a, [q.key]: e.target.value }))
                  }
                  required
                >
                  <NativeSelectOption value="">Choose</NativeSelectOption>
                  {q.options.map(([value, label]) => (
                    <NativeSelectOption key={value} value={value}>
                      {label}
                    </NativeSelectOption>
                  ))}
                </NativeSelect>
              </div>
            ))}
            {preview && (
              <div
                className="notice"
                data-care-path={preview.path}
                aria-live="polite"
              >
                <strong>{preview.title}</strong>
                <ul>
                  {preview.reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                  {preview.actions.map((a) => (
                    <li key={a.text}>
                      {a.text}
                      {a.intensity
                        ? ` (recorded in a plan as ${a.intensity})`
                        : ''}
                    </li>
                  ))}
                  {CARE_ALWAYS.map((a) => (
                    <li key={a}>{a}</li>
                  ))}
                </ul>
                {preview.foresterAdvised && (
                  <p className="small">
                    Have a forester look before any work starts.
                  </p>
                )}
              </div>
            )}
            <ControlLabel htmlFor={`${id}-care-note`}>
              Note (optional)
            </ControlLabel>
            <Textarea
              id={`${id}-care-note`}
              maxLength={1000}
              value={careNote}
              onChange={(e) => setCareNote(e.target.value)}
            />
            <Button type="submit" disabled={disabled || !complete}>
              {care ? 'Save the new care' : 'Agree this care'}
            </Button>
            {care?.forester && (
              <p className="small">
                Saving new answers removes the forester’s confirmation of the
                old ones.
              </p>
            )}
            <p className="small">
              Questions version {CARE_TREE_VERSION}. Based on:{' '}
              {CARE_TREE_SOURCES.join('; ')}.
            </p>
          </form>
        </details>
      )}
      {steward && !own && care && (
        <details>
          <summary>Record a forester’s confirmation</summary>
          <form
            className="action-form mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() =>
                mutate('confirm_woodlot_care', {
                  parcelId: parcel.id,
                  ...forester,
                }),
              );
            }}
          >
            <p className="small">
              Recorded as stated. VergeCommon does not verify a licence or a
              visit; keep the forester’s letter or plan.
            </p>
            <ControlLabel htmlFor={`${id}-f-name`}>
              Forester’s name
            </ControlLabel>
            <Input
              id={`${id}-f-name`}
              maxLength={160}
              required
              value={forester.name}
              onChange={(e) =>
                setForester((f) => ({ ...f, name: e.target.value }))
              }
            />
            <ControlLabel htmlFor={`${id}-f-cred`}>
              Credential (optional)
            </ControlLabel>
            <Input
              id={`${id}-f-cred`}
              maxLength={160}
              value={forester.credential}
              onChange={(e) =>
                setForester((f) => ({ ...f, credential: e.target.value }))
              }
            />
            <ControlLabel htmlFor={`${id}-f-date`}>
              Date of the visit
            </ControlLabel>
            <Input
              id={`${id}-f-date`}
              type="date"
              required
              max={today()}
              value={forester.visitDate}
              onChange={(e) =>
                setForester((f) => ({ ...f, visitDate: e.target.value }))
              }
            />
            <ControlLabel htmlFor={`${id}-f-decision`}>
              What the forester found
            </ControlLabel>
            <NativeSelect
              className="w-full"
              id={`${id}-f-decision`}
              value={forester.decision}
              onChange={(e) =>
                setForester((f) => ({ ...f, decision: e.target.value }))
              }
            >
              <NativeSelectOption value="confirmed">
                The agreed care fits the ground
              </NativeSelectOption>
              <NativeSelectOption value="changes-needed">
                Changes are needed
              </NativeSelectOption>
            </NativeSelect>
            <ControlLabel htmlFor={`${id}-f-source`}>
              Source (letter, plan or report)
            </ControlLabel>
            <Input
              id={`${id}-f-source`}
              maxLength={300}
              required
              value={forester.source}
              onChange={(e) =>
                setForester((f) => ({ ...f, source: e.target.value }))
              }
            />
            <ControlLabel htmlFor={`${id}-f-note`}>
              Note (optional)
            </ControlLabel>
            <Textarea
              id={`${id}-f-note`}
              maxLength={1000}
              value={forester.note}
              onChange={(e) =>
                setForester((f) => ({ ...f, note: e.target.value }))
              }
            />
            <Button type="submit" variant="outline" disabled={disabled}>
              Record the confirmation
            </Button>
          </form>
        </details>
      )}
      {own && care && !care.forester && (
        <p className="small">
          A steward other than you records the forester’s confirmation for your
          woodlot.
        </p>
      )}
      {canEdit && care && (
        <details>
          <summary>Record a check on the ground</summary>
          <form
            className="action-form mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() =>
                mutate('record_woodlot_check', {
                  parcelId: parcel.id,
                  date: check.date,
                  crownTreesStanding: check.standing === 'yes',
                  note: check.note,
                }),
              );
            }}
          >
            <ControlLabel htmlFor={`${id}-c-date`}>
              Date you walked it
            </ControlLabel>
            <Input
              id={`${id}-c-date`}
              type="date"
              required
              max={today()}
              value={check.date}
              onChange={(e) =>
                setCheck((c) => ({ ...c, date: e.target.value }))
              }
            />
            <ControlLabel htmlFor={`${id}-c-standing`}>
              Are the crown trees still standing?
            </ControlLabel>
            <NativeSelect
              className="w-full"
              id={`${id}-c-standing`}
              value={check.standing}
              onChange={(e) =>
                setCheck((c) => ({ ...c, standing: e.target.value }))
              }
            >
              <NativeSelectOption value="yes">Yes</NativeSelectOption>
              <NativeSelectOption value="no">
                No: some were cut or came down
              </NativeSelectOption>
            </NativeSelect>
            <ControlLabel htmlFor={`${id}-c-note`}>
              What you saw (optional)
            </ControlLabel>
            <Textarea
              id={`${id}-c-note`}
              maxLength={1000}
              value={check.note}
              onChange={(e) =>
                setCheck((c) => ({ ...c, note: e.target.value }))
              }
            />
            <Button type="submit" variant="outline" disabled={disabled}>
              Record the check
            </Button>
          </form>
        </details>
      )}
      {canEdit && (
        <details>
          <summary>
            {parcel.protection
              ? 'Change what protects it'
              : 'Record what protects it'}
          </summary>
          <form
            className="action-form mt-4"
            onSubmit={(e) => {
              e.preventDefault();
              void run(() =>
                mutate('set_woodlot_protection', {
                  parcelId: parcel.id,
                  kind: protection.kind,
                  holder: protection.holder,
                  source: protection.source,
                  term: protection.term,
                  ...(protection.term === 'years'
                    ? {
                        termYears: Number(protection.termYears),
                        startYear: Number(protection.startYear),
                      }
                    : {}),
                }),
              );
            }}
          >
            <p className="small">
              Recorded as you state it. VergeCommon does not verify it and it is
              not legal advice. Reserve Forestland has its own eligibility
              rules; ask your county forester.
            </p>
            <ControlLabel htmlFor={`${id}-p-kind`}>Kind</ControlLabel>
            <NativeSelect
              className="w-full"
              id={`${id}-p-kind`}
              value={protection.kind}
              onChange={(e) =>
                setProtection((p) => ({ ...p, kind: e.target.value }))
              }
            >
              {Object.entries(kinds).map(([value, label]) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <ControlLabel htmlFor={`${id}-p-holder`}>Who holds it</ControlLabel>
            <Input
              id={`${id}-p-holder`}
              maxLength={160}
              required
              value={protection.holder}
              onChange={(e) =>
                setProtection((p) => ({ ...p, holder: e.target.value }))
              }
            />
            <ControlLabel htmlFor={`${id}-p-source`}>
              Source (deed, enrollment or agreement)
            </ControlLabel>
            <Input
              id={`${id}-p-source`}
              maxLength={300}
              required
              value={protection.source}
              onChange={(e) =>
                setProtection((p) => ({ ...p, source: e.target.value }))
              }
            />
            <ControlLabel htmlFor={`${id}-p-term`}>
              How long it lasts
            </ControlLabel>
            <NativeSelect
              className="w-full"
              id={`${id}-p-term`}
              value={protection.term}
              onChange={(e) =>
                setProtection((p) => ({ ...p, term: e.target.value }))
              }
            >
              {Object.entries(PROTECTION_TERMS).map(([value, label]) => (
                <NativeSelectOption key={value} value={value}>
                  {label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
            {protection.term === 'years' && (
              <>
                <ControlLabel htmlFor={`${id}-p-years`}>
                  Number of years
                </ControlLabel>
                <Input
                  id={`${id}-p-years`}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={1000}
                  required
                  value={protection.termYears}
                  onChange={(e) =>
                    setProtection((p) => ({ ...p, termYears: e.target.value }))
                  }
                />
                <ControlLabel htmlFor={`${id}-p-start`}>
                  Year it started
                </ControlLabel>
                <Input
                  id={`${id}-p-start`}
                  type="number"
                  inputMode="numeric"
                  min={1800}
                  max={new Date().getUTCFullYear()}
                  required
                  value={protection.startYear}
                  onChange={(e) =>
                    setProtection((p) => ({ ...p, startYear: e.target.value }))
                  }
                />
              </>
            )}
            <div className="actions">
              <Button type="submit" variant="outline" disabled={disabled}>
                Save
              </Button>
              {parcel.protection && (
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled}
                  onClick={() =>
                    run(() =>
                      mutate('set_woodlot_protection', {
                        parcelId: parcel.id,
                        kind: 'none',
                      }),
                    )
                  }
                >
                  Remove
                </Button>
              )}
            </div>
          </form>
        </details>
      )}
    </li>
  );
}

export function WoodlandCarePanel({
  parcels,
  joinedIds,
  steward,
  disabled,
  run,
  mutate,
}: {
  parcels: CareParcel[];
  joinedIds: Set<string>;
  steward: boolean;
  disabled: boolean;
  run: (fn: () => Promise<unknown>) => Promise<void>;
  mutate: Save;
}) {
  if (!parcels.length) return null;
  return (
    <section
      className="corridor-progress"
      aria-label="Old-growth care"
      data-woodland-care
    >
      <h3>Old-growth care</h3>
      <p className="small">
        A corridor grows back into old growth one woodlot at a time. For each
        woodlot: agree its care, have a forester confirm it, check it on the
        ground, and record what protects it and for how long.
        {!steward && ' You see your own woodlots only.'}
      </p>
      <ul className="corridor-progress-rows">
        {parcels.map((parcel) => (
          <Woodlot
            key={
              parcel.id +
              (parcel.care?.treeVersion ?? '') +
              (parcel.care?.path ?? '')
            }
            parcel={parcel}
            joined={joinedIds.has(parcel.id)}
            steward={steward}
            disabled={disabled}
            run={run}
            mutate={mutate}
          />
        ))}
      </ul>
    </section>
  );
}
