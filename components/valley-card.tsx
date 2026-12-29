// The way in to "Pick your part" (docs/PICK_YOUR_PART.md), the same card wherever a co-op is shown.
import Link from 'next/link';

export type ValleyInvite = { place: string; mine: boolean } | null | undefined;
export function ValleyCard({ coopId, coopName, valley, offer }: { coopId: string; coopName?: string; valley: ValleyInvite; offer?: 'start' | 'drawing' | null }) {
  if (!valley && offer)
    return (
      <section className="panel home-step mt-4" data-valley={offer}>
        <p className="eyebrow">Your valley in 3D</p>
        <h2>{offer === 'start' ? 'See the whole valley your woods are in' : 'Your valley is being drawn'}</h2>
        <p>{offer === 'start' ? 'Name your town and get a first map of a path of old woods through your valley. Your neighbors find their land in it and build it with you. It is free.' : 'A first drawing usually takes a few minutes. You do not have to wait here.'}</p>
        <Link className="button primary" href={`/valley/?coop=${coopId}`}>{offer === 'start' ? 'Draw our valley' : 'See how far it is'}</Link>
      </section>
    );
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
