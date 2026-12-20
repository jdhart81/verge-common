'use client';

// Draw land by tapping its corners (lib/draw-land.mjs, DP1 to DP5, and PH1 to PH5 on a phone).
// The coordinate editor stays available underneath and edits the same outline. On the try page
// each step reached is counted once (lib/step-counts.mjs, SC1 to SC3): only the step's name is
// sent, never the outline.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { BoundaryEditor } from '@/components/boundary-editor';
import { BoundaryMap } from '@/components/boundary-map';
import { Button } from '@/components/ui/button';
import {
  ZOOM_IN_WORDS,
  corners,
  drawWords,
  movedCorner,
  withCorner,
  withoutLast,
} from '@/lib/draw-land.mjs';
import { STEP_KEYS, countStep } from '@/lib/step-counts.mjs';

// SC1: the try page wraps its drawing in this to count the drawing steps; elsewhere nothing is.
export const CountDrawSteps = createContext(false);

export function DrawLand({
  value,
  onChange,
  disabled,
  start = null,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  // IM7: where the map opens, when the page already knows a place to begin
  start?: [number, number] | null;
}) {
  const steps = useContext(CountDrawSteps);
  const focus = useMemo(
    () => (start ? { point: start, request: 1, zoom: 13 } : null),
    [start],
  );
  const [map, setMap] = useState(false);
  const points = useMemo(() => corners(value).points, [value]);
  const words = drawWords(value);
  // PH1: a tap made too far out says to zoom in, until zoomed in or the corners change
  const [hintAt, setHintAt] = useState<number | null>(null);
  const zoomHint = hintAt === points.length;
  const tooBig = 'tooBig' in words && !!words.tooBig;
  useEffect(() => {
    if (!steps) return;
    if (map) countStep(STEP_KEYS.map);
    if (zoomHint) countStep(STEP_KEYS.zoomHint);
    if (points.length) countStep(STEP_KEYS.corner);
    if (tooBig) countStep(STEP_KEYS.tooBig);
    if (words.ready) countStep(STEP_KEYS.shape);
  }, [steps, map, zoomHint, points.length, tooBig, words.ready]);
  return (
    <div className="draw-land" data-draw-land>
      {!map ? (
        <div className="draw-land-start">
          <p className="small">
            The map loads from OpenFreeMap, which will see your internet
            address and the area you look at. Your outline is drawn in this
            browser and is not sent to the map.
          </p>
          <Button type="button" disabled={disabled} onClick={() => setMap(true)}>
            Show the map
          </Button>
        </div>
      ) : (
        <>
          <BoundaryMap
            points={points}
            drawing
            photoToggle
            tapToDraw
            onZoomHint={(shown) => setHintAt(shown ? points.length : null)}
            disabled={disabled}
            focus={focus}
            onAdd={(point) => onChange(withCorner(value, point))}
            onMove={(index, point) =>
              onChange(movedCorner(value, index, point))
            }
            onSelect={() => {}}
            onOutline={onChange}
          />
          {zoomHint ? (
            <p className="draw-land-words" aria-live="polite" data-zoom-hint>
              {ZOOM_IN_WORDS}
            </p>
          ) : (
            <p className="draw-land-words" aria-live="polite">
              {words.text}
            </p>
          )}
          <div className="button-row draw-land-buttons">
            <Button
              type="button"
              variant="outline"
              disabled={disabled || !points.length}
              onClick={() => onChange(withoutLast(value))}
            >
              Undo last corner
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={disabled || !points.length}
              onClick={() => onChange('')}
            >
              Start again
            </Button>
          </div>
        </>
      )}
      <details className="draw-land-other">
        <summary>Type coordinates or import a file instead</summary>
        <BoundaryEditor value={value} onChange={onChange} disabled={disabled} />
      </details>
    </div>
  );
}
