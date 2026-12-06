'use client';
// The living picture at the top of a co-op: what it is building, drawn from its records
// (lib/living-land.mjs, LL1-LL6). Elements sit in fixed slots; nothing here knows where any
// land is (LL3).
// LL2: plants and animals belong to a kind of element. A hedge is always drawn in flower with
// a butterfly; a joined wood always has a bird and ferns. Nothing is drawn because of a link
// or a number, and the caption says the picture is not a count or sighting of wildlife.
import { landScene } from '@/lib/living-land.mjs';

type Scene = {
  homes: number;
  woods: ('joined' | 'mapped')[];
  hedges: number;
  alleys: boolean;
  stream: boolean;
  bare: boolean;
  chips: string[];
  caption: string;
  label: string;
};

const WOOD_SLOTS = [
  { x: 108, y: 132 },
  { x: 290, y: 104 },
  { x: 472, y: 122 },
  { x: 634, y: 146 },
];

function Bird({ x, y }: { x: number; y: number }) {
  return (
    <path
      className="land-bird"
      d={`M${x} ${y} q7 -9 14 0 q7 -9 14 0`}
      fill="none"
      strokeWidth="2.4"
      strokeLinecap="round"
    />
  );
}

function Butterfly({ x, y }: { x: number; y: number }) {
  return (
    <g
      className="land-butterfly"
      transform={`translate(${x} ${y}) rotate(-18) scale(1.5)`}
    >
      <ellipse cx="-4" cy="0" rx="4.2" ry="6" />
      <ellipse cx="4" cy="0" rx="4.2" ry="6" />
      <path d="M0 -6v12" strokeWidth="1.4" />
    </g>
  );
}

function Fern({ x, y }: { x: number; y: number }) {
  return (
    <path
      className="land-fern"
      d={`M${x} ${y} q-2 -10 -9 -14 M${x} ${y} q0 -12 1 -18 M${x} ${y} q3 -9 10 -13`}
      fill="none"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
  );
}

function Tree({ x, y, r }: { x: number; y: number; r: number }) {
  return (
    <>
      <rect
        className="land-trunk"
        x={x - 3}
        y={y}
        width="6"
        height={r * 0.9}
        rx="2"
      />
      <circle className="land-canopy" cx={x} cy={y - r * 0.35} r={r} />
    </>
  );
}

function Wood({
  slot,
  joined,
}: {
  slot: { x: number; y: number };
  joined: boolean;
}) {
  const { x, y } = slot;
  return (
    <g data-wood={joined ? 'joined' : 'mapped'}>
      <Tree x={x - 26} y={y + 10} r={19} />
      <Tree x={x + 24} y={y + 14} r={17} />
      <Tree x={x} y={y} r={27} />
      {joined && (
        <>
          <Bird x={x + 18} y={y - 44} />
          <Fern x={x - 40} y={y + 34} />
          <Fern x={x + 40} y={y + 34} />
        </>
      )}
    </g>
  );
}

// A hedge runs between two neighbouring wood slots, whether or not a wood is drawn there.
function Hedge({ index }: { index: number }) {
  const a = WOOD_SLOTS[index],
    b = WOOD_SLOTS[index + 1];
  const from = { x: a.x + 40, y: a.y + 42 },
    to = { x: b.x - 40, y: b.y + 42 };
  const mid = { x: (from.x + to.x) / 2, y: Math.max(from.y, to.y) + 16 };
  const at = (t: number) => ({
    x: (1 - t) ** 2 * from.x + 2 * (1 - t) * t * mid.x + t ** 2 * to.x,
    y: (1 - t) ** 2 * from.y + 2 * (1 - t) * t * mid.y + t ** 2 * to.y,
  });
  const shrubs = [0.04, 0.2, 0.36, 0.52, 0.68, 0.84, 0.98].map(at);
  return (
    <g data-hedge={index}>
      {shrubs.map((p, i) => (
        <circle
          key={i}
          className="land-shrub"
          cx={p.x}
          cy={p.y}
          r={i % 2 ? 9 : 11}
        />
      ))}
      {shrubs
        .filter((_, i) => i % 2 === 1)
        .map((p, i) => (
          <circle
            key={i}
            className="land-flower"
            cx={p.x + 3}
            cy={p.y - 4}
            r="2.6"
          />
        ))}
      <Butterfly x={mid.x + 6} y={mid.y - 30} />
    </g>
  );
}

function Home({ x }: { x: number }) {
  return (
    <path
      className="land-home"
      d={`M${x} 236v-13l10 -9l10 9v13z`}
      strokeLinejoin="round"
      strokeWidth="2"
    />
  );
}

export function LivingLand({ state }: { state: unknown }) {
  const scene = landScene(state) as Scene;
  return (
    <figure className="land" data-living-land data-bare={scene.bare ? 'yes' : 'no'}>
      <p className="sr-only">{scene.label}</p>
      <svg viewBox="0 0 720 260" aria-hidden="true">
        <path
          className="land-hill-far"
          d="M0 150 C120 96 220 92 340 120 S560 96 720 132 V260 H0z"
        />
        <path
          className="land-hill-near"
          d="M0 196 C150 160 280 176 400 190 S620 168 720 186 V260 H0z"
        />
        {scene.stream && (
          <path
            className="land-stream"
            d="M-10 214 C120 196 200 236 340 218 S560 196 730 226"
            fill="none"
            strokeWidth="9"
            strokeLinecap="round"
          />
        )}
        {scene.alleys && (
          <g data-alleys>
            <path className="land-field" d="M318 196h150l-16 48h-150z" />
            {[0, 1, 2, 3].map((i) => (
              <path
                key={i}
                className="land-row"
                d={`M${340 + i * 32} 200l-14 40`}
                strokeWidth="5"
                strokeLinecap="round"
              />
            ))}
          </g>
        )}
        {Array.from({ length: scene.hedges }, (_, i) => (
          <Hedge key={i} index={i} />
        ))}
        {scene.woods.map((kind, i) => (
          <Wood key={i} slot={WOOD_SLOTS[i]} joined={kind === 'joined'} />
        ))}
        {scene.bare && (
          <g data-open-ground>
            <circle className="land-open" cx="290" cy="112" r="30" />
            <circle className="land-open" cx="472" cy="130" r="24" />
          </g>
        )}
        {Array.from({ length: scene.homes }, (_, i) => (
          <Home key={i} x={24 + i * 30} />
        ))}
      </svg>
      <ul className="land-chips">
        {scene.chips.map((chip) => (
          <li key={chip}>{chip}</li>
        ))}
      </ul>
      <figcaption className="small">{scene.caption}</figcaption>
    </figure>
  );
}
