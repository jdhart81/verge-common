'use client';

// Public forest blocks and roads for a woodland project (FL1 to FL7, lib/forest-layers.mjs).
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { contextBox } from '@/lib/context-parcels.mjs';
import {
  FOREST_BEFORE,
  FOREST_LABEL,
  FOREST_LIMITS,
  FOREST_OUTSIDE,
  forestFromAnswers,
  forestHasMore,
  forestQuery,
  forestSource,
  forestWords,
} from '@/lib/forest-layers.mjs';

type Save = (op: string, payload: Record<string, unknown>) => Promise<boolean>;
export type ForestRecord = {
  projectId: string;
  source: string;
  credits: string[];
  box: number[];
  fetchedAt: number;
  blocks: { rings: number[][][] }[];
  roads: { line: number[][]; highway?: boolean }[];
};
type Layer = { url: string; fields: string; page: number };
type Source = { blocks: Layer; roads: Layer };

/** Every page of one public layer for the box (FL2). */
async function pages(layer: Layer, box: number[], who: string) {
  const out = [];
  for (let page = 0; page < FOREST_LIMITS.pages; page++) {
    const response = await fetch(forestQuery(layer, box, page * layer.page));
    if (!response.ok) throw new Error(`${who} did not answer.`);
    const answer: unknown = await response.json();
    out.push(answer);
    if (!forestHasMore(answer)) return out;
  }
  throw new Error(
    'There is more in this area than can be fetched in one go. Nothing was stored.',
  );
}

export function WoodlandForestLayers({
  projectId,
  layers,
  record,
  steward,
  disabled,
  mutate,
}: {
  projectId: string;
  layers: unknown;
  record: ForestRecord | null;
  steward: boolean;
  disabled: boolean;
  mutate: Save;
}) {
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState('');
  const fetchAndStore = async () => {
    setBusy(true);
    try {
      const box = contextBox(layers) as number[];
      const source = forestSource(box) as Source | null;
      if (!source) {
        setWords(FOREST_OUTSIDE);
        return;
      }
      setWords('Asking for the forest blocks and the roads. This can take a minute…');
      const [blockAnswers, roadAnswers] = await Promise.all([
        pages(source.blocks, box, 'The forest map'),
        pages(source.roads, box, 'The road map'),
      ]);
      const found = forestFromAnswers(source, blockAnswers, roadAnswers) as {
        blocks: unknown[];
        roads: unknown[];
      };
      if (!found.blocks.length) {
        setWords('No forest blocks came back for this area. Nothing was stored.');
        return;
      }
      // FL4: a set that will not fit is refused whole, never cut
      if (JSON.stringify(found).length > 850_000) {
        setWords(
          'The forest blocks and roads around this project’s lines are too large to store. Nothing was stored.',
        );
        return;
      }
      const saved = await mutate('save_forest_layers', { projectId, box, ...found });
      if (saved)
        setWords(
          'Stored. Run “See where the forest blocks join” below to read them.',
        );
    } catch (e) {
      setWords(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  if (!steward && !record) return null;
  return (
    <section
      className="network-card mt-4"
      aria-label="Forest blocks and roads"
      data-forest-layers
      data-forest-blocks={record?.blocks.length ?? 0}
      data-forest-roads={record?.roads.length ?? 0}
    >
      <h3>Forest blocks and roads</h3>
      <p>{forestWords(record)}</p>
      {steward && (
        <>
          <div className="toolbar">
            <Button
              type="button"
              variant="outline"
              disabled={disabled || busy || !layers}
              data-forest-fetch
              onClick={() => void fetchAndStore()}
            >
              {record ? 'Fetch them again' : FOREST_LABEL}
            </Button>
            {record && (
              <Button
                type="button"
                variant="outline"
                disabled={disabled || busy}
                data-forest-remove
                onClick={async () => {
                  setBusy(true);
                  try {
                    const done = await mutate('remove_forest_layers', { projectId });
                    setWords(done ? 'The forest blocks and roads were removed.' : '');
                  } catch (e) {
                    setWords(e instanceof Error ? e.message : String(e));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Remove them
              </Button>
            )}
          </div>
          <p className="small" aria-live="polite" data-forest-note>
            {words ||
              (layers
                ? FOREST_BEFORE
                : 'Save and review this project’s lines first: the forest blocks and roads are fetched around them.')}
          </p>
        </>
      )}
    </section>
  );
}
