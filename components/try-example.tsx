'use client';

// The example on the no-account page (EX1 to EX7 in lib/try-plan.mjs). The server works it out
// (lib/try-example.mjs) and this shows it, so a phone does no work for it and asks for nothing.
import { createContext, useContext } from 'react';
import { WoodsPicture } from '@/components/woods-picture';
import {
  EXAMPLE_LABEL,
  EXAMPLE_RING,
  EXAMPLE_STEPS,
} from '@/lib/try-example.mjs';

type Sketch = { corridor: unknown; words: string; title: string; note: string };
const Example = createContext<Sketch | null>(null);

export function ExampleSketch({
  sketch,
  children,
}: {
  sketch: Sketch | null;
  children: React.ReactNode;
}) {
  return <Example.Provider value={sketch}>{children}</Example.Provider>;
}

export function TryExample() {
  const sketch = useContext(Example);
  if (!sketch) return null;
  return (
    <section className="try-example" data-try-example>
      <h2>{EXAMPLE_LABEL}</h2>
      <WoodsPicture
        ring={EXAMPLE_RING}
        corridor={sketch.corridor}
        title={sketch.title}
      />
      <p>{sketch.words}</p>
      <ol>
        {EXAMPLE_STEPS.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
    </section>
  );
}

// The corridor caveat goes with every sketch, this one too.
export function TryExampleNote() {
  const sketch = useContext(Example);
  return sketch && <p className="small" data-try-example-note>{sketch.note}</p>;
}
