// A ready post a member copies into their own town's forum (Front Porch Forum, Nextdoor or
// similar), and the member card offer (PC5, lib/print-card.mjs). Invariants (tests in
// tests/town-post.test.mjs):
//  TP1 any active member of a public co-op gets a ready post to copy. The app sends and posts
//      nothing; the member posts it under their own name;
//  TP2 the post is built only from the public projection (name, region, introduction, next
//      public event) plus the short link. No member names, land, sizes, prices or Pro;
//  TP3 the words keep the house rules of PC4 (no "certified", no promise about land, money or
//      wildlife) and the neighbor voice: plain, short, no sales talk. The link appears exactly
//      once;
//  TP4 a private or archived co-op offers neither the member card nor the town post.
import { communityContentIssue } from './content-safety.mjs';
import { NOT_SET } from './coverage.mjs';

const clean = (value, max) =>
  String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

/** TP4, PC5: what this member may make. `view` is memberView(...).state; only active members get one. */
export function memberPostWays(view) {
  const ok = !!view && view.visibility === 'public';
  return { memberCard: ok, townPost: ok };
}

/**
 * TP2: the public facts a post is made from, taken from the member view the way the public page
 * takes them (publicWorkspace): the profile only once it passes moderation, and only a public,
 * reviewed, uncancelled future event of a public project. Returns null when there is nothing
 * public to say.
 */
export function publicFacts(view, now = Date.now()) {
  if (!memberPostWays(view).townPost) return null;
  if (communityContentIssue('update_coop', view)) return null;
  const publicProjects = new Set(
    (view.projects ?? [])
      .filter((p) => p.visibility === 'public' && p.status !== 'cancelled' && !communityContentIssue('create_project', p))
      .map((p) => p.id),
  );
  const next = (view.events ?? [])
    .filter(
      (e) =>
        e.visibility === 'public' &&
        !e.hidden &&
        e.status !== 'cancelled' &&
        publicProjects.has(e.projectId) &&
        !communityContentIssue('create_event', e) &&
        Date.parse(e.startsAt) > now,
    )
    .toSorted((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))[0];
  return {
    name: view.name,
    region: view.region,
    summary: view.summary,
    ...(next ? { event: { title: next.title, startsAt: next.startsAt, timeZone: next.timeZone } } : {}),
  };
}

/** TP2, TP3: the post. `facts` is publicFacts(...) or the public projection; `link` the short or public link. */
export function townPost(facts, link) {
  const url = new URL(link);
  if (url.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(url.hostname))
    throw new Error('A post needs an https link.');
  const name = clean(facts?.name, 120) || 'our co-op';
  const region = clean(facts?.region, 120);
  const where = region && region !== NOT_SET ? `neighbors in ${region}` : 'neighbors';
  const lines = [
    `I'm part of ${name}, ${where} mapping our woods together so they can stay connected. It's free, your land stays yours, and joining commits you to nothing. If you have woods nearby, have a look: ${url.href}`,
  ];
  if (facts?.event?.title && facts.event.startsAt) {
    const when = new Date(facts.event.startsAt).toLocaleString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      timeZone: facts.event.timeZone || 'UTC',
    });
    lines.push(`Next walk: ${clean(facts.event.title, 120)}, ${when}.`);
  }
  lines.push('Happy to answer questions here.');
  return lines.join('\n\n');
}
