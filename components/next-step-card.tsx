'use client';
// One next step under the living picture (lib/next-step.mjs, NS1-NS4). It only opens a tab.
import { nextStep } from '@/lib/next-step.mjs';

type Step = { id: string; tab: string; title: string; detail: string; button: string };

export function NextStepCard({
  state,
  steward,
  onOpenTab,
}: {
  state: unknown;
  steward: boolean;
  onOpenTab: (tab: string) => void;
}) {
  const step = nextStep(state, { steward }) as Step | null;
  if (!step) return null;
  return (
    <section
      className="crew-next next-step"
      aria-label="Your next step"
      data-next-step={step.id}
    >
      <p className="crew-kicker">Your next step</p>
      <h3>{step.title}</h3>
      <p>{step.detail}</p>
      <button
        type="button"
        className="crew-next-button"
        onClick={() => onOpenTab(step.tab)}
      >
        {step.button}
      </button>
    </section>
  );
}
