'use client';
// "Bring in a neighbor": the member shares a link themselves, through their own device or by
// copying it (lib/neighbor-invite.mjs, IV1-IV4). The software sends nothing.
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  inviteMessage,
  inviteText,
  inviteWays,
} from '@/lib/neighbor-invite.mjs';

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
  const [label, setLabel] = useState('');
  const [message, setMessage] = useState<Message | null>(null);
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
        body: JSON.stringify({ action: 'create', id: coopId, label }),
      });
      const result = (await response.json()) as {
        error?: string;
        link?: string;
      };
      if (!response.ok || !result.link)
        throw new Error(result.error ?? 'The invitation could not be made.');
      setMessage(
        inviteMessage({
          coopName,
          link: location.origin + result.link,
          kind: 'invitation',
          expiresAt: Date.now() + 7 * 86400000,
        }) as Message,
      );
      setLabel('');
      onCreated();
    } catch (e) {
      setSaid(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  function publicPage() {
    setSaid('');
    setMessage(
      inviteMessage({
        coopName,
        link: `${location.origin}/network/?coop=${encodeURIComponent(coopId)}`,
        kind: 'public',
      }) as Message,
    );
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
            <button
              type="button"
              className="crew-link"
              onClick={() => {
                setMessage(null);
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
