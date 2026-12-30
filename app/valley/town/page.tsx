import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getChatGPTUser } from '@/app/chatgpt-auth';
import { SiteHeader } from '@/components/site-chrome';
import { ValleyTown } from '@/components/valley-town';
import { projectSupport } from '@/lib/project-support';
import { DomainError } from '@/server/workspaces';
import { townFor } from '@/server/valley';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'A landscape plan started by its own landowners · VergeCommon', robots: { index: false } };
/** LV5 (lib/living-valley.mjs): the page a co-op takes to its town. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = await searchParams, user = await getChatGPTUser(), coop = typeof query.coop === 'string' ? query.coop : '';
  const page = await townFor(user?.userId ?? null, coop).catch((e: unknown) => { if (e instanceof DomainError) return null; throw e; });
  if (!page) notFound();
  return (
    <>
      <SiteHeader signedIn={!!user} signInHref={`/signin-with-chatgpt?return_to=${encodeURIComponent(`/landscape/town/?coop=${coop}`)}`} />
      <main id="main"><ValleyTown page={page} contact={projectSupport.contactEmail} /></main>
    </>
  );
}
