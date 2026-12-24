'use client';
// A small drawing of an outline and, when there is one, the corridor through it. Drawn here from
// the shape alone: no map or photo is loaded and nothing is sent (TP1 in lib/try-plan.mjs).
import { shapePicture } from '@/lib/woods-picture.mjs';

export function WoodsPicture({
  ring,
  corridor,
  title = 'Your outline, north at the top',
}: {
  ring: unknown;
  corridor?: unknown;
  title?: string;
}) {
  const picture = shapePicture(ring, corridor) as {
    width: number;
    height: number;
    land: string;
    band: string;
  } | null;
  if (!picture) return null;
  return (
    <figure className="woods-picture-figure">
      <figcaption className="sr-only">{title}</figcaption>
      <svg
        className="woods-picture"
        data-woods-picture={picture.band ? 'corridor' : 'outline'}
        viewBox={`0 0 ${picture.width} ${picture.height}`}
        aria-hidden="true"
      >
        <path d={picture.land} className="coop-map-land is-mine" />
        {picture.band && <path d={picture.band} className="coop-map-band" />}
      </svg>
    </figure>
  );
}
