'use client';
import guide from '@/content/season-activities.json';
import { activityFor, regionOf, seasonAt } from '@/lib/season-guide.mjs';

/** A co-op with nothing public yet: it is new, and one person can still start today (SA7). */
export function QuietCoop({
  memberCount,
  now,
}: {
  memberCount: number;
  now: number;
}) {
  const season = seasonAt(guide, now, regionOf(navigator.language));
  const activity = activityFor(guide, season, now);
  return (
    <div data-quiet-coop>
      <h2>Just getting started</h2>
      <p>
        {memberCount} {memberCount === 1 ? 'neighbor' : 'neighbors'} so far, and
        nothing shared publicly yet. The people who join now shape what it does
        first.
      </p>
      <h2 style={{ marginTop: 32 }}>This {season} on your land</h2>
      <article className="network-card">
        <h3>{activity.title}</h3>
        <p className="small">
          About {activity.minutes} minutes. No account needed.
        </p>
        <p>{activity.why}</p>
        <ol
          style={{
            listStyle: 'decimal',
            margin: '12px 0',
            paddingLeft: 22,
          }}
        >
          {activity.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        <p>
          <strong>Write down:</strong> {activity.record}
        </p>
        <p className="small">
          {activity.safety} {guide.permission}
        </p>
      </article>
    </div>
  );
}
