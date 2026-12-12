import type { Metadata } from 'next';
import { TryPlan } from '@/components/try-plan';
import { SiteFooter, SiteHeader } from '@/components/site-chrome';

export const metadata: Metadata = {
  title: 'Try it on your woods · VergeCommon',
  description:
    'Draw your woods and see corridor sketches, worked out in your browser. No account, and nothing about your land is sent.',
};

export default function TryPage() {
  return (
    <>
      <SiteHeader />
      <main className="wrap network" id="main">
        <TryPlan />
      </main>
      <SiteFooter updates />
    </>
  );
}
