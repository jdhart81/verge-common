// "See where your woods sit before you join": an invitation that can carry the co-op's mapped
// corridor network, so an invited neighbor can draw their woods and see them against it.
// Invariants (tests in tests/invitation-map.test.mjs; see docs/NEIGHBOR_INVITES.md):
//  IM1 the map travels only with an invitation whose steward chose to show it. An invitation
//      made without that choice never shows it;
//  IM2 only a live invitation opens it: not revoked, not expired, not used. Every refusal reads
//      the same, so the answer does not tell a wrong link from an unshared map or a missing co-op;
//  IM3 what is sent is the corridor shapes of the co-op's latest reviewed map and nothing else:
//      no member, no parcel, no outline of anyone's land, no name, no draft map (ON1);
//  IM4 the neighbor's own outline stays in their browser. It is measured there and is never
//      sent, so looking at the map tells the co-op nothing about where the neighbor's land is;
//  IM5 looking does not use the invitation up and does not make the visitor a member;
//  IM6 the words say what was measured and carry the standing limit: structural connectivity
//      only. Lying on the mapped corridor is about the two outlines, not about the land;
//  IM7 the picture is drawn from the shapes alone, framed on the neighbor's woods with the
//      nearby corridor around them, and the map for drawing opens on the corridor.
import { coopNetwork } from './woodlot-network.mjs';

export const MAP_CHOICE =
  "Let this neighbor see the co-op's mapped corridor before joining. It shows the corridor, never anyone's land.";
export const MAP_SHOWN = 'Shows the corridor map';
export const MAP_INTRO =
  'This co-op has mapped a corridor of woods it hopes will grow old and stay joined. Draw the edges of your woods to see where they sit on it.';
export const MAP_PRIVATE =
  'Your outline stays in this browser. It is not sent to the co-op or to VergeCommon, and nobody learns where your land is unless you join and choose to record it.';
export const MAP_LIMIT =
  'Measured from the two outlines: structural connectivity only, not a claim about wildlife movement.';
export const MAP_FAR =
  'Your woods are some way from the mapped corridor, so the picture shows your woods alone.';
export const MAP_REFUSED = Object.freeze({ shared: false });
export const MAX_MAP_FEATURES = 400;

/** IM2: the invitation this token opens right now, or null. */
export function liveInvitation(state, tokenHash, now) {
  if (typeof tokenHash !== 'string' || !/^[a-f0-9]{64}$/.test(tokenHash))
    return null;
  const invitation = (state?.invitations ?? []).find(
    (i) => i.tokenHash === tokenHash,
  );
  if (
    !invitation ||
    invitation.revoked ||
    !(invitation.expiresAt > now) ||
    invitation.usedBy
  )
    return null;
  return invitation;
}

/**
 * IM1-IM3: what the holder of a token may be sent. `state` is the stored co-op state.
 * @returns {{ shared: false } | { shared: true, features: object[] }}
 */
export function invitationMap(state, tokenHash, now) {
  if (!state || state.visibility === 'archived') return MAP_REFUSED;
  const invitation = liveInvitation(state, tokenHash, now);
  if (!invitation || invitation.map !== true) return MAP_REFUSED;
  const network = coopNetwork(state);
  if (!network.mapped || network.features.length > MAX_MAP_FEATURES)
    return MAP_REFUSED;
  return {
    shared: true,
    // rebuilt field by field so nothing rides along on a feature's properties
    features: network.features.map((f) => ({
      type: 'Feature',
      properties: {},
      geometry: { type: f.geometry.type, coordinates: f.geometry.coordinates },
    })),
  };
}

const POLYGONS = new Set(['Polygon', 'MultiPolygon']);
const numbers = (c, depth = 0) =>
  depth > 5
    ? false
    : typeof c?.[0] === 'number'
      ? c.length >= 2 && Number.isFinite(c[0]) && Number.isFinite(c[1])
      : Array.isArray(c) &&
        c.length > 0 &&
        c.every((x) => numbers(x, depth + 1));

/** What the browser keeps of an answer: polygons with finite corners only. */
export function readMap(answer) {
  if (!answer || answer.shared !== true || !Array.isArray(answer.features))
    return null;
  const features = answer.features
    .filter(
      (f) => POLYGONS.has(f?.geometry?.type) && numbers(f.geometry.coordinates),
    )
    .slice(0, MAX_MAP_FEATURES)
    .map((f) => ({
      type: 'Feature',
      properties: {},
      geometry: { type: f.geometry.type, coordinates: f.geometry.coordinates },
    }));
  return features.length ? features : null;
}

/** The co-op view a woods sketch reads its network from (ON1), made of the shared shapes alone. */
export const invitedView = (features) => ({
  woodlandLayers: [
    {
      projectId: 'invited',
      status: 'reviewed',
      layers: { retained: features, coreAreas: [] },
    },
  ],
});

/**
 * IM7: SVG path data for the neighbor's woods and the corridor near them. The frame is the
 * woods grown by `reach` times their own size, so a corridor across the valley does not shrink
 * the woods to a dot. `near` says whether any corridor falls inside the frame.
 */
export function mapDrawing(
  features,
  ring,
  { width = 640, height = 420, pad = 18, reach = 1.5 } = {},
) {
  if (!Array.isArray(ring) || ring.length < 3) return null;
  const xs = ring.map((p) => p[0]),
    ys = ring.map((p) => p[1]);
  if (![...xs, ...ys].every(Number.isFinite)) return null;
  const midY = (Math.min(...ys) + Math.max(...ys)) / 2;
  const k = Math.cos((midY * Math.PI) / 180);
  const growX = Math.max((Math.max(...xs) - Math.min(...xs)) * reach, 1e-5),
    growY = Math.max((Math.max(...ys) - Math.min(...ys)) * reach, 1e-5);
  const minX = Math.min(...xs) - growX,
    maxX = Math.max(...xs) + growX,
    minY = Math.min(...ys) - growY,
    maxY = Math.max(...ys) + growY;
  const spanX = (maxX - minX) * k,
    spanY = maxY - minY;
  const scale = Math.min((width - 2 * pad) / spanX, (height - 2 * pad) / spanY);
  const offX = (width - spanX * scale) / 2,
    offY = (height - spanY * scale) / 2;
  const at = ([x, y]) => [
    Math.round((offX + (x - minX) * k * scale) * 10) / 10,
    Math.round((offY + (maxY - y) * scale) * 10) / 10,
  ];
  const line = (r) => `M${r.map((p) => at(p).join(' ')).join('L')}Z`;
  let near = false;
  const inside = ([x, y]) => x >= minX && x <= maxX && y >= minY && y <= maxY;
  const network = [];
  for (const f of features ?? []) {
    const polygons =
      f.geometry.type === 'Polygon'
        ? [f.geometry.coordinates]
        : f.geometry.coordinates;
    for (const polygon of polygons) {
      const outer = polygon[0] ?? [];
      const bx = outer.map((p) => p[0]),
        by = outer.map((p) => p[1]);
      // a shape counts as near when its box overlaps the frame
      const overlaps =
        outer.some(inside) ||
        (Math.min(...bx) <= maxX &&
          Math.max(...bx) >= minX &&
          Math.min(...by) <= maxY &&
          Math.max(...by) >= minY);
      if (!overlaps) continue;
      near = true;
      network.push(polygon.map(line).join(''));
    }
  }
  return {
    width,
    height,
    near,
    network: network.join(''),
    land: line(ring),
  };
}

/** IM7: the middle of the shared corridor, where the neighbor's map opens. */
export function mapCentre(features) {
  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;
  const walk = (c) => {
    if (typeof c?.[0] === 'number') {
      minX = Math.min(minX, c[0]);
      maxX = Math.max(maxX, c[0]);
      minY = Math.min(minY, c[1]);
      maxY = Math.max(maxY, c[1]);
    } else if (Array.isArray(c)) c.forEach(walk);
  };
  for (const f of features ?? []) walk(f?.geometry?.coordinates);
  return Number.isFinite(minX) ? [(minX + maxX) / 2, (minY + maxY) / 2] : null;
}

/** IM6: the same measured words, for someone who has not joined: "this co-op", never "your co-op". */
export const invitedWords = (text) =>
  String(text)
    .replaceAll('Your co-op', 'This co-op')
    .replaceAll('your co-op', 'this co-op');
