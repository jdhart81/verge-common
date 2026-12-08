'use client';

// Draw land by tapping its corners (lib/draw-land.mjs, DP1 to DP5). The coordinate editor stays
// available underneath and edits the same outline.
import { useMemo, useState } from 'react';
import { BoundaryEditor } from '@/components/boundary-editor';
import { BoundaryMap } from '@/components/boundary-map';
import { Button } from '@/components/ui/button';
import {
  corners,
  drawWords,
  movedCorner,
  withCorner,
  withoutLast,
} from '@/lib/draw-land.mjs';

export function DrawLand({
  value,
  onChange,
  disabled,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const [map, setMap] = useState(false);
  const points = useMemo(() => corners(value).points, [value]);
  const words = drawWords(value);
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
            disabled={disabled}
            focus={null}
            onAdd={(point) => onChange(withCorner(value, point))}
            onMove={(index, point) =>
              onChange(movedCorner(value, index, point))
            }
            onSelect={() => {}}
          />
          <p className="draw-land-words" aria-live="polite">
            {words.text}
          </p>
          <div className="button-row">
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
