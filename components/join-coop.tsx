'use client';
import { SiteFooter, SiteHeader } from '@/components/site-chrome';
import { ControlLabel } from '@/components/ui/label';
import { useEffect, useState, useSyncExternalStore, useRef } from 'react';
import Link from 'next/link';
import { BrowserReminders } from '@/components/browser-reminders';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  clearInvitation,
  invitationForJoin,
  invitationSignInPath,
  rememberInvitation,
  validInvitation,
} from '@/lib/invitation-handoff.mjs';
import { JOIN_HELP, JOIN_REGISTER_PATH } from '@/lib/neighbor-loop.mjs';
import { InvitationMap } from '@/components/invitation-map';
const invitationChanged = 'vergecommon-invitation-changed';
function invitationStorage() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}
function subscribeInvitation(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  window.addEventListener(invitationChanged, onChange);
  return () => {
    window.removeEventListener('hashchange', onChange);
    window.removeEventListener(invitationChanged, onChange);
  };
}
const readInvitation = () =>
  invitationForJoin(location.hash, invitationStorage());
const serverInvitation = () => '';
export function JoinCoop({
  signedIn,
  displayName = '',
}: {
  signedIn: boolean;
  displayName?: string;
}) {
  const invite = useSyncExternalStore(
    subscribeInvitation,
    readInvitation,
    serverInvitation,
  );
  // NL3: the name already on the account, which the member can change for this co-op
  const [name, setName] = useState(displayName.slice(0, 80)),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [done, setDone] = useState(false),
    [remembered, setRemembered] = useState(false),
    [needsSignIn, setNeedsSignIn] = useState(false);
  const [preview, setPreview] = useState<{
    name: string;
    summary: string;
    id: string;
  } | null>(null);
  const [joinedId, setJoinedId] = useState('');
  const [joinedActive, setJoinedActive] = useState(false);
  useEffect(() => {
    if (!invite) return;
    let active = true;
    fetch(`/api/network?id=${invite.split('.')[0]}`)
      .then(async (r) => {
        if (r.ok) {
          const v = (await r.json()) as {
            coop: { name: string; summary: string };
          };
          if (active) setPreview({ ...v.coop, id: invite.split('.')[0] });
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [invite]);
  const requestId = useRef({ invitation: '', value: '' });
  useEffect(() => {
    const remember = () => {
      const storage = invitationStorage();
      if (location.hash) {
        setDone(false);
        setMessage('');
      }
      if (location.hash && !validInvitation(location.hash.slice(1))) {
        clearInvitation(storage);
        setRemembered(false);
      } else {
        const pending = readInvitation();
        if (!pending) clearInvitation(storage);
        setRemembered(rememberInvitation(storage, pending));
      }
      window.dispatchEvent(new Event(invitationChanged));
    };
    remember();
    window.addEventListener('hashchange', remember);
    return () => window.removeEventListener('hashchange', remember);
  }, []);
  return (
    <>
    <SiteHeader signedIn={signedIn} top />
    <main className="wrap network" id="main">
      <section className="panel">
        <p className="eyebrow">A PLACE FOR YOU</p>
        <h1>
          {preview?.id === invite.split('.')[0]
            ? `Join ${preview.name}`
            : 'Join a conservation co-op'}
        </h1>
        {preview?.id === invite.split('.')[0] && <p>{preview.summary}</p>}
        <p>
          This single-use invitation lets you join a private or public group.
          A steward reviews your request before you can see private records,
          unless the co-op lets people join straight away.
        </p>
        {!signedIn || needsSignIn ? (
          <>
            <div className="actions">
              <a
                className="button primary"
                target="_top"
                href={JOIN_REGISTER_PATH}
              >
                Create an account
              </a>
              <Link
                className="text-link"
                target="_top"
                href={invitationSignInPath}
              >
                Sign in
              </Link>
            </div>
            <p>
              {!invite
                ? 'Open the complete invitation link shared by your steward to continue.'
                : remembered
                  ? JOIN_HELP
                  : 'Your browser could not keep the invitation in this tab. After signing in, reopen the original invitation link to continue.'}
            </p>
          </>
        ) : done ? (
          <>
            <output>
              {joinedActive
                ? 'You’re in. Now find your place and add your part of the landscape.'
                : 'Your request is saved. A steward can now approve it.'}
            </output>
            <Link
              className="button primary"
              href={joinedActive ? `/landscape/?coop=${joinedId}` : `/workspace/?coop=${joinedId}`}
            >
              {joinedActive ? 'Add my land' : 'Open this co-op'}
            </Link>
            {joinedActive && <p className="small"><Link href={`/workspace/?coop=${joinedId}`}>See what the co-op is working on</Link></p>}
            {!joinedActive && <BrowserReminders />}
          </>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (busy || !invite) return;
              if (requestId.current.invitation !== invite) {
                requestId.current = {
                  invitation: invite,
                  value: crypto.randomUUID(),
                };
              }
              setBusy(true);
              setMessage('');
              try {
                const [id, token] = invite.split('.');
                const r = await fetch('/api/invitations', {
                  method: 'POST',
                  headers: { 'content-type': 'application/json' },
                  body: JSON.stringify({
                    action: 'accept',
                    id,
                    token,
                    name,
                    requestId: requestId.current.value,
                  }),
                });
                const v: { error?: string; status?: string } = await r.json();
                if (r.status === 401) {
                  setRemembered(
                    rememberInvitation(invitationStorage(), invite),
                  );
                  setNeedsSignIn(true);
                  throw new Error(
                    'Your session ended. Sign in to continue with this invitation.',
                  );
                }
                if (!r.ok)
                  throw new Error(
                    v.error ?? 'The invitation could not be accepted.',
                  );
                clearInvitation(invitationStorage());
                history.replaceState(null, '', '/join/');
                window.dispatchEvent(new Event(invitationChanged));
                setJoinedId(id);
                // OJ3: an open co-op takes the person straight in
                setJoinedActive(v.status === 'active');
                setDone(true);
              } catch (e) {
                setMessage((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <ControlLabel>
              Your member name
              <Input
                value={name}
                maxLength={80}
                required
                onChange={(e) => setName(e.target.value)}
              />
            </ControlLabel>
            <Button type="submit" className="mt-4" disabled={busy || !invite}>
              {busy ? 'Saving…' : 'Request to join'}
            </Button>
            {!invite && (
              <p>Open the complete invitation link shared by your steward.</p>
            )}
          </form>
        )}
        {!done && <InvitationMap invite={invite} />}
        <p role="alert">{message}</p>
        {message && !needsSignIn && (
          <p>
            If this invitation has expired, was revoked, or has already been
            used, ask your steward for a new link.
          </p>
        )}
      </section>
    </main>
    <SiteFooter />
    </>
  );
}
