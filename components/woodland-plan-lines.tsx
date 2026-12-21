'use client';

// Stream lines of every order, kept for the landscape plan alone (PL1 to PL6, lib/plan-lines.mjs).
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { contextBox } from '@/lib/context-parcels.mjs';
import {
  PLAN_BEFORE,
  PLAN_LABEL,
  PLAN_LIMITS,
  PLAN_STREAM_BUDGET_BYTES,
  linesFromStreams,
  ordersNeedingWidth,
  planWords,
} from '@/lib/plan-lines.mjs';
import {
  STREAM_SOURCE,
  streamQuery,
  streamsFromAnswer,
} from '@/lib/public-streams.mjs';

type Save = (op: string, payload: Record<string, unknown>) => Promise<boolean>;
type Line = { order: number; coordinates: number[][] };
export type PlanRecord = {
  projectId: string;
  source: string;
  box: number[];
  fetchedAt: number;
  lines: Line[];
  widthByOrderM?: Record<string, number>;
  widthSource?: string;
};

export function WoodlandPlanLines({
  projectId,
  layers,
  reviewedWidths,
  record,
  steward,
  disabled,
  mutate,
}: {
  projectId: string;
  layers: unknown;
  reviewedWidths: Record<string, number> | undefined;
  record: PlanRecord | null;
  steward: boolean;
  disabled: boolean;
  mutate: Save;
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState('');
  // PL2: fetched lines wait here, in this browser, until the steward stores them.
  const [fetched, setFetched] = useState<{ box: number[]; lines: Line[] } | null>(
    null,
  );
  const [widths, setWidths] = useState<Record<number, string>>({});
  const [source, setSource] = useState('');
  const needed = fetched
    ? (ordersNeedingWidth(fetched.lines, reviewedWidths) as number[])
    : [];
  const fetchLines = async () => {
    setBusy(true);
    setFetched(null);
    try {
      const box = contextBox(layers) as number[];
      setWords('Asking the Survey for the streams. This can take a minute or two…');
      const pages = [];
      for (let page = 0; page < STREAM_SOURCE.maxPages; page++) {
        const response = await fetch(streamQuery(box, page));
        if (!response.ok) throw new Error('The Survey did not answer.');
        const answer: {
          exceededTransferLimit?: boolean;
          properties?: { exceededTransferLimit?: boolean };
        } = await response.json();
        pages.push(answer);
        if (!(answer.exceededTransferLimit ?? answer.properties?.exceededTransferLimit))
          break;
      }
      const { streams, leftOut } = streamsFromAnswer(pages, {
        budget: PLAN_STREAM_BUDGET_BYTES,
      }) as {
        streams: unknown[];
        leftOut: { noOrder: number; small: number };
      };
      const lines = linesFromStreams(streams) as Line[];
      // PL3: a set that will not fit is refused whole, never cut
      if (leftOut.small > 0 || lines.length > PLAN_LIMITS.lines) {
        setWords(
          `There are more stream lines around this project’s lines than can be stored for the plan (${PLAN_LIMITS.lines} at most). Nothing was stored.`,
        );
        return;
      }
      if (!lines.length) {
        setWords('No stream lines came back for this area. Nothing was stored.');
        return;
      }
      setFetched({ box, lines });
      setWords(
        `${lines.length} stream lines of every order came back${leftOut.noOrder ? ` (${leftOut.noOrder} with no stream order were left out)` : ''}. They are not stored yet.`,
      );
    } catch (e) {
      setWords(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const store = async () => {
    if (!fetched) return;
    setBusy(true);
    try {
      const saved = await mutate('save_plan_lines', {
        projectId,
        box: fetched.box,
        lines: fetched.lines,
        ...(needed.length
          ? {
              widthByOrderM: Object.fromEntries(
                needed.map((o) => [o, Number(widths[o])]),
              ),
              widthSource: source,
            }
          : {}),
      });
      if (saved) {
        setWords(
          `Stored ${fetched.lines.length} stream lines for the plan. Run “See the plan for the whole landscape” to see it drawn on them.`,
        );
        setFetched(null);
      }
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
      aria-label="Stream lines for the plan"
      data-plan-lines
      data-plan-count={record?.lines.length ?? 0}
    >
      <h3>Stream lines for the plan</h3>
      <p>{planWords(record)}</p>
      {steward && (
        <>
          <div className="toolbar">
            <Button
              type="button"
              variant="outline"
              disabled={disabled || busy || !layers}
              data-plan-fetch
              onClick={() => void fetchLines()}
            >
              {record ? 'Fetch them again' : PLAN_LABEL}
            </Button>
            {record && (
              <Button
                type="button"
                variant="outline"
                disabled={disabled || busy}
                data-plan-remove
                onClick={async () => {
                  setBusy(true);
                  try {
                    const done = await mutate('remove_plan_lines', { projectId });
                    setWords(
                      done
                        ? 'The plan’s stream lines were removed. The plan is drawn on the reviewed lines again.'
                        : '',
                    );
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
          {fetched && (
            <div data-plan-fetched>
              {needed.length > 0 && (
                <>
                  <p className="small">
                    The reviewed widths do not reach{' '}
                    {needed.length === 1
                      ? `stream order ${needed[0]}`
                      : `stream orders ${needed.join(' and ')}`}
                    . State the corridor width the plan should use for{' '}
                    {needed.length === 1 ? 'it' : 'each'}, and where the figure
                    comes from. A width is never guessed.
                  </p>
                  {needed.map((o) => (
                    <label key={o} htmlFor={`${id}-w${o}`}>
                      <span>Plan width for order {o} streams (m)</span>
                      <Input
                        id={`${id}-w${o}`}
                        type="number"
                        min={10}
                        max={2000}
                        value={widths[o] ?? ''}
                        onChange={(e) =>
                          setWidths((w) => ({ ...w, [o]: e.target.value }))
                        }
                      />
                    </label>
                  ))}
                  <label htmlFor={`${id}-source`}>
                    <span>Source of the stated widths</span>
                    <Input
                      id={`${id}-source`}
                      maxLength={PLAN_LIMITS.sourceText}
                      value={source}
                      onChange={(e) => setSource(e.target.value)}
                    />
                  </label>
                </>
              )}
              <Button
                type="button"
                disabled={
                  disabled ||
                  busy ||
                  needed.some((o) => !(Number(widths[o]) >= 10)) ||
                  (needed.length > 0 && !source.trim())
                }
                data-plan-store
                onClick={() => void store()}
              >
                Store these lines for the plan
              </Button>
            </div>
          )}
          <p className="small" aria-live="polite" data-plan-note>
            {words ||
              (layers
                ? PLAN_BEFORE
                : 'Save and review this project’s lines first: the plan’s stream lines are fetched around them.')}
          </p>
        </>
      )}
    </section>
  );
}
