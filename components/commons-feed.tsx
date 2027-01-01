'use client';
// What anyone can see before joining (docs/OPEN_DOOR.md). It shows only what GET /api/commons answers,
// and nothing at all when there is nothing or no answer came.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { DateTile } from '@/components/look';
import { PostPhoto } from '@/components/post-photo';
import './home-feed.css';

type From = { coopId: string; coopName: string; region: string };
type Item = From & { kind: 'post' | 'coop'; id: string; at: number; text: string; photo?: { alt: string } };
type Coming = From & { id: string; title: string; summary: string; startsAt: number; timeZone: string };
const day = (at: number) => new Date(at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export function CommonsFeed() {
  const [feed, setFeed] = useState<{ items: Item[]; coming: Coming[] } | null>(null);
  useEffect(() => {
    let gone = false;
    void fetch('/api/commons').then((r) => (r.ok ? r.json() : null)).then((v) => { if (!gone) setFeed(v as typeof feed); }).catch(() => {});
    return () => { gone = true; };
  }, []);
  if (!feed || (!feed.items.length && !feed.coming.length)) return null;
  const at = (id: string) => `/network/?coop=${id}`;
  return (
    <section className="commons" data-commons aria-labelledby="commons-title">
      <h2 id="commons-title">Happening now</h2>
      <p className="small">What neighbors have chosen to show everyone.</p>
      <div className="commons-row">
        {feed.coming.map((e) => (
          <article key={e.id} className="network-card">
            <div className="with-face"><DateTile at={e.startsAt} timeZone={e.timeZone} /><div><h3>{e.title}</h3><p className="small">{e.coopName}, {e.region}</p></div></div>
            <p>{e.summary}</p><Link className="text-link" href={at(e.coopId)}>See who is going</Link>
          </article>
        ))}
        {feed.items.map((i) => (
          <article key={`${i.kind}/${i.id}`} className="network-card">
            <p className="small"><b>{i.coopName}</b>{i.region ? `, ${i.region}` : ''} · {i.kind === 'coop' ? `started ${day(i.at)}` : day(i.at)}</p>
            <p>{i.text}</p>
            {i.photo && <PostPhoto coopId={i.coopId} postId={i.id} alt={i.photo.alt} />}
            <Link className="text-link" href={at(i.coopId)}>{i.kind === 'coop' ? 'Meet them' : 'See the co-op'}</Link>
          </article>
        ))}
      </div>
    </section>
  );
}
