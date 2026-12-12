'use client';
// "Bring in a neighbor": the member shares a link themselves, through their own device or by
// copying it (lib/neighbor-invite.mjs, IV1-IV4). The software sends nothing.
import { useEffect, useId, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  inviteMessage,
  inviteText,
  inviteWays,
  shareLink,
} from '@/lib/neighbor-invite.mjs';
import { joinPolicy } from '@/lib/join-policy.mjs';
import { memberSides, sidesLine } from '@/lib/corridor-sides.mjs';
import { memberPostWays, publicFacts, townPost } from '@/lib/town-post.mjs';
import { localStore, markInviteOpened } from '@/lib/next-step.mjs';
import { inviteNext } from '@/lib/open-stretches.mjs';
import { MAP_CHOICE } from '@/lib/invitation-map.mjs';
import { invitationCard, memberCard } from '@/lib/print-card.mjs';
import { PrintCard, type Card } from '@/components/print-card';

type Next = {
  result: { mapped: boolean; stretches: unknown[] };
  words: {
    headline: string;
    detail: string;
    rows: { rank: number; size: string }[];
  };
  drawing: {
    width: number;
    height: number;
    network: string;
    land: string;
    stretches: { rank: number; d: string; at: [number, number] }[];
  } | null;
} | null;

type Message = { title: string; text: string; url: string };

export function InviteNeighbor({
  coopId,
  coopName,
  state,
  steward,
  disabled,
  onCreated,
}: {
  coopId: string;
  coopName: string;
  state: unknown;
  steward: boolean;
  disabled: boolean;
  onCreated: () => void;
}) {
  const id = useId();
  const ways = inviteWays(state, { steward }) as {
    invitation: boolean;
    publicPage: boolean;
    askSteward: boolean;
  };
  // OS2: worked out here, in a steward's browser; null for everyone else.
  const next = useMemo(
    () => inviteNext(state, { steward }) as Next,
    [state, steward],
  );
  // WJ3: the words follow the co-op's join policy
  const policy = joinPolicy(state) as string;
  // WJ4: worked out here from the reviewed corridor and this member's own outline only
  const sides = useMemo(() => sidesLine(memberSides(state)) as string, [state]);
  const posts = memberPostWays(state) as { memberCard: boolean; townPost: boolean };
  const [post, setPost] = useState('');
  // WJ1: once shown here, the "invite your neighbors" step does not come back in this browser
  useEffect(() => {
    markInviteOpened(localStore(), coopId);
  }, [coopId]);
  const [corridor, setCorridor] = useState(false);
  // IM1: off unless the steward chooses it for this invitation
  const [showMap, setShowMap] = useState(false);
  const [label, setLabel] = useState('');
  const [message, setMessage] = useState<Message | null>(null);
  // PC1: a paper card for the invitation just made; none for the public page
  const [card, setCard] = useState<Card | null>(null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const canShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  async function makeInvitation() {
    setBusy(true);
    setSaid('');
    try {
      const response = await fetch('/api/invitations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          action: 'create',
          id: coopId,
          label,
          map: showMap,
        }),
      });
      const result = (await response.json()) as {
        error?: string;
        link?: string;
      };
      if (!response.ok || !result.link)
        throw new Error(result.error ?? 'The invitation could not be made.');
      const made = {
        coopName,
        link: location.origin + result.link,
        expiresAt: Date.now() + 7 * 86400000,
        reason: corridor ? 'corridor' : undefined,
        policy,
      };
      setMessage(inviteMessage({ ...made, kind: 'invitation' }) as Message);
      setCard(invitationCard({ ...made, showsMap: showMap }) as Card);
      setLabel('');
      onCreated();
    } catch (e) {
      setSaid(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  // WJ2: the short link when the co-op has one, else the public page
  const memberLink = () =>
    shareLink(location.origin, {
      id: coopId,
      link: (state as { link?: string } | null)?.link,
    }) as string;
  function publicPage() {
    setSaid('');
    setPost('');
    const link = memberLink();
    setMessage(
      inviteMessage({ coopName, link, kind: 'public', policy }) as Message,
    );
    // PC5: a card any member of a public co-op can print
    setCard(
      posts.memberCard
        ? (memberCard({ coopName, url: link, policy }) as Card)
        : null,
    );
  }
  function townPostText() {
    setSaid('');
    // TP1, TP2: from the public facts and the link only; the member posts it themselves
    const facts = publicFacts(state);
    if (!facts) {
      setSaid('This co-op has nothing public to post yet.');
      return;
    }
    setPost(townPost(facts, memberLink()) as string);
  }
  async function copyPost() {
    try {
      await navigator.clipboard.writeText(post);
      setSaid('Copied. Paste it into your town forum under your own name.');
    } catch {
      setSaid('Select the text above and copy it.');
    }
  }
  async function share() {
    if (!message) return;
    try {
      await navigator.share(message);
    } catch {
      // the member closed the share sheet; nothing was sent
    }
  }
  async function copy() {
    if (!message) return;
    try {
      await navigator.clipboard.writeText(inviteText(message));
      setSaid('Copied. Paste it into a message to your neighbor.');
    } catch {
      setSaid('Select the text above and copy it.');
    }
  }

  if (!ways.invitation && !ways.publicPage && !ways.askSteward) return null;
  return (
    <section className="crew mb-6" aria-label="Bring in a neighbor" data-invite>
      <header className="crew-head">
        <div>
          <p className="crew-kicker">Grow the co-op</p>
          <h3>Bring in a neighbor</h3>
        </div>
      </header>
      <p>
        One more piece of land is where a corridor begins. You send the link
        yourself; VergeCommon sends nothing and looks nobody up.
      </p>

      {next && (
        <section className="invite-next" data-invite-next>
          <p className="crew-question">Where to invite next</p>
          <p>{next.words.headline}</p>
          {next.drawing && next.words.rows.length > 0 && (
            <>
              <svg
                viewBox={`0 0 ${next.drawing.width} ${next.drawing.height}`}
                aria-labelledby={`${id}-next-map`}
              >
                <title id={`${id}-next-map`}>
                  The mapped corridor network, land already recorded, and the
                  numbered stretches without member land
                </title>
                <path d={next.drawing.network} className="invite-next-network" />
                <path d={next.drawing.land} className="invite-next-land" />
                {next.drawing.stretches.map((stretch) => (
                  <path
                    key={stretch.rank}
                    d={stretch.d}
                    className="invite-next-open"
                  />
                ))}
                {next.drawing.stretches.map((stretch) => (
                  <g
                    key={stretch.rank}
                    transform={`translate(${stretch.at[0]} ${stretch.at[1]})`}
                  >
                    <circle r="11" className="invite-next-pin" />
                    <text textAnchor="middle" dy="4">
                      {stretch.rank}
                    </text>
                  </g>
                ))}
              </svg>
              <ul className="invite-next-key">
                <li>
                  <span className="invite-next-swatch is-open" /> No member land
                  yet
                </li>
                <li>
                  <span className="invite-next-swatch is-land" /> Land recorded
                  in the co-op
                </li>
                <li>
                  <span className="invite-next-swatch is-corridor" /> Mapped
                  corridor
                </li>
              </ul>
              <ol className="invite-next-list">
                {next.words.rows.map((row) => (
                  <li key={row.rank}>
                    Stretch {row.rank}: about {row.size} of mapped corridor
                  </li>
                ))}
              </ol>
            </>
          )}
          <p className="small">{next.words.detail}</p>
          <p className="small">Only stewards see this map.</p>
        </section>
      )}

      {sides && (
        <p className="small" data-corridor-sides>
          {sides}
        </p>
      )}

      {post && (
        <section className="crew-ask" data-town-post>
          <p className="crew-question">Post this in your town forum</p>
          <p className="small">
            Front Porch Forum, Nextdoor or your town list: you post it under
            your own name. VergeCommon posts nothing.
          </p>
          <textarea
            readOnly
            aria-label="Your town post"
            className="town-post"
            rows={7}
            value={post}
            onFocus={(e) => e.target.select()}
          />
          <div className="crew-chips">
            <Button type="button" onClick={() => void copyPost()}>
              Copy the post
            </Button>
            <button
              type="button"
              className="crew-link"
              onClick={() => setPost('')}
            >
              Done
            </button>
          </div>
        </section>
      )}

      {message ? (
        <section className="crew-ask" data-invite-message>
          <p className="crew-question">Send this yourself</p>
          <p>{message.text}</p>
          <Input
            readOnly
            aria-label="The link"
            value={message.url}
            onFocus={(e) => e.target.select()}
          />
          <div className="crew-chips">
            {canShare && (
              <Button type="button" onClick={() => void share()}>
                Share
              </Button>
            )}
            <Button
              type="button"
              variant={canShare ? 'outline' : 'default'}
              onClick={() => void copy()}
            >
              Copy the message
            </Button>
            <PrintCard card={card} label="Print a card" />
            <button
              type="button"
              className="crew-link"
              onClick={() => {
                setMessage(null);
                setCard(null);
                setSaid('');
              }}
            >
              Done
            </button>
          </div>
        </section>
      ) : (
        <>
          {ways.invitation && (
            <form
              className="crew-ask"
              onSubmit={(e) => {
                e.preventDefault();
                void makeInvitation();
              }}
            >
              <label className="crew-question" htmlFor={`${id}-label`}>
                Who is it for?
              </label>
              <p className="small">
                A private reminder for you and the other stewards. It is not
                sent. The link works once and expires after seven days; a
                steward still approves the request.
              </p>
              <Input
                id={`${id}-label`}
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                required
                maxLength={120}
              />
              {next?.result.mapped && next.words.rows.length > 0 && (
                <label className="invite-next-why">
                  <input
                    type="checkbox"
                    checked={corridor}
                    onChange={(e) => setCorridor(e.target.checked)}
                  />{' '}
                  Say why: their land may help join the corridor. The message
                  names no place.
                </label>
              )}
              {next?.result.mapped && (
                <label className="invite-next-why" data-invite-map>
                  <input
                    type="checkbox"
                    checked={showMap}
                    onChange={(e) => setShowMap(e.target.checked)}
                  />{' '}
                  {MAP_CHOICE}
                </label>
              )}
              <Button type="submit" disabled={busy || disabled}>
                Make a single-use invitation
              </Button>
            </form>
          )}
          {ways.publicPage && (
            <button
              type="button"
              className="crew-add"
              disabled={disabled}
              onClick={publicPage}
            >
              Share the co-op’s public page
            </button>
          )}
          {posts.townPost && !post && (
            <button
              type="button"
              className="crew-add"
              disabled={disabled}
              onClick={townPostText}
              data-town-post-button
            >
              Write a post for your town forum
            </button>
          )}
          {ways.askSteward && (
            <p className="small">
              This co-op is private, so a steward makes each invitation. Ask a
              steward for one, then hand the link over yourself.
            </p>
          )}
        </>
      )}
      {said && (
        <output className="small">{said}</output>
      )}
    </section>
  );
}
