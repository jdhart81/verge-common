'use client';

// Draw land by tapping its corners (lib/draw-land.mjs, DP1 to DP5, and PH1 to PH5 on a phone).
// The coordinate editor stays available underneath and edits the same outline. On the try page
// each step reached is counted once (lib/step-counts.mjs, SC1 to SC3): only the step's name is
// sent, never the outline.
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { BoundaryEditor, type EditorWords } from '@/components/boundary-editor';
import { BoundaryMap } from '@/components/boundary-map';
import { Button } from '@/components/ui/button';
import {
  CHOOSE_CORNER_WORDS,
  ZOOM_IN_WORDS,
  chosenCorner,
  corners,
  drawWords,
  movedCorner,
  showZoomHint,
  withCorner,
  withoutCorner,
  withoutLast,
} from '@/lib/draw-land.mjs';
import { STEP_KEYS, countStep } from '@/lib/step-counts.mjs';

// SC1: the try page wraps its drawing in this to count the drawing steps; elsewhere nothing is.
export const CountDrawSteps = createContext(false);

// EX4, EX5 (lib/try-plan.mjs): a visitor with no account has nobody reviewing their outline, so the
// try page gives the coordinate editor its own words, and hears when the map opens.
export const VisitorDrawing = createContext<{
  words: EditorWords;
  onMap: () => void;
} | null>(null);

export function DrawLand({
  value,
  onChange,
  disabled,
  start = null,
  corridor = null,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
  // IM7: where the map opens, when the page already knows a place to begin
  start?: [number, number] | null;
  // a corridor sketch to draw inside the outline (a Polygon or MultiPolygon)
  corridor?: unknown;
}) {
  const steps = useContext(CountDrawSteps);
  const visitor = useContext(VisitorDrawing);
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
  // ZH1: the same words from the start, while the map is too far out. ZH2: only a tap is counted
  const [tooFarOut, setTooFarOut] = useState(false);
  const sayZoomIn = showZoomHint({ tooFarOut, tapped: zoomHint, text: value });
  // RC1, RC3: the chosen corner, forgotten as soon as the outline changes in any way
  const [choice, setChoice] = useState<{ index: number; text: string } | null>(
    null,
  );
  const chosen = chosenCorner(choice, value);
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
          <Button
            type="button"
            disabled={disabled}
            onClick={() => {
              setMap(true);
              visitor?.onMap();
            }}
          >
            Show the map
          </Button>
        </div>
      ) : (
        <>
          <BoundaryMap
            points={points}
            corridor={corridor}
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
            onTooFarOut={setTooFarOut}
            onSelect={(index) => setChoice({ index, text: value })}
            selected={chosen}
            onRemove={(index) => onChange(withoutCorner(value, index))}
            onOutline={onChange}
            under={
              <div className="draw-land-under">
                {sayZoomIn ? (
                  <p className="draw-land-words" aria-live="polite" data-zoom-hint>
                    {ZOOM_IN_WORDS}
                  </p>
                ) : (
                  <p className="draw-land-words" aria-live="polite">
                    {words.text}
                  </p>
                )}
                {points.length > 0 && chosen < 0 && (
                  <p className="small" data-choose-corner>
                    {CHOOSE_CORNER_WORDS}
                  </p>
                )}
              </div>
            }
          />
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
        <BoundaryEditor value={value} onChange={onChange} disabled={disabled} words={visitor?.words} />
      </details>
    </div>
  );
}
