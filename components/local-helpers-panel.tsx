'use client';
// "Make it last": the crew of local people and organizations that make a plan hold
// (lib/local-helpers.mjs, LH1-LH6). Everything shown comes from helpersScreen
// (lib/local-helpers-view.mjs, MS1-MS7). The server applies every rule; this only asks.
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ControlLabel } from '@/components/ui/label';
import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select';
import { helpersScreen } from '@/lib/local-helpers-view.mjs';

type Save = (op: string, payload: Record<string, unknown>) => Promise<boolean>;
type Link = { kind: string; label: string; href: string };
type Helper = {
  id: string;
  name: string;
  kind: string;
  kindLabel: string;
  about?: string;
  serves?: string;
  sourceUrl: string;
  sourceHost: string;
  contact: Link[];
  canReview?: boolean;
  mine?: boolean;
};
type Request = {
  id: string;
  status: string;
  statusLabel: string;
  about: string;
  helperName: string;
  kindLabel: string;
  parcelName: string;
  contact: Link[];
};
type Seat = {
  kind: string;
  label: string;
  reason: string;
  filled: boolean;
  count: number;
  badge: string;
  caption: string;
};
type Group = { kind: string; label: string; helpers: Helper[] };
type Screen = {
  notice: string;
  crew: Seat[];
  seatsFilled: number;
  seatsTotal: number;
  nextStep: {
    action: 'fill' | 'ask';
    kind: string;
    title: string;
    detail: string;
    button: string;
  } | null;
  others: Group[];
  groups: Group[];
  waiting: Helper[];
  requests: Request[];
  myParcels: { id: string; name: string }[];
  statuses: { status: string; label: string }[];
  kinds: { kind: string; label: string }[];
};

function Plus() {
  return (
    <svg
      aria-hidden="true"
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

function Contact({ links }: { links: Link[] }) {
  if (!links.length) return null;
  return (
    <p className="crew-contact">
      {links.map((link) => (
        <a
          key={link.href}
          href={link.href}
          {...(link.kind === 'website'
            ? { target: '_blank', rel: 'noopener noreferrer' }
            : {})}
        >
          {link.kind === 'phone'
            ? 'Call'
            : link.kind === 'email'
              ? 'Email'
              : link.label}
        </a>
      ))}
    </p>
  );
}

function HelperCard({
  helper,
  parcels,
  steward,
  disabled,
  mutate,
}: {
  helper: Helper;
  parcels: Screen['myParcels'];
  steward: boolean;
  disabled: boolean;
  mutate: Save;
}) {
  const id = useId();
  const [parcelId, setParcelId] = useState('');
  const [about, setAbout] = useState('');
  return (
    <article className="crew-card" data-helper={helper.id}>
      <h5>{helper.name}</h5>
      {helper.about && <p>{helper.about}</p>}
      {helper.serves && <p className="small">Serves {helper.serves}</p>}
      <Contact links={helper.contact} />
      <details>
        <summary>I asked them</summary>
        <form
          className="action-form mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void mutate('ask_helper', {
              helperId: helper.id,
              ...(parcelId ? { parcelId } : {}),
              about,
            }).then((saved) => {
              if (saved) {
                setAbout('');
                setParcelId('');
              }
            });
          }}
        >
          <p className="small">
            A private note for you. Nothing is sent to {helper.name}.
          </p>
          {parcels.length > 0 && (
            <div>
              <ControlLabel htmlFor={`${id}-parcel`}>
                About which land (optional)
              </ControlLabel>
              <NativeSelect
                id={`${id}-parcel`}
                value={parcelId}
                onChange={(e) => setParcelId(e.target.value)}
              >
                <NativeSelectOption value="">
                  No land in particular
                </NativeSelectOption>
                {parcels.map((parcel) => (
                  <NativeSelectOption key={parcel.id} value={parcel.id}>
                    {parcel.name}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
          )}
          <div>
            <ControlLabel htmlFor={`${id}-about`}>
              What you asked (optional)
            </ControlLabel>
            <Textarea
              id={`${id}-about`}
              value={about}
              maxLength={500}
              onChange={(e) => setAbout(e.target.value)}
            />
          </div>
          <Button type="submit" disabled={disabled}>
            Save my note
          </Button>
        </form>
      </details>
      <p className="small">
        Listing from{' '}
        <a href={helper.sourceUrl} target="_blank" rel="noopener noreferrer">
          {helper.sourceHost || 'its public page'}
        </a>
      </p>
      {steward && (
        <button
          type="button"
          className="crew-link"
          disabled={disabled}
          onClick={() => void mutate('remove_helper', { id: helper.id })}
        >
          Remove from the crew
        </button>
      )}
    </article>
  );
}

const BLANK = {
  name: '',
  kind: '',
  sourceUrl: '',
  about: '',
  serves: '',
  website: '',
  email: '',
  phone: '',
};

// One question at a time: who, what they do, where the listing comes from.
function AddHelper({
  kinds,
  presetKind,
  disabled,
  mutate,
  onClose,
}: {
  kinds: Screen['kinds'];
  presetKind: string;
  disabled: boolean;
  mutate: Save;
  onClose: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState({ ...BLANK, kind: presetKind });
  const [step, setStep] = useState<'name' | 'kind' | 'page' | 'done'>('name');
  const steps = presetKind ? ['name', 'page'] : ['name', 'kind', 'page'];
  const at = steps.indexOf(step);
  const set = (key: keyof typeof BLANK) => (e: { target: { value: string } }) =>
    setDraft({ ...draft, [key]: e.target.value });
  const kindLabel =
    kinds.find((k) => k.kind === draft.kind)?.label.toLowerCase() ?? 'helper';
  if (step === 'done')
    return (
      <section className="crew-ask" aria-live="polite" data-crew-added>
        <h4 className="crew-question">{draft.name} is on the way</h4>
        <p>
          A second steward checks the listing, then your whole co-op sees it.
          Nothing was sent to the business.
        </p>
        <Button type="button" onClick={onClose}>
          Back to the crew
        </Button>
      </section>
    );
  return (
    <form
      className="crew-ask"
      data-crew-add={step}
      onSubmit={(e) => {
        e.preventDefault();
        if (step === 'name') setStep(presetKind ? 'page' : 'kind');
        else if (step === 'page')
          void mutate('suggest_helper', draft).then((saved) => {
            if (saved) setStep('done');
          });
      }}
    >
      <div className="crew-ask-top">
        <button type="button" className="crew-link" onClick={onClose}>
          Close
        </button>
        <span className="crew-dots" aria-hidden="true">
          {steps.map((s, i) => (
            <span key={s} data-on={i <= at ? 'yes' : 'no'} />
          ))}
        </span>
      </div>
      {step === 'name' && (
        <>
          <label className="crew-question" htmlFor={`${id}-name`}>
            {presetKind ? `Which ${kindLabel} do you know?` : 'Who do you know?'}
          </label>
          <p className="small">
            The name of the business or public office. Not a private person.
          </p>
          <Input
            id={`${id}-name`}
            value={draft.name}
            onChange={set('name')}
            required
            maxLength={120}
          />
          <Button type="submit">Next</Button>
        </>
      )}
      {step === 'kind' && (
        <fieldset>
          <legend className="crew-question">What do they do?</legend>
          <div className="crew-chips">
            {kinds.map((k) => (
              <button
                key={k.kind}
                type="button"
                className="crew-chip"
                aria-pressed={draft.kind === k.kind}
                onClick={() => {
                  setDraft({ ...draft, kind: k.kind });
                  setStep('page');
                }}
              >
                {k.label}
              </button>
            ))}
          </div>
        </fieldset>
      )}
      {step === 'page' && (
        <>
          <label className="crew-question" htmlFor={`${id}-page`}>
            Where can people find them?
          </label>
          <p className="small">
            Paste their public web page. The listing comes from there.
          </p>
          <Input
            id={`${id}-page`}
            type="url"
            placeholder="https://"
            value={draft.sourceUrl}
            onChange={set('sourceUrl')}
            required
            maxLength={300}
          />
          <details>
            <summary>Add contact details (optional)</summary>
            <div className="action-form mt-4">
              <div>
                <ControlLabel htmlFor={`${id}-about`}>
                  What they help with
                </ControlLabel>
                <Textarea
                  id={`${id}-about`}
                  value={draft.about}
                  onChange={set('about')}
                  maxLength={300}
                />
              </div>
              <div>
                <ControlLabel htmlFor={`${id}-serves`}>
                  Area they serve
                </ControlLabel>
                <Input
                  id={`${id}-serves`}
                  value={draft.serves}
                  onChange={set('serves')}
                  maxLength={120}
                />
              </div>
              <div>
                <ControlLabel htmlFor={`${id}-email`}>Public email</ControlLabel>
                <Input
                  id={`${id}-email`}
                  type="email"
                  value={draft.email}
                  onChange={set('email')}
                  maxLength={200}
                />
              </div>
              <div>
                <ControlLabel htmlFor={`${id}-phone`}>Public phone</ControlLabel>
                <Input
                  id={`${id}-phone`}
                  type="tel"
                  value={draft.phone}
                  onChange={set('phone')}
                  maxLength={40}
                />
              </div>
              <div>
                <ControlLabel htmlFor={`${id}-website`}>
                  Website (https)
                </ControlLabel>
                <Input
                  id={`${id}-website`}
                  type="url"
                  value={draft.website}
                  onChange={set('website')}
                  maxLength={300}
                />
              </div>
            </div>
          </details>
          <Button type="submit" disabled={disabled}>
            Add to the crew
          </Button>
        </>
      )}
    </form>
  );
}

export function LocalHelpersPanel({
  state,
  steward,
  disabled,
  mutate,
}: {
  state: unknown;
  steward: boolean;
  disabled: boolean;
  mutate: Save;
}) {
  const screen = helpersScreen(state, { steward }) as Screen;
  const [openKind, setOpenKind] = useState('');
  // null: not adding. '': adding, kind still to choose. Otherwise the seat being filled.
  const [adding, setAdding] = useState<string | null>(null);
  const open = screen.groups.find((group) => group.kind === openKind);
  const pick = (seat: Seat) => {
    if (seat.filled) {
      setAdding(null);
      setOpenKind(openKind === seat.kind ? '' : seat.kind);
    } else {
      setOpenKind('');
      setAdding(seat.kind);
    }
  };
  return (
    <section className="crew" aria-label="Make it last" data-local-helpers>
      <header className="crew-head">
        <div>
          <p className="crew-kicker">Make it last</p>
          <h3>Your land’s crew</h3>
        </div>
        <span className="crew-count">
          {screen.seatsFilled} of {screen.seatsTotal} seats
        </span>
      </header>
      <p>A plan lasts when local people stand behind it. Fill the seats.</p>

      <ul className="crew-seats">
        {screen.crew.map((seat) => (
          <li key={seat.kind}>
            <button
              type="button"
              className="crew-seat"
              data-filled={seat.filled ? 'yes' : 'no'}
              aria-expanded={seat.filled ? openKind === seat.kind : undefined}
              aria-label={
                seat.filled
                  ? `${seat.label}: ${seat.caption}`
                  : `Add ${seat.label.toLowerCase()}`
              }
              onClick={() => pick(seat)}
            >
              <span className="crew-token">
                {seat.filled ? seat.badge : <Plus />}
              </span>
              <strong>{seat.label}</strong>
              <span className="small">{seat.caption}</span>
            </button>
          </li>
        ))}
      </ul>

      {adding !== null ? (
        <AddHelper
          key={adding}
          kinds={screen.kinds}
          presetKind={adding}
          disabled={disabled}
          mutate={mutate}
          onClose={() => setAdding(null)}
        />
      ) : (
        screen.nextStep &&
        !open && (
          <section className="crew-next" aria-label="Your next step">
            <p className="crew-kicker">Your next step</p>
            <h4>{screen.nextStep.title}</h4>
            <p>{screen.nextStep.detail}</p>
            <button
              type="button"
              className="crew-next-button"
              onClick={() => {
                const step = screen.nextStep;
                if (!step) return;
                if (step.action === 'fill') setAdding(step.kind);
                else setOpenKind(step.kind);
              }}
            >
              {screen.nextStep.button}
            </button>
          </section>
        )
      )}

      {open && adding === null && (
        <section className="crew-open" aria-label={open.label}>
          <h4>{open.label}</h4>
          <div className="crew-cards">
            {open.helpers.map((helper) => (
              <HelperCard
                key={helper.id}
                helper={helper}
                parcels={screen.myParcels}
                steward={steward}
                disabled={disabled}
                mutate={mutate}
              />
            ))}
          </div>
          <button
            type="button"
            className="crew-link"
            onClick={() => {
              setAdding(open.kind);
              setOpenKind('');
            }}
          >
            Add another {open.label.toLowerCase()}
          </button>
        </section>
      )}

      {screen.requests.length > 0 && (
        <section className="crew-open" aria-label="Who you asked">
          <h4>Who you asked</h4>
          <p className="small">Only you see these notes.</p>
          <div className="crew-cards">
            {screen.requests.map((request) => (
              <article
                className="crew-card"
                key={request.id}
                data-help-request={request.id}
              >
                <h5>{request.helperName}</h5>
                <p className="small">
                  {[request.kindLabel, request.parcelName]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {request.about && <p>{request.about}</p>}
                <Contact links={request.contact} />
                <fieldset className="crew-chips">
                  <legend className="small">Where it stands</legend>
                  {screen.statuses.map((s) => (
                    <button
                      key={s.status}
                      type="button"
                      className="crew-chip"
                      aria-pressed={request.status === s.status}
                      disabled={disabled}
                      onClick={() =>
                        void mutate('update_help_request', {
                          id: request.id,
                          status: s.status,
                        })
                      }
                    >
                      {s.label}
                    </button>
                  ))}
                </fieldset>
                <button
                  type="button"
                  className="crew-link"
                  disabled={disabled}
                  onClick={() =>
                    void mutate('remove_help_request', { id: request.id })
                  }
                >
                  Remove my note
                </button>
              </article>
            ))}
          </div>
        </section>
      )}

      {screen.others.map((group) => (
        <section className="crew-open" key={group.kind} aria-label={group.label}>
          <h4>{group.label}</h4>
          <div className="crew-cards">
            {group.helpers.map((helper) => (
              <HelperCard
                key={helper.id}
                helper={helper}
                parcels={screen.myParcels}
                steward={steward}
                disabled={disabled}
                mutate={mutate}
              />
            ))}
          </div>
        </section>
      ))}

      {screen.waiting.length > 0 && (
        <section className="crew-open" aria-label="Waiting for a second steward">
          <h4>Waiting for a second steward</h4>
          <div className="crew-cards">
            {screen.waiting.map((helper) => (
              <article
                className="crew-card"
                key={helper.id}
                data-helper-waiting={helper.id}
              >
                <h5>{helper.name}</h5>
                <p className="small">
                  {helper.kindLabel}
                  {helper.mine && ' · you suggested this'}
                </p>
                {helper.about && <p>{helper.about}</p>}
                <p className="small">
                  Listing from{' '}
                  <a
                    href={helper.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {helper.sourceHost || 'its public page'}
                  </a>
                </p>
                {helper.canReview && (
                  <div className="crew-chips">
                    <Button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        void mutate('review_helper', {
                          id: helper.id,
                          decision: 'approve',
                        })
                      }
                    >
                      Add to the crew
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={disabled}
                      onClick={() =>
                        void mutate('review_helper', {
                          id: helper.id,
                          decision: 'reject',
                        })
                      }
                    >
                      Do not list
                    </Button>
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      {adding === null && (
        <button
          type="button"
          className="crew-add"
          onClick={() => {
            setOpenKind('');
            setAdding('');
          }}
        >
          <Plus /> Add someone else
        </button>
      )}
      <p className="small crew-notice">{screen.notice}</p>
    </section>
  );
}
