import type { Metadata } from 'next';
import { TryPlan } from '@/components/try-plan';

export const metadata: Metadata = {
  title: 'Try it on your woods · VergeCommon',
  description:
    'Draw your woods and see corridor sketches, worked out in your browser. No account, and nothing about your land is sent.',
};

export default function TryPage() {
  return (
    <main className="network" id="main">
      <TryPlan />
    </main>
  );
}
