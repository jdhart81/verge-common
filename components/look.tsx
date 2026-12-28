'use client';
// The website's part of the shared look (lib/landscape.mjs, docs/LOOK.md). All of it is decoration: names and dates are always in words beside it.
import { useState, type ReactNode } from 'react';
import guide from '@/content/season-activities.json';
import { letters, personColor, valley } from '@/lib/landscape.mjs';
import { regionOf, seasonAt } from '@/lib/season-guide.mjs';
import './look.css';

export const Face = ({ name, small = false }: { name: string; small?: boolean }) => (
  <span className={small ? 'face face-small' : 'face'} style={{ background: personColor(name) }} aria-hidden="true">{letters(name)}</span>
);
export function DateTile({ at, timeZone }: { at: number; timeZone: string }) {
  const part = (o: Intl.DateTimeFormatOptions) => new Date(at).toLocaleString(undefined, { ...o, timeZone });
  return <span className="date-tile" aria-hidden="true"><b>{part({ month: 'short' })}</b><i>{part({ day: 'numeric' })}</i></span>;
}
/** The valley with words in its sky. Shown only after a page has loaded its data, so the season is the reader's own. */
export function ValleyHeader({ title, line, children }: { title: string; line?: string; children?: ReactNode }) {
  const [v] = useState(() => valley(seasonAt(guide, Date.now(), regionOf(navigator.language))));
  return (
    <section className="valley" style={{ color: v.ink, background: `linear-gradient(${v.sky[0]}, ${v.sky[1]} 60%)` }}>
      <svg viewBox={`0 0 ${v.size[0]} ${v.size[1]}`} preserveAspectRatio="xMidYMax meet" aria-hidden="true">
        <circle cx={v.sun.x} cy={v.sun.y} r={v.sun.r * 1.7} fill={v.sun.fill} opacity=".35" /><circle cx={v.sun.x} cy={v.sun.y} r={v.sun.r} fill={v.sun.fill} />
        {/* A wide page continues the valley with its mirror image on both sides. */}
        {['', `matrix(-1 0 0 1 ${2 * v.size[0]} 0)`, 'matrix(-1 0 0 1 0 0)'].map((side) => (
          <g key={side} transform={side || undefined}>
            {v.shapes.map((s) => <path key={s.d} d={s.d} fill={s.fill} />)}
            {v.trees.map((t, i) => (
              <g key={i} className={t.order ? 'grows' : undefined} style={t.order ? { transformOrigin: `${t.x}px ${t.foot}px`, animationDelay: `${0.25 + (t.order / v.last) * 1.9}s` } : undefined}>
                <path d={t.trunk} fill={t.bark} /><path d={t.crown} fill={t.fill} />
              </g>
            ))}
          </g>
        ))}
      </svg>
      <div><h2>{title}</h2>{line && <p>{line}</p>}{children}</div>
    </section>
  );
}
