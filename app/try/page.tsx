import type { Metadata } from 'next';
import { ExampleSketch } from '@/components/try-example';
import { TryPlan } from '@/components/try-plan';
import { TryRealMap } from '@/components/try-real-map';
import { SiteFooter, SiteHeader } from '@/components/site-chrome';
import { getChatGPTUser } from '@/app/chatgpt-auth';
import { exampleSketch } from '@/lib/try-example.mjs';
import { publicCoopForTry } from '@/server/public-coop';

// VG2: a signed-in visitor joins straight from the co-op page, so the page reads the session.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Try it on your woods · VergeCommon',
  description:
    'Draw your woods and see corridor sketches, worked out in your browser. No account, and nothing about your land is sent.',
};

export default async function TryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const user = await getChatGPTUser();
  const coop = await publicCoopForTry((await searchParams).coop);
  return (
    <>
      <SiteHeader signedIn={!!user} />
      <main className="wrap network" id="main">
        <TryRealMap coop={coop} />
        <ExampleSketch sketch={exampleSketch()}>
          <TryPlan signedIn={!!user} coop={coop} />
        </ExampleSketch>
      </main>
      <SiteFooter updates />
    </>
  );
}
