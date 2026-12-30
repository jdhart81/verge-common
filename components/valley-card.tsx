// The way in to "Pick your part" (docs/PICK_YOUR_PART.md), the same card wherever a co-op is shown.
import Link from 'next/link';

export type ValleyInvite = { place: string; mine: boolean } | null | undefined;
export function ValleyCard({ coopId, coopName, valley, offer }: { coopId: string; coopName?: string; valley: ValleyInvite; offer?: 'start' | 'drawing' | null }) {
  if (!valley && offer)
    return (
      <section className="panel home-step mt-4" data-valley={offer}>
        <p className="eyebrow">Your landscape in 3D</p>
        <h2>{offer === 'start' ? 'See the whole landscape your land is in' : 'We are drawing your landscape'}</h2>
        <p>{offer === 'start' ? 'Name your town and get a first map of a living path through your landscape. Your neighbors find their land in it and build it with you. It is free.' : 'A first drawing usually takes a few minutes. You do not have to wait here.'}</p>
        <Link className="button primary" href={`/landscape/?coop=${coopId}`}>{offer === 'start' ? 'Draw our landscape' : 'See how far it is'}</Link>
      </section>
    );
  if (!valley) return null;
  return (
    <section className="panel home-step mt-4" data-valley={valley.mine ? 'added' : 'open'}>
      <p className="eyebrow">See the whole landscape{coopName ? ` · ${coopName}` : ''}</p>
      <h2>{valley.mine ? 'Your part is on the map' : 'Find your part of the path'}</h2>
      <p>{valley.mine ? 'See your land in the path, or change what you added.' : `A living path is planned through ${valley.place}. See it in 3D, tap your land, and pick the pieces you are open to adding.`}</p>
      <Link className="button primary" href={`/landscape/?coop=${coopId}`}>{valley.mine ? 'See my part' : 'See the landscape'}</Link>
    </section>
  );
}
