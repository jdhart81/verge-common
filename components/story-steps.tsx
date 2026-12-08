'use client';

import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';

const still = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const never = () => () => {};

// The six steps under the story picture (self-hosted/regeneration-story.mjs). While the picture
// plays, the step it has reached is marked. Choosing a step stops the motion and shows the
// picture as it stands at that step. Without script the picture plays by itself and all six
// steps and captions are still listed (HS3).
export function StorySteps({
  steps,
  times,
  label,
  again,
  children,
}: {
  steps: { title: string; caption: string }[];
  times: number[];
  label: string;
  again: string;
  children: ReactNode;
}) {
  const last = steps.length - 1;
  const [chosen, setChosen] = useState<number | null>(null);
  const [reached, setReached] = useState(last);
  const [run, setRun] = useState(0);
  const timers = useRef<number[]>([]);
  // True only once script runs in the browser; the server's page lists every caption.
  const enhanced = useSyncExternalStore(
    never,
    () => true,
    () => false,
  );

  useEffect(() => {
    const stop = () => {
      timers.current.forEach((id) => window.clearTimeout(id));
      timers.current = [];
    };
    stop();
    if (chosen !== null || still()) return stop;
    timers.current = times.map((seconds, index) =>
      window.setTimeout(() => setReached(index), seconds * 1000),
    );
    return stop;
  }, [chosen, run, times]);

  const shown = chosen ?? reached;
  return (
    <div className="home-story-stage" data-enhanced={enhanced ? '' : undefined}>
      <div
        className="home-story-picture"
        data-step={chosen === null ? undefined : chosen + 1}
        key={run}
      >
        {children}
      </div>
      <ol className="home-story-steps" aria-label={label}>
        {steps.map((step, index) => (
          <li key={step.title}>
            <button
              type="button"
              aria-pressed={shown === index}
              onClick={() => setChosen(index)}
            >
              <span aria-hidden="true">{index + 1}</span>
              {step.title}
            </button>
            <p className="home-story-caption">{step.caption}</p>
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="home-story-again"
        onClick={() => {
          setChosen(null);
          setReached(still() ? last : 0);
          setRun((count) => count + 1);
        }}
      >
        {again}
      </button>
    </div>
  );
}
