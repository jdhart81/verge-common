'use client';

// Public parcel outlines kept with a landscape (CX1 to CX8, lib/context-parcels.mjs).
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  CONTEXT_BEFORE,
  CONTEXT_LABEL,
  CONTEXT_LIMITS,
  CONTEXT_PAGES,
  answerHasMore,
  contextBox,
  contextFromAnswers,
  contextQuery,
  contextWords,
} from '@/lib/context-parcels.mjs';
import { parcelSource } from '@/lib/public-parcels.mjs';

type Save = (op: string, payload: Record<string, unknown>) => Promise<boolean>;
export type ContextRecord = {
  projectId: string;
  source: string;
  credit: string;
  box: number[];
  fetchedAt: number;
  outlines: number[][][];
};

export function WoodlandContextParcels({
  projectId,
  layers,
  record,
  steward,
  disabled,
  mutate,
}: {
  projectId: string;
  layers: unknown;
  record: ContextRecord | null;
  steward: boolean;
  disabled: boolean;
  mutate: Save;
}) {
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState('');
  // CX7: the only request, and only from a press of the button.
  const fetchLines = async () => {
    setBusy(true);
    try {
      const box = contextBox(layers) as number[];
      const source =
        parcelSource([box[0], box[1]]) && parcelSource([box[2], box[3]]);
      if (!source) {
        setWords(
          'Public parcel lines are available for Vermont only so far. Nothing was asked.',
        );
        return;
      }
      setWords('Asking for the parcel outlines…');
      const answers = [];
      let more = true;
      for (let page = 0; page < CONTEXT_PAGES && more; page++) {
        const response = await fetch(
          contextQuery(source, box, page * CONTEXT_LIMITS.pageSize),
        );
        if (!response.ok) throw new Error('The parcel map did not answer.');
        const answer = await response.json();
        answers.push(answer);
        more = answerHasMore(answer);
      }
      const { outlines, skipped } = contextFromAnswers(answers) as {
        outlines: number[][][];
        skipped: number;
      };
      // CX3: a whole answer that will not fit is refused, never silently cut
      if (more || outlines.length > CONTEXT_LIMITS.outlines) {
        setWords(
          `There are more than ${CONTEXT_LIMITS.outlines} parcel outlines around this project’s lines, more than can be stored. Nothing was stored.`,
        );
        return;
      }
      if (!outlines.length) {
        setWords('No parcel outlines came back for this area. Nothing was stored.');
        return;
      }
      setWords(`Storing ${outlines.length} parcel outlines…`);
      const saved = await mutate('save_context_parcels', {
        projectId,
        source: source.id,
        box,
        outlines,
      });
      setWords(
        saved
          ? `Stored ${outlines.length} parcel outlines.${skipped ? ` ${skipped} too small or broken to use were left out.` : ''} Run “See the plan for the whole landscape” to see what the plan asks of them.`
          : 'The parcel outlines were not stored.',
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
      aria-label="Public parcel lines"
      data-context-parcels
      data-context-count={record?.outlines.length ?? 0}
    >
      <h3>Public parcel lines</h3>
      <p>{contextWords(record)}</p>
      {steward && (
        <>
          <div className="toolbar">
            <Button
              type="button"
              variant="outline"
              disabled={disabled || busy || !layers}
              data-context-fetch
              onClick={() => void fetchLines()}
            >
              {record ? 'Fetch them again' : CONTEXT_LABEL}
            </Button>
            {record && (
              <Button
                type="button"
                variant="outline"
                disabled={disabled || busy}
                data-context-remove
                onClick={async () => {
                  setBusy(true);
                  try {
                    const done = await mutate('remove_context_parcels', {
                      projectId,
                    });
                    setWords(done ? 'The public parcel lines were removed.' : '');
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
          <p className="small" aria-live="polite" data-context-note>
            {words ||
              (layers
                ? CONTEXT_BEFORE
                : 'Save and review this project’s lines first: the parcel lines are fetched around them.')}
          </p>
        </>
      )}
    </section>
  );
}
