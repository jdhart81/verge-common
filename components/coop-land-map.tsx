'use client';
// The co-op map (lib/coop-land-map.mjs, LM1 to LM6) with the owner's choice of what neighbors see
// (lib/shared-land.mjs, SL5). Drawn here from the member's own view; no map provider is contacted.
import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { coopLandMap, ownOutlines } from '@/lib/coop-land-map.mjs';

type Piece = {
  who: 'mine' | 'record' | 'shown';
  name: string;
  woods: boolean;
  d: string;
  band: string;
  at: [number, number];
};
type LandMap = {
  width: number;
  height: number;
  pieces: Piece[];
  meets: [number, number][];
  network: string;
  lines: string[];
  scaleBar: { px: number; words: string };
  label: string;
};

export function hasLandMap(state: unknown) {
  return coopLandMap(state) !== null;
}

export function CoopLandMap({
  state,
  disabled,
  mutate,
}: {
  state: unknown;
  disabled: boolean;
  mutate: (op: string, payload: Record<string, unknown>) => Promise<boolean>;
}) {
  const map = useMemo(() => coopLandMap(state) as LandMap | null, [state]);
  const own = ownOutlines(state) as { id: string; name: string; shown: boolean }[];
  const [error, setError] = useState('');
  if (!map) return null;
  const has = (who: Piece['who']) => map.pieces.some((piece) => piece.who === who);
  const show = async (parcelId: string, shared: boolean) => {
    setError('');
    try {
      await mutate('share_land_outline', { parcelId, shared });
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  return (
    <section className="coop-map" data-coop-map aria-label="The co-op map">
      <figure>
        <p className="sr-only">{map.label}</p>
        <svg viewBox={`0 0 ${map.width} ${map.height}`} aria-hidden="true">
          {map.network && <path d={map.network} className="coop-map-network" />}
          {map.pieces.map((piece, i) => (
            <g key={i} data-land-piece={piece.who}>
              <path d={piece.d} className={`coop-map-land is-${piece.who}`} />
              {piece.band && <path d={piece.band} className="coop-map-band" />}
            </g>
          ))}
          {map.meets.map(([x, y], i) => (
            <circle
              key={i}
              data-side-by-side
              className="coop-map-join"
              cx={x}
              cy={y}
              r="11"
            />
          ))}
          {map.pieces.map((piece, i) =>
            piece.name ? (
              <text key={i} x={piece.at[0]} y={piece.at[1]} textAnchor="middle">
                {piece.name.length > 22 ? `${piece.name.slice(0, 21)}…` : piece.name}
              </text>
            ) : null,
          )}
          <text x="16" y="30">
            N ↑
          </text>
          <path
            className="coop-map-scale"
            d={`M16 ${map.height - 16}v-6m0 6h${map.scaleBar.px}m0 0v-6`}
          />
          <text x={22 + map.scaleBar.px} y={map.height - 14}>
            {map.scaleBar.words}
          </text>
        </svg>
        <figcaption>
          <strong>{map.lines.join(' · ')}</strong>
        </figcaption>
      </figure>
      <ul className="invite-next-key">
        {has('mine') && (
          <li>
            <span className="coop-map-swatch is-mine" /> Your land
          </li>
        )}
        {has('shown') && (
          <li>
            <span className="coop-map-swatch is-shown" /> Land a neighbor chose to show
          </li>
        )}
        {has('record') && (
          <li>
            <span className="coop-map-swatch is-record" /> Members’ land you review as a steward
          </li>
        )}
        {map.pieces.some((piece) => piece.band) && (
          <li>
            <span className="coop-map-swatch is-band" /> The corridor you sketched
          </li>
        )}
        {map.meets.length > 0 && (
          <li>
            <span className="coop-map-swatch is-join" /> Where two pieces sit side by side
          </li>
        )}
        {map.network && (
          <li>
            <span className="coop-map-swatch is-network" /> The co-op’s reviewed corridor
          </li>
        )}
      </ul>
      {own.map((land) => (
        <div className="coop-map-choice" key={land.id} data-outline-shown={land.shown ? 'yes' : 'no'}>
          <p className="small">
            {land.shown
              ? `Every member of this co-op sees the outline of ${land.name} on this map, without its name. People may work out whose it is.`
              : `Only you and the stewards see ${land.name} here. You can show its outline to every member. Its name stays private, but people may work out whose it is, and anyone who joins later sees it too.`}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() => void show(land.id, !land.shown)}
          >
            {land.shown ? 'Stop showing it' : 'Show its outline to members'}
          </Button>
        </div>
      ))}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p className="small">
        A drawing of recorded outlines, not a survey. It compares outlines
        only; it says nothing about wildlife movement.
      </p>
    </section>
  );
}
