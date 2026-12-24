'use client';
// One next step under the living picture (lib/next-step.mjs, NS1-NS4). It only opens a tab.
import {
  inviteOpened,
  localStore,
  markGreeted,
  nextStep,
  wasGreeted,
} from '@/lib/next-step.mjs';

type Step = { id: string; memberId?: string; tab: string; title: string; detail: string; button: string };

export function NextStepCard({
  state,
  steward,
  isOwner = false,
  coopId = '',
  woodland = false,
  onOpenTab,
}: {
  state: unknown;
  steward: boolean;
  isOwner?: boolean;
  coopId?: string;
  woodland?: boolean;
  onOpenTab: (tab: string) => void;
}) {
  // WJ1: the invite step shows until this browser has opened "Bring in a neighbor" here
  const step = nextStep(state, {
    steward,
    isOwner,
    inviteOpened: inviteOpened(localStore(), coopId),
    woodland,
    greeted: wasGreeted(localStore(), coopId),
  }) as Step | null;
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
        onClick={() => {
          // NS6: this browser remembers that the newcomer was greeted
          if (step.memberId) markGreeted(localStore(), coopId, step.memberId);
          onOpenTab(step.tab);
        }}
      >
        {step.button}
      </button>
    </section>
  );
}
