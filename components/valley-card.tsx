// The way in to "Pick your part" (docs/PICK_YOUR_PART.md), the same card wherever a co-op is shown.
import Link from 'next/link';

export type ValleyInvite = { place: string; mine: boolean } | null | undefined;
export function ValleyCard({ coopId, coopName, valley }: { coopId: string; coopName?: string; valley: ValleyInvite }) {
  if (!valley) return null;
  return (
    <section className="panel home-step mt-4" data-valley={valley.mine ? 'added' : 'open'}>
      <p className="eyebrow">See the whole valley{coopName ? ` · ${coopName}` : ''}</p>
      <h2>{valley.mine ? 'Your part is on the map' : 'Find your part of the path'}</h2>
      <p>{valley.mine ? 'See your woods in the path, watch them grow, or change what you added.' : `A path of old woods is planned through ${valley.place}. See it in 3D, tap your land, and pick the pieces you are open to adding.`}</p>
      <Link className="button primary" href={`/valley/?coop=${coopId}`}>{valley.mine ? 'See my part' : 'See the valley'}</Link>
    </section>
  );
}
