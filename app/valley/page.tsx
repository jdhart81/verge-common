import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getChatGPTUser } from '@/app/chatgpt-auth';
import { SiteHeader } from '@/components/site-chrome';
import { ValleyDoor } from '@/components/valley-door';
import { ValleyPage } from '@/components/valley-page';
import { projectSupport } from '@/lib/project-support';
import { DomainError } from '@/server/workspaces';
import { frontDoor, valleyFor, valleyOfTown } from '@/server/valley';
export const dynamic = 'force-dynamic';
type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

async function read(props: Props) {
  const query = await props.searchParams, user = await getChatGPTUser();
  const app = query.app === '1', id = user?.userId ?? null;
  try {
    // FD1: with nothing asked for, the page opens on a living valley (docs/FRONT_DOOR.md)
    if (query.coop === undefined) {
      const door = await frontDoor(id);
      return { user, app, door: typeof query.town === 'string' ? { ...door, valley: await valleyOfTown(id, query.town) } : door };
    }
    return { user, app, valley: await valleyFor(id, typeof query.coop === 'string' ? query.coop : '') };
  } catch (e) {
    if (e instanceof DomainError) return null;
    throw e;
  }
}
export async function generateMetadata(props: Props): Promise<Metadata> {
  const found = await read(props);
  if (!found) return { title: 'Valley not found · VergeCommon', robots: { index: false } };
  if (!found.valley) return { title: 'See your valley grow · VergeCommon', description: 'A path of old woods through the whole valley, in 3D. Find your land in it and add your part.' };
  const title = `Find your part of the path · ${found.valley.coop.name}`, description = 'See the path of woods planned through the whole valley, find your land in it, and pick the part you are open to adding.';
  return { title, description, robots: { index: found.valley.coop.public }, openGraph: { title, description, type: 'website' } };
}
export default async function Page(props: Props) {
  const found = await read(props);
  if (!found) notFound();
  const { user, app, valley, door } = found, here = valley ? `/valley/?coop=${valley.coop.id}` : '/valley/';
  return (
    <>
      {/* Inside the phone apps the app's own bar is already above the page. */}
      {!app && <SiteHeader signedIn={!!user} signInHref={`/signin-with-chatgpt?return_to=${encodeURIComponent(here)}`} />}
      <main id="main">{door ? <ValleyDoor door={door} signedIn={!!user} name={user?.displayName ?? ''} contact={projectSupport.contactEmail} /> : <ValleyPage valley={valley} signedIn={!!user} name={user?.displayName ?? ''} contact={projectSupport.contactEmail} />}</main>
    </>
  );
}
