'use client';

// Ground a member will keep on their own woodlot (KG1 to KG5, lib/kept-ground.mjs).
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { BoundaryEditor } from '@/components/boundary-editor';
import { KEPT_NOTE, keptWords } from '@/lib/kept-ground.mjs';

type Save = (op: string, payload: Record<string, unknown>) => Promise<boolean>;
export type KeptRecord = { parcelId: string; ring: number[][]; areaM2: number; at: number };
type Woodlot = {
  id: string;
  name?: string;
  boundary: number[][] | null;
};

export function WoodlandKeptGround({
  woodlots,
  kept,
  disabled,
  mutate,
}: {
  /** The viewer's own woodlots in this project that have a reviewed boundary. */
  woodlots: Woodlot[];
  kept: KeptRecord[];
  disabled: boolean;
  mutate: Save;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [geometry, setGeometry] = useState('');
  const [busy, setBusy] = useState(false);
  const [words, setWords] = useState('');
  if (!woodlots.length) return null;
  const save = async (parcelId: string, value: unknown) => {
    setBusy(true);
    try {
      const done = await mutate('set_kept_ground', { parcelId, geometry: value });
      if (done) {
        setWords(value ? 'Saved.' : 'Removed.');
        setOpen(null);
        setGeometry('');
      }
    } catch (e) {
      setWords(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section
      className="network-card mt-4"
      aria-label="Ground you will keep"
      data-kept-ground
      data-kept-count={kept.length}
    >
      <h3>Ground you will keep</h3>
      <p>
        Mark the patch of your woodlot you mean to leave to grow old. The tie-in
        reading then joins that patch, not the whole woodlot, to the plan.
      </p>
      <p className="small">{KEPT_NOTE}</p>
      {woodlots.map((w) => {
        const record = kept.find((k) => k.parcelId === w.id) ?? null;
        return (
          <article key={w.id} className="project-card" data-kept-woodlot={w.id}>
            <h4>{w.name || 'Woodlot'}</h4>
            <p data-kept-words>{keptWords(record)}</p>
            {open === w.id ? (
              <>
                <BoundaryEditor
                  value={geometry}
                  onChange={setGeometry}
                  disabled={disabled || busy}
                  reference={w.boundary ?? undefined}
                  near={w.boundary?.[0]}
                />
                <div className="toolbar">
                  <Button
                    type="button"
                    disabled={disabled || busy || !geometry.trim()}
                    data-kept-save
                    onClick={() => {
                      let value: unknown;
                      try {
                        value = JSON.parse(geometry);
                      } catch {
                        setWords('Draw the patch first.');
                        return;
                      }
                      void save(w.id, value);
                    }}
                  >
                    Save this patch
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => {
                      setOpen(null);
                      setGeometry('');
                    }}
                  >
                    Cancel
                  </Button>
                </div>
              </>
            ) : (
              <div className="toolbar">
                <Button
                  type="button"
                  variant="outline"
                  disabled={disabled || busy}
                  data-kept-open
                  onClick={() => {
                    setOpen(w.id);
                    setWords('');
                    setGeometry(
                      record
                        ? JSON.stringify({ type: 'Polygon', coordinates: [record.ring] })
                        : '',
                    );
                  }}
                >
                  {record ? 'Redraw the patch' : 'Mark the ground you will keep'}
                </Button>
                {record && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={disabled || busy}
                    data-kept-remove
                    onClick={() => void save(w.id, null)}
                  >
                    Remove
                  </Button>
                )}
              </div>
            )}
          </article>
        );
      })}
      {words && (
        <p className="small" aria-live="polite" data-kept-status>
          {words}
        </p>
      )}
    </section>
  );
}
