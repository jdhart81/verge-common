import type { Metadata } from 'next';
import { requireChatGPTUser } from '@/app/chatgpt-auth';
import { HomeFeed } from '@/components/home-feed';
import { SiteFooter, SiteHeader } from '@/components/site-chrome';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Home · VergeCommon', robots: { index: false } };
export default async function Home() {
  await requireChatGPTUser('/home/');
  return (
    <>
      <SiteHeader signedIn />
      <main className="wrap network" id="main">
        <h1>Home</h1>
        <HomeFeed />
      </main>
      <SiteFooter updates />
    </>
  );
}
