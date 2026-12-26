import type { Metadata } from 'next';
import { requireChatGPTUser } from '@/app/chatgpt-auth';
import { LandMapPage } from '@/components/land-map-page';
import { SiteFooter, SiteHeader } from '@/components/site-chrome';
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Map · VergeCommon', robots: { index: false } };
export default async function MapPage() {
  await requireChatGPTUser('/map/');
  return (
    <>
      <SiteHeader signedIn />
      <main className="wrap network" id="main">
        <h1>Map</h1>
        <LandMapPage />
      </main>
      <SiteFooter updates />
    </>
  );
}
