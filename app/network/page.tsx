import type { Metadata } from 'next';
import { getChatGPTUser } from '@/app/chatgpt-auth';
import { NetworkApp } from '@/components/network-app';
import { publicCoopMeta } from '@/server/public-coop';
export const dynamic = 'force-dynamic';

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// GS6 (lib/findable.mjs): a public co-op's page has its own title and description.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const meta = await publicCoopMeta((await searchParams).coop);
  if (!meta)
    return {
      title: 'Find a conservation co-op · VergeCommon',
      description:
        'Conservation co-ops you can join: neighbors caring for woods, fields and hedges together.',
      alternates: { canonical: '/network/' },
    };
  return {
    title: meta.title,
    description: meta.description,
    alternates: { canonical: meta.path },
    openGraph: { title: meta.title, description: meta.description, url: meta.path, type: 'website' },
  };
}

export default async function Network() {
  const user = await getChatGPTUser();
  return <NetworkApp mode="network" signedIn={!!user} />;
}
