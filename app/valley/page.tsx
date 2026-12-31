import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getChatGPTUser } from '@/app/chatgpt-auth';
import { SiteHeader } from '@/components/site-chrome';
import { ValleyDoor } from '@/components/valley-door';
import { projectSupport } from '@/lib/project-support';
import { DomainError } from '@/server/workspaces';
import { frontDoor, valleyFor, valleyOfTown, type Door } from '@/server/valley';
export const dynamic = 'force-dynamic';
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function read(props: Props) {
  const query = await props.searchParams, user = await getChatGPTUser();
  const app = query.app === '1', id = user?.userId ?? null;
  try {
    // A landscape somebody named: one co-op's, or a town's. Else FD1: the page opens on a living one (docs/FRONT_DOOR.md)
    if (query.coop !== undefined) return { user, app, door: { valley: await valleyFor(id, typeof query.coop === 'string' ? query.coop : ''), open: [], asked: true, invited: query.invited === '1' } as Door };
    if (query.find === 'map') return { user, app, door: { valley: null, open: [], asked: true, map: true } as Door };
    if (typeof query.town === 'string') return { user, app, door: { valley: await valleyOfTown(id, query.town), open: [], asked: true } as Door };
    return { user, app, door: await frontDoor(id) };
  } catch (e) {
    if (e instanceof DomainError) return null;
    throw e;
  }
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await read(props);
  if (!found) return { title: 'Landscape not found · VergeCommon', robots: { index: false } };
  const valley = found.door.asked ? found.door.valley : null;
  if (!valley?.coop.id) return { title: 'See your landscape come alive · VergeCommon', description: 'One living path through the whole landscape, in 3D. Find your land in it and add your part.', alternates: { canonical: '/landscape/' }, robots: { index: !found.door.asked } };
  const title = `Find your part of the path · ${valley.coop.name}`, description = 'See the living path planned through the whole landscape, find your land in it, and pick the part you are open to adding.';
  return { title, description, alternates: { canonical: `/landscape/?coop=${valley.coop.id}` }, robots: { index: valley.coop.public }, openGraph: { title, description, type: 'website' } };
}
export default async function Page(props: Props) {
  const found = await read(props);
  if (!found) notFound();
  const { user, app, door } = found, here = door.valley?.coop.id && door.asked ? `/landscape/?coop=${door.valley.coop.id}` : '/landscape/';
  return (
    <>
      {/* Inside the phone apps the app's own bar is already above the page. */}
      {!app && <SiteHeader signedIn={!!user} signInHref={`/signin-with-chatgpt?return_to=${encodeURIComponent(here)}`} />}
      <main id="main"><ValleyDoor door={door} signedIn={!!user} name={user?.displayName ?? ''} contact={projectSupport.contactEmail} app={app} /></main>
    </>
  );
}
