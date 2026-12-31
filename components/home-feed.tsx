'use client';
// Home (docs/SOCIAL_CORE.md): one page for everything happening in a member's co-ops. It shows only
// what GET /api/feed answers, and saves with the same commands as the co-op pages.
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ControlLabel } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { PhotoPicker, PostPhoto, uploadPhoto, type ChosenPhoto } from '@/components/post-photo';
import { DateTile, Face, ValleyHeader } from '@/components/look';
import { mayStart, POST_STARTERS } from '@/lib/post-starters.mjs';
import { ShareProgress } from '@/components/share-progress';
import { ThanksButton } from '@/components/thanks-button';
import { ValleyCard, type ValleyInvite } from '@/components/valley-card';
import './home-feed.css';

type Message = { title: string; text: string; url: string };
type Coop = { id: string; name: string; region: string; visibility: string; status: 'active' | 'pending'; steward: boolean; version: number; memberCount: number; waiting: number; invite: { invitation: boolean; publicPage: boolean; askSteward: boolean; message?: Message }; valley?: ValleyInvite };
type Reply = { id: string; author: string; text: string; createdAt: number; isYou: boolean };
type Post = { kind: 'post'; id: string; at: number; coopId: string; coopName: string; author: string; authorMemberId: string | null; isYou: boolean; text: string; visibility: string; project: string; replies: number; latest: Reply[]; thanks: number; thanked: boolean; photo?: { alt: string } };
type Grown = { kind: 'part' | 'grew'; id: string; at: number; coopId: string; coopName: string; author: string; words: string };
type Joined = { kind: 'joined'; id: string; at: number; coopId: string; coopName: string; author: string };
type Item = Post | Joined | Grown;
type Coming = { id: string; coopId: string; coopName: string; title: string; summary: string; startsAt: number; endsAt: number; timeZone: string; meetingDetails: string; capacity: number; goingCount: number; yourResponse: string };
type Step = { id: string; tab: string; title: string; detail: string; button: string; coopId: string; coopName: string };
type Feed = { items: Item[]; coming: Coming[]; coops: Coop[]; step: Step | null; next: { before: number; beforeId: string } | null };

const inside = (coopId: string, tab = 'community') => `/workspace/?coop=${coopId}&tab=${tab}`;
const when = (at: number) => new Date(at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

async function read<T>(r: Response): Promise<T> {
  const value = (await r.json().catch(() => ({}))) as T & { error?: string };
  if (r.status === 401) throw new Error('Your session ended. Sign in again to continue.');
  if (!r.ok) throw new Error(value.error ?? 'That did not work. Try again.');
  return value;
}
/** One change to a co-op. The request ID stays the same while the same change is retried. */
function useSave() {
  const requests = useRef(new Map<string, string>());
  return useCallback(async (coop: { id: string; version?: number }, op: string, payload: Record<string, unknown>) => {
    const key = JSON.stringify([coop.id, op, payload]);
    const requestId = requests.current.get(key) ?? crypto.randomUUID();
    requests.current.set(key, requestId);
    await read(await fetch('/api/workspaces', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ id: coop.id, version: coop.version ?? 0, op, payload, requestId }),
    }));
    requests.current.delete(key);
  }, []);
}
type Save = ReturnType<typeof useSave>;

function Composer({ coops, save, done }: { coops: Coop[]; save: Save; done: () => void }) {
  const [coopId, setCoopId] = useState(coops[0].id);
  const [text, setText] = useState('');
  const [everyone, setEveryone] = useState(false);
  const [photo, setPhoto] = useState<ChosenPhoto | null>(null);
  const [alt, setAlt] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const coop = coops.find((c) => c.id === coopId) ?? coops[0];
  const mayBePublic = coop.steward && coop.visibility === 'public';
  return (
    <form
      className="panel home-composer"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !text.trim()) return;
        setBusy(true);
        setMessage('');
        try {
          const assetId = photo ? await uploadPhoto(coop.id, photo) : undefined;
          await save(coop, 'post_update', { text, visibility: everyone && mayBePublic ? 'public' : 'members', ...(assetId ? { assetId, alt } : {}) });
          setText(''); setPhoto(null); setAlt(''); setEveryone(false);
          setMessage('Posted.');
          done();
        } catch (error) {
          setMessage((error as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <ControlLabel>
        What did you see or do on your land?
        <Textarea ref={box} value={text} maxLength={2000} required disabled={busy} onChange={(e) => setText(e.target.value)} />
      </ControlLabel>
      {mayStart(text) && (
        <fieldset className="post-starters" aria-label="First words">
          {POST_STARTERS.map((s) => <button key={s} type="button" aria-pressed={text === s} disabled={busy} onClick={() => { setText(s); box.current?.focus(); }}>{s.trim()}…</button>)}
        </fieldset>
      )}
      <PhotoPicker photo={photo} onChange={setPhoto} alt={alt} onAlt={setAlt} disabled={busy} />
      {coops.length > 1 && (
        <ControlLabel>
          Post to
          <NativeSelect value={coop.id} disabled={busy} onChange={(e) => { setCoopId(e.target.value); setEveryone(false); }}>
            {coops.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>)}
          </NativeSelect>
        </ControlLabel>
      )}
      {mayBePublic && (
        <label className="home-check">
          <input type="checkbox" checked={everyone} disabled={busy} onChange={(e) => setEveryone(e.target.checked)} />
          Show it to everyone, on the co-op’s public page
        </label>
      )}
      <Button type="submit" className="mt-4" disabled={busy}>{busy ? 'Posting…' : 'Post'}</Button>
      <p className="small">{everyone && mayBePublic ? 'Anyone can see this post. Replies stay with members.' : `Only members of ${coop.name} see this.`}</p>
      <output>{message}</output>
    </form>
  );
}

function PostCard({ post, coop, save, reload }: { post: Post; coop?: Coop; save: Save; reload: () => void }) {
  const [reply, setReply] = useState('');
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  async function act(op: string, payload: Record<string, unknown>, said: string) {
    if (busy) return false;
    setBusy(true);
    setMessage('');
    try {
      await save({ id: post.coopId, version: coop?.version }, op, payload);
      setMessage(said);
      reload();
      return true;
    } catch (error) {
      setMessage((error as Error).message);
      // a removal is decided on the latest version (CR1): bring it, then the same press works
      if (op === 'remove_own_update') reload();
      return false;
    } finally {
      setBusy(false);
    }
  }
  const shareable = post.visibility === 'public' && coop?.visibility === 'public';
  return (
    <article className="network-card" id={`post-${post.id}`}>
      <div className="with-face">
        <Face name={post.author} />
        <div>
          <h3>{post.isYou ? 'You' : post.author}</h3>
          <p className="small">
            <Link href={inside(post.coopId)}>{post.coopName}</Link>{post.project && ` · ${post.project}`} · {when(post.at)}
            {post.visibility === 'public' && ' · Everyone can see this'}
          </p>
        </div>
      </div>
      <p className="whitespace-pre-wrap">{post.text}</p>
      {post.photo && <PostPhoto coopId={post.coopId} postId={post.id} alt={post.photo.alt} />}
      <div className="home-actions">
        <ThanksButton key={`${post.thanks}${post.thanked}`} coopId={post.coopId} postId={post.id} count={post.thanks} you={post.thanked} own={post.isYou} />
        <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
          <MessageCircle size={16} aria-hidden="true" /> {post.replies === 0 ? 'Reply' : post.replies === 1 ? '1 reply' : `${post.replies} replies`}
        </Button>
        {shareable && (
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              const url = `${location.origin}/activity/${post.coopId}/update/${post.id}/`;
              try {
                if (navigator.share) await navigator.share({ title: post.coopName, url });
                else { await navigator.clipboard.writeText(url); setMessage('Link copied.'); }
              } catch (e) {
                if ((e as Error).name !== 'AbortError') setMessage(`Share this link: ${url}`);
              }
            }}
          >
            Share
          </Button>
        )}
      </div>
      {open && (
        <div className="home-replies">
          {post.replies > post.latest.length && <Link href={inside(post.coopId)}>See all {post.replies} replies</Link>}
          {post.latest.map((r) => (
            <p className="home-reply" key={r.id}><Face name={r.author} small /> <strong>{r.isYou ? 'You' : r.author}</strong> <span className="whitespace-pre-wrap">{r.text}</span></p>
          ))}
          <form onSubmit={async (e) => { e.preventDefault(); if (reply.trim() && (await act('post_comment', { updateId: post.id, text: reply }, 'Reply sent.'))) setReply(''); }}>
            <ControlLabel>
              Your reply, to members only
              <Textarea value={reply} maxLength={2000} required onChange={(e) => setReply(e.target.value)} />
            </ControlLabel>
            <Button type="submit" className="mt-4" disabled={busy}>Send reply</Button>
          </form>
        </div>
      )}
      <details className="mt-4">
        <summary>{post.isYou ? 'Remove this post' : 'Report or block'}</summary>
        {post.isYou ? (
          <>
            <p className="small">Its words and photo are deleted, and its replies go out of view.</p>
            <Button type="button" variant="outline" disabled={busy} onClick={() => act('remove_own_update', { id: post.id }, 'Removed.')}>Remove my post</Button>
          </>
        ) : (
          <>
            <form onSubmit={async (e) => { e.preventDefault(); if (await act('report_content', { kind: 'update', targetId: post.id, reason }, 'Sent to the co-op’s stewards.')) setReason(''); }}>
              <ControlLabel>
                What should a steward review?
                <Textarea value={reason} required maxLength={2000} onChange={(e) => setReason(e.target.value)} />
              </ControlLabel>
              <Button type="submit" variant="outline" className="mt-4" disabled={busy}>Send report</Button>
            </form>
            {post.authorMemberId && (
              <Button type="button" variant="outline" className="mt-4" disabled={busy} onClick={() => act('block_member', { id: post.authorMemberId }, 'Blocked.')}>
                Block {post.author}
              </Button>
            )}
            <p className="small">Something urgent? <Link href="/report/">Report it to the project’s operator</Link>.</p>
          </>
        )}
      </details>
      <output>{message}</output>
    </article>
  );
}

function EventCard({ event, save, reload }: { event: Coming; save: Save; reload: () => void }) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const answers = [['going', 'I’m going'], ['interested', 'Maybe'], ['not_going', 'Can’t make it']] as const;
  return (
    <article className="network-card">
      <div className="with-face">
        <DateTile at={event.startsAt} timeZone={event.timeZone} />
        <div>
          <p className="eyebrow">{new Date(event.startsAt).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: event.timeZone })}</p>
          <h3>{event.title}</h3>
          <p className="small"><Link href={inside(event.coopId)}>{event.coopName}</Link> · {event.goingCount} going</p>
        </div>
      </div>
      <p>{event.summary}</p>
      {event.meetingDetails && <p className="small whitespace-pre-wrap">Where to meet: {event.meetingDetails}</p>}
      <div className="home-actions">
        {answers.map(([response, label]) => (
          <Button
            key={response}
            type="button"
            variant="outline"
            aria-pressed={event.yourResponse === response}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setMessage('');
              try {
                await save({ id: event.coopId }, 'event_rsvp', { id: event.id, response });
                setMessage('Answer saved.');
                reload();
              } catch (error) {
                setMessage((error as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            {label}
          </Button>
        ))}
      </div>
      <output>{message}</output>
    </article>
  );
}

function Invite({ coops }: { coops: Coop[] }) {
  const able = coops.filter((c) => c.invite.message || c.invite.invitation);
  const [coopId, setCoopId] = useState(able[0]?.id ?? '');
  const [who, setWho] = useState('');
  const [made, setMade] = useState<Message | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  if (!able.length) return null;
  const coop = able.find((c) => c.id === coopId) ?? able[0];
  const message = coop.invite.message ?? made;
  async function send(m: Message) {
    try {
      if (navigator.share) await navigator.share(m);
      else { await navigator.clipboard.writeText(`${m.text}\n${m.url}`); setStatus('Copied. Paste it into a message to your neighbor.'); }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setStatus(`${m.text} ${m.url}`);
    }
  }
  return (
    <section className="panel" id="invite">
      <h2>Bring in a neighbor</h2>
      <p>A corridor grows from one piece of land to the next. You send the message yourself.</p>
      {able.length > 1 && (
        <ControlLabel>
          Which co-op?
          <NativeSelect value={coop.id} onChange={(e) => { setCoopId(e.target.value); setMade(null); setStatus(''); }}>
            {able.map((c) => <NativeSelectOption key={c.id} value={c.id}>{c.name}</NativeSelectOption>)}
          </NativeSelect>
        </ControlLabel>
      )}
      {message ? (
        <>
          <blockquote className="notice mt-4">{message.text}<br />{message.url}</blockquote>
          <Button type="button" className="mt-4" onClick={() => send(message)}>Send to a neighbor</Button>
        </>
      ) : (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setStatus('');
            try {
              const v = await read<{ message: Message }>(await fetch('/api/invitations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'create', id: coop.id, label: who.trim() }) }));
              setMade(v.message);
              setWho('');
            } catch (error) {
              setStatus((error as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <ControlLabel>
            Who is it for? Only stewards see this
            <Input value={who} required maxLength={120} onChange={(e) => setWho(e.target.value)} />
          </ControlLabel>
          <Button type="submit" className="mt-4" disabled={busy}>Make an invitation</Button>
        </form>
      )}
      <output>{status}</output>
    </section>
  );
}

export function HomeFeed() {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = useSave();
  const latest = useRef(0);
  const load = useCallback(async () => {
    const turn = ++latest.current;
    setError('');
    try {
      const value = await read<Feed>(await fetch('/api/feed'));
      if (turn === latest.current) setFeed(value);
    } catch (e) {
      if (turn === latest.current) setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    queueMicrotask(() => void load());
    const back = () => { if (document.visibilityState === 'visible') void load(); };
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, [load]);
  async function older() {
    if (!feed?.next || busy) return;
    setBusy(true);
    const turn = latest.current;
    try {
      const more = await read<Feed>(await fetch(`/api/feed?before=${feed.next.before}&beforeId=${feed.next.beforeId}`));
      if (turn !== latest.current) return;
      setFeed({ ...feed, items: [...feed.items, ...more.items.filter((i) => !feed.items.some((x) => x.id === i.id))], next: more.next });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!feed)
    return error
      ? <section className="panel"><p role="alert">{error}</p><Button type="button" onClick={() => void load()}>Try again</Button></section>
      : <p className="empty"><output>Loading what’s new…</output></p>;
  const active = feed.coops.filter((c) => c.status === 'active');
  const waiting = feed.coops.filter((c) => c.status === 'pending');
  const open = active.filter((c) => c.visibility !== 'archived');
  return (
    <>
      {error && <p role="alert" className="notice">{error}</p>}
      {waiting.map((c) => <p className="notice mt-4" key={c.id}>You asked to join <strong>{c.name}</strong>. A steward will answer.</p>)}
      {!active.length ? (
        <>
        <ValleyHeader title="Start with your own land, or with your neighbors" />
        <section className="panel">
          <p>When you are in a co-op, its posts, walks and new neighbors show here.</p>
          <div className="home-actions">
            <Link className="button primary" href="/network/">Find a co-op near you</Link>
            <Link className="text-link" href="/landscape/">See your land on the map</Link>
            <Link className="text-link" href="/workspace/?all=1">Start a co-op</Link>
          </div>
        </section>
        </>
      ) : (
        <>
        <ValleyHeader title="Two woods can grow into one" line={active.length === 1 ? active[0].name : `${active.length} co-ops`} />
        <div className="home-columns">
          <div>
            {feed.coops.filter((c) => c.valley && !c.valley.mine).slice(0, 1).map((c) => <ValleyCard key={c.id} coopId={c.id} coopName={c.name} valley={c.valley} />)}
            {feed.step && (
              <section className="panel home-step">
                <p className="eyebrow">Your next step · {feed.step.coopName}</p>
                <h2>{feed.step.title}</h2>
                <p>{feed.step.detail}</p>
                <Link className="button primary" href={['invite', 'neighbor'].includes(feed.step.id) && open.some((c) => c.invite.message || c.invite.invitation) ? '#invite' : inside(feed.step.coopId, feed.step.tab)}>{feed.step.button}</Link>
              </section>
            )}
            {open.length > 0 && <Composer key={open.map((c) => c.id).join()} coops={open} save={save} done={load} />}
            <h2 className="home-heading">What’s new</h2>
            {!feed.items.length && <p className="empty">Nothing yet. Say hello, or share a photo of something you saw today.</p>}
            {feed.items.map((item) =>
              item.kind === 'post' ? (
                <PostCard key={item.id} post={item} coop={active.find((c) => c.id === item.coopId)} save={save} reload={load} />
              ) : item.kind !== 'joined' ? (
                <article className="network-card home-joined" key={item.id} data-grew={item.kind}>
                  <div className="with-face">
                    {item.author && <Face name={item.author} />}
                    <div>
                      <h3>{item.words}</h3>
                      <p className="small">{when(item.at)}, in {item.coopName}. <Link href={`/landscape/?coop=${item.coopId}`}>See the landscape</Link></p>
                    </div>
                  </div>
                </article>
              ) : (
                <article className="network-card home-joined" key={item.id}>
                  <div className="with-face">
                    <Face name={item.author} />
                    <div>
                      <h3>{item.author} joined <Link href={inside(item.coopId)}>{item.coopName}</Link></h3>
                      <p className="small">{when(item.at)}. Say hello with a post.</p>
                    </div>
                  </div>
                </article>
              ),
            )}
            {feed.next && <Button type="button" variant="outline" disabled={busy} onClick={older}>{busy ? 'Loading…' : 'Show older'}</Button>}
          </div>
          <aside>
            {feed.coming.length > 0 && <h2 className="home-heading">Coming up</h2>}
            {feed.coming.map((event) => <EventCard key={event.id} event={event} save={save} reload={load} />)}
            {feed.coops.filter((c) => c.valley?.mine).map((c) => <ValleyCard key={c.id} coopId={c.id} coopName={c.name} valley={c.valley} />)}
            <section className="panel"><h2>Map of my land</h2><p>Your woods and fields, your marks and photos, on one map.</p><Link className="button outline" href="/map/">Open my map</Link></section>
            <Invite coops={open} />
            <ShareProgress coops={open} />
          </aside>
        </div>
        </>
      )}
    </>
  );
}
