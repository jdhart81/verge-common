'use client';
// "Make it last": the local people and organisations a co-op works with to make conservation
// hold (lib/local-helpers.mjs, LH1-LH6). Everything shown comes from helpersScreen
// (lib/local-helpers-view.mjs, MS1-MS5). The server applies every rule; this only asks.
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
type Screen = {
  notice: string;
  groups: { kind: string; label: string; helpers: Helper[] }[];
  waiting: Helper[];
  requests: Request[];
  myParcels: { id: string; name: string }[];
  statuses: { status: string; label: string }[];
  kinds: { kind: string; label: string }[];
  empty: boolean;
  firstKinds: { kind: string; label: string; reason: string }[];
};

function Contact({ links }: { links: Link[] }) {
  if (!links.length) return null;
  return (
    <p className="small">
      {links.map((link, i) => (
        <span key={link.href}>
          {i > 0 && ' · '}
          <a
            href={link.href}
            {...(link.kind === 'website'
              ? { target: '_blank', rel: 'noopener noreferrer' }
              : {})}
          >
            {link.label}
          </a>
        </span>
      ))}
    </p>
  );
}

function HelperCard({
  helper,
  parcels,
  disabled,
  mutate,
}: {
  helper: Helper;
  parcels: Screen['myParcels'];
  disabled: boolean;
  mutate: Save;
}) {
  const id = useId();
  const [parcelId, setParcelId] = useState('');
  const [about, setAbout] = useState('');
  return (
    <article className="network-card" data-helper={helper.id}>
      <h4>{helper.name}</h4>
      {helper.about && <p>{helper.about}</p>}
      {helper.serves && <p className="small">Serves: {helper.serves}</p>}
      <Contact links={helper.contact} />
      <p className="small">
        Listing from{' '}
        <a href={helper.sourceUrl} target="_blank" rel="noopener noreferrer">
          {helper.sourceHost || 'its public page'}
        </a>
      </p>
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
            This keeps a private note for you. It sends nothing to{' '}
            {helper.name}; you contact them yourself.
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
                <NativeSelectOption value="">No land in particular</NativeSelectOption>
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
    </article>
  );
}

const BLANK = {
  name: '',
  kind: 'land_trust',
  about: '',
  serves: '',
  website: '',
  email: '',
  phone: '',
  sourceUrl: '',
};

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
  const id = useId();
  const screen = helpersScreen(state, { steward }) as Screen;
  const [draft, setDraft] = useState(BLANK);
  const field = (key: keyof typeof BLANK) => ({
    id: `${id}-${key}`,
    value: draft[key],
    onChange: (e: { target: { value: string } }) =>
      setDraft({ ...draft, [key]: e.target.value }),
  });
  return (
    <section aria-label="Make it last" data-local-helpers>
      <h3>Make it last</h3>
      <p>
        A plan lasts when the right local people stand behind it: a land trust
        to hold an easement, a forester to confirm the care, an attorney to
        record it on the deed. Your co-op keeps its list here.
      </p>
      <p className="notice mt-4">{screen.notice}</p>

      {screen.requests.length > 0 && (
        <section className="mt-5" aria-label="Who you asked">
          <h4 className="font-semibold">Who you asked</h4>
          <p className="small">Only you see these notes.</p>
          <ul className="corridor-progress-rows">
            {screen.requests.map((request) => (
              <li key={request.id} data-help-request={request.id}>
                <strong>
                  {request.helperName}
                  {request.kindLabel && ` · ${request.kindLabel}`}
                </strong>
                {request.parcelName && (
                  <p className="small">About: {request.parcelName}</p>
                )}
                {request.about && <p>{request.about}</p>}
                <Contact links={request.contact} />
                <div className="action-form">
                  <ControlLabel htmlFor={`${id}-status-${request.id}`}>
                    Where it stands
                  </ControlLabel>
                  <NativeSelect
                    id={`${id}-status-${request.id}`}
                    value={request.status}
                    disabled={disabled}
                    onChange={(e) =>
                      void mutate('update_help_request', {
                        id: request.id,
                        status: e.target.value,
                      })
                    }
                  >
                    {screen.statuses.map((s) => (
                      <NativeSelectOption key={s.status} value={s.status}>
                        {s.label}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={disabled}
                    onClick={() =>
                      void mutate('remove_help_request', { id: request.id })
                    }
                  >
                    Remove my note
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {screen.empty && (
        <p className="mt-5">
          No helpers are listed yet. Any member can suggest one below; a steward
          then reviews it.
        </p>
      )}
      {screen.firstKinds.length > 0 && (
        <section className="mt-5" aria-label="Who to look for first">
          <h4 className="font-semibold">Who to look for first</h4>
          <ul className="mt-2 list-disc pl-5">
            {screen.firstKinds.map((first) => (
              <li key={first.kind}>
                <strong>{first.label}</strong>: {first.reason}.
              </li>
            ))}
          </ul>
        </section>
      )}

      {screen.groups.map((group) => (
        <section className="mt-5" key={group.kind} aria-label={group.label}>
          <h4 className="font-semibold">{group.label}</h4>
          <div className="network-columns">
            <section>
              {group.helpers.map((helper) => (
                <div key={helper.id}>
                  <HelperCard
                    helper={helper}
                    parcels={screen.myParcels}
                    disabled={disabled}
                    mutate={mutate}
                  />
                  {steward && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={disabled}
                      onClick={() =>
                        void mutate('remove_helper', { id: helper.id })
                      }
                    >
                      Remove {helper.name} from the list
                    </Button>
                  )}
                </div>
              ))}
            </section>
          </div>
        </section>
      ))}

      {screen.waiting.length > 0 && (
        <section className="mt-5" aria-label="Waiting for review">
          <h4 className="font-semibold">Waiting for review</h4>
          <p className="small">
            Members see a helper once a steward other than the one who
            suggested it has reviewed the listing.
          </p>
          <ul className="corridor-progress-rows">
            {screen.waiting.map((helper) => (
              <li key={helper.id} data-helper-waiting={helper.id}>
                <strong>
                  {helper.name} · {helper.kindLabel}
                </strong>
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
                  {helper.mine && ' · you suggested this'}
                </p>
                {helper.canReview && (
                  <div className="action-form">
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
                      List {helper.name}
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
              </li>
            ))}
          </ul>
        </section>
      )}

      <details className="mt-5">
        <summary>Suggest a helper</summary>
        <form
          className="action-form mt-4"
          onSubmit={(e) => {
            e.preventDefault();
            void mutate('suggest_helper', draft).then((saved) => {
              if (saved) setDraft(BLANK);
            });
          }}
        >
          <p className="small">
            List a business or public office, with the public web page the
            details come from. Do not list a private person.
          </p>
          <div>
            <ControlLabel htmlFor={`${id}-name`}>Name</ControlLabel>
            <Input {...field('name')} required maxLength={120} />
          </div>
          <div>
            <ControlLabel htmlFor={`${id}-kind`}>What they do</ControlLabel>
            <NativeSelect {...field('kind')}>
              {screen.kinds.map((k) => (
                <NativeSelectOption key={k.kind} value={k.kind}>
                  {k.label}
                </NativeSelectOption>
              ))}
            </NativeSelect>
          </div>
          <div>
            <ControlLabel htmlFor={`${id}-sourceUrl`}>
              Public web page this comes from (https)
            </ControlLabel>
            <Input {...field('sourceUrl')} type="url" required maxLength={300} />
          </div>
          <div>
            <ControlLabel htmlFor={`${id}-about`}>
              What they help with (optional)
            </ControlLabel>
            <Textarea {...field('about')} maxLength={300} />
          </div>
          <div>
            <ControlLabel htmlFor={`${id}-serves`}>
              Area they serve (optional)
            </ControlLabel>
            <Input {...field('serves')} maxLength={120} />
          </div>
          <div>
            <ControlLabel htmlFor={`${id}-website`}>
              Website (optional, https)
            </ControlLabel>
            <Input {...field('website')} type="url" maxLength={300} />
          </div>
          <div>
            <ControlLabel htmlFor={`${id}-email`}>
              Public email (optional)
            </ControlLabel>
            <Input {...field('email')} type="email" maxLength={200} />
          </div>
          <div>
            <ControlLabel htmlFor={`${id}-phone`}>
              Public phone (optional)
            </ControlLabel>
            <Input {...field('phone')} type="tel" maxLength={40} />
          </div>
          <Button type="submit" disabled={disabled}>
            Suggest this helper
          </Button>
        </form>
      </details>
    </section>
  );
}
