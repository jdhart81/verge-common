'use client';
// The corridor map an invitation may carry (lib/invitation-map.mjs, IM1-IM7). The request below
// carries the invitation and nothing else; the outline drawn here is never sent (IM4).
import { useEffect, useId, useMemo, useState } from 'react';
import { DrawLand } from '@/components/draw-land';
import { WoodsPlan } from '@/components/field-design-panel';
import {
  MAP_FAR,
  MAP_INTRO,
  MAP_LIMIT,
  MAP_PRIVATE,
  invitedView,
  invitedWords,
  mapCentre,
  mapDrawing,
  readMap,
} from '@/lib/invitation-map.mjs';
import { stashOutline, tryRing } from '@/lib/try-plan.mjs';

type Feature = { type: string; properties: object; geometry: object };
type Drawing = {
  width: number;
  height: number;
  near: boolean;
  network: string;
  land: string;
} | null;

export function InvitationMap({ invite }: { invite: string }) {
  const titleId = useId();
  const [shared, setShared] = useState<{
    invite: string;
    features: Feature[];
  } | null>(null);
  const [outline, setOutline] = useState('');
  const [kept, setKept] = useState('');
  useEffect(() => {
    if (!invite) return;
    let active = true;
    const [id, token] = invite.split('.');
    fetch('/api/invitation-map', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id, token }),
    })
      .then(async (r) => {
        const features = r.ok
          ? (readMap(await r.json()) as Feature[] | null)
          : null;
        if (active) setShared(features ? { invite, features } : null);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [invite]);
  const features = shared && shared.invite === invite ? shared.features : null;
  const ring = tryRing(outline) as [number, number][] | null;
  const view = useMemo(
    () => (features ? invitedView(features) : null),
    [features],
  );
  const drawing = useMemo(
    () => (features && ring ? (mapDrawing(features, ring) as Drawing) : null),
    [features, ring],
  );
  const start = useMemo(
    () => (features ? (mapCentre(features) as [number, number] | null) : null),
    [features],
  );
  if (!features || !view) return null;
  return (
    <section className="invite-next" data-invitation-map>
      <p className="crew-question">Where your woods sit on the corridor</p>
      <p>{MAP_INTRO}</p>
      <DrawLand
        value={outline}
        onChange={(text: string) => {
          setOutline(text);
          setKept('');
        }}
        disabled={false}
        start={start}
      />
      {ring && drawing && (
        <>
          <svg
            viewBox={`0 0 ${drawing.width} ${drawing.height}`}
            aria-labelledby={titleId}
            data-invitation-map-near={drawing.near ? 'yes' : 'no'}
          >
            <title id={titleId}>
              Your woods and the mapped corridor near them
            </title>
            <path d={drawing.network} className="invite-next-network" />
            <path d={drawing.land} className="invite-next-land" />
          </svg>
          <ul className="invite-next-key">
            <li>
              <span className="invite-next-swatch is-land" /> Your woods
            </li>
            <li>
              <span className="invite-next-swatch is-corridor" /> Mapped
              corridor
            </li>
          </ul>
          {!drawing.near && <p className="small">{MAP_FAR}</p>}
        </>
      )}
      {ring && (
        <WoodsPlan
          ring={ring}
          state={view}
          busy={false}
          keepLabel="Keep this outline for after you join"
          wording={invitedWords}
          onKeep={() =>
            setKept(
              stashOutline(outline, window.sessionStorage)
                ? 'Kept in this browser tab. After a steward approves you, it is offered once when you add your land.'
                : 'This browser could not keep the outline. You can draw it again after you join.',
            )
          }
        />
      )}
      {kept && <output>{kept}</output>}
      <p className="small">{MAP_PRIVATE}</p>
      {!ring && <p className="small">{MAP_LIMIT}</p>}
    </section>
  );
}
