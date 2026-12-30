// What the landscape page says under each layer (docs/THREE_LAYERS.md). Pure; tests in
// tests/layer-words.test.mjs. It says only what the files say, and leaves out what is missing (AR2).
/**
 * @typedef {{ at: string, credits: string[], missing: string[], path?: { woods: number, farmed: number, built: number, conserved?: number },
 *  cover?: { picture: string, land: Record<string, number>, now: { name: string, share: number }[], natural: { name: string, share: number }[] },
 *  life?: { id: string, title: string, kinds: number, most: { name: string, latin: string, seen: number }[] }[],
 *  roads?: { crossings: number, main: string[], minor: string[], rail: string[], signs: { text: string, place: number[] }[] }, kept?: { signs: { text: string, place: number[] }[], wild: string[], held: string[], open: string[] },
 *  trails?: string[], peaks?: { text: string, place: number[] }[], water?: { streams: string[][], lakes: string[], signs: { text: string, place: number[] }[] } }} Around
 */
const acres = (n) => (n < 10 ? n.toFixed(1) : (n < 1000 ? Math.round(n) : Math.round(n / 100) * 100).toLocaleString('en-US'));
/** @param {1 | 2 | 3} layer @param {{ around: Around | null, open: boolean, own: number, neighbors: number, acres: number, joined: ReturnType<typeof import('./path-pieces.mjs').pathPieces> | null }} seen */
export function layerWords(layer, { around, open, own, neighbors, acres: size, joined }) {
  if (layer === 1) return around?.cover ? `Today: about ${around.cover.land.trees}% under trees, ${around.cover.land.farmed}% farmed.` : 'The land as it is today.';
  if (layer === 2) return `One branching path, about ${acres(size)} acres.${around?.path && !open ? ` The ${around.path.woods}% in dark green is under trees already.` : ''}`;
  if (!own && !neighbors) return 'Nobody has added a part yet. Trees rise where someone does.';
  const l = joined?.largest;
  if (!l) return 'Trees stand where a neighbor added a part.';
  return `${own && !neighbors ? (own > 1 ? 'Your parts stand here. ' : 'Your part stands here. ') : 'Trees stand where a neighbor said yes. '}${l.parts > 1 ? `The largest piece is about ${acres(l.acres)} acres in one${l.kept ? ', joined to land already conserved' : ''}.` : l.kept ? 'It already joins land that is conserved.' : ''}`.trim();
}
