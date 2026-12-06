'use client';
// "From above": the layout drawn over an aerial photo of the member's own land
// (lib/land-overlay.mjs, AB1-AB5). Nothing loads until the member asks.
import { useEffect, useRef, useState } from 'react';
import type { GeoJSONSource, Map as LibreMap } from 'maplibre-gl';
import { Button } from '@/components/ui/button';
import {
  PHOTO_NOTICE,
  overlayFeatures,
  photoStyle,
  pixelsFor,
} from '@/lib/land-overlay.mjs';

type Overlay = {
  collection: GeoJSON.FeatureCollection;
  bounds: [[number, number], [number, number]];
  latitude: number;
};

// A width in metres as a line width that stays true at every zoom.
const metres = (latitude: number, sign = 1) => [
  'interpolate',
  ['exponential', 2],
  ['zoom'],
  10,
  ['*', sign * pixelsFor(1, 10, latitude), ['get', 'widthM']],
  22,
  ['*', sign * pixelsFor(1, 22, latitude), ['get', 'widthM']],
];

export function LandFromAbove({
  placement,
  frame,
  title,
  ready,
}: {
  placement?: unknown;
  frame?: unknown;
  title: string;
  // A layout already on the map, such as a woodlot corridor from the DFM engine.
  ready?: unknown;
}) {
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const [asked, setAsked] = useState(false);
  const [error, setError] = useState('');
  const overlay = (ready ?? overlayFeatures(placement, frame)) as Overlay | null;
  const data = overlay ? JSON.stringify(overlay.collection) : '';
  const latitude = overlay?.latitude ?? 0;
  const corner = overlay ? overlay.bounds.flat().join() : '';

  useEffect(() => {
    if (!asked || !data || !box.current) return;
    let cancelled = false;
    let instance: LibreMap | null = null;
    void (async () => {
      try {
        const lib = await import('maplibre-gl');
        const { default: workerUrl } =
          await import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url');
        await import('maplibre-gl/dist/maplibre-gl.css');
        if (cancelled || !box.current) return;
        lib.setWorkerUrl(workerUrl);
        const [w, s, e, n] = corner.split(',').map(Number);
        instance = new lib.Map({
          container: box.current,
          style: photoStyle() as never,
          bounds: [
            [w, s],
            [e, n],
          ],
          fitBoundsOptions: { padding: 36 },
          renderWorldCopies: false,
          attributionControl: { compact: false },
        });
        map.current = instance;
        instance.addControl(new lib.NavigationControl(), 'top-right');
        instance.on('error', () =>
          setError(
            'The aerial photos could not fully load. Your plan is still shown in the drawing below.',
          ),
        );
        instance.once('load', () => {
          if (cancelled || !instance) return;
          instance.addSource('plan', {
            type: 'geojson',
            data: JSON.parse(data),
          });
          instance.addLayer({
            id: 'network',
            type: 'fill',
            source: 'plan',
            filter: ['==', ['get', 'kind'], 'network'],
            paint: { 'fill-color': '#cfe3d3', 'fill-opacity': 0.45 },
          });
          instance.addLayer({
            id: 'corridor',
            type: 'fill',
            source: 'plan',
            filter: ['==', ['get', 'kind'], 'corridor'],
            paint: { 'fill-color': '#17513b', 'fill-opacity': 0.6 },
          });
          instance.addLayer({
            id: 'hedge-inner',
            type: 'line',
            source: 'plan',
            filter: ['all', ['==', ['get', 'kind'], 'hedge'], ['==', ['get', 'side'], -1]],
            paint: {
              'line-color': '#2f7d55',
              'line-opacity': 0.75,
              'line-width': metres(latitude) as never,
              'line-offset': metres(latitude, -0.5) as never,
            },
          });
          instance.addLayer({
            id: 'hedge-outer',
            type: 'line',
            source: 'plan',
            filter: ['all', ['==', ['get', 'kind'], 'hedge'], ['==', ['get', 'side'], 1]],
            paint: {
              'line-color': '#2f7d55',
              'line-opacity': 0.75,
              'line-width': metres(latitude) as never,
              'line-offset': metres(latitude, 0.5) as never,
            },
          });
          instance.addLayer({
            id: 'rows',
            type: 'line',
            source: 'plan',
            filter: ['==', ['get', 'kind'], 'row'],
            layout: { 'line-cap': 'round' },
            paint: {
              'line-color': '#2f7d55',
              'line-opacity': 0.85,
              'line-width': metres(latitude) as never,
            },
          });
          instance.addLayer({
            id: 'field',
            type: 'line',
            source: 'plan',
            filter: ['==', ['get', 'kind'], 'field'],
            paint: {
              'line-color': '#ffffff',
              'line-width': 2.5,
              'line-dasharray': [2, 1.5],
            },
          });
        });
      } catch {
        if (!cancelled)
          setError('The map could not start. Your plan is shown in the drawing below.');
      }
    })();
    return () => {
      cancelled = true;
      instance?.remove();
      map.current = null;
    };
  }, [asked, corner, latitude]); // eslint-disable-line react-hooks/exhaustive-deps

  // A different layout on the same land: redraw the plan, keep the photo.
  useEffect(() => {
    const source = map.current?.getSource('plan') as GeoJSONSource | undefined;
    if (source && data) void source.setData(JSON.parse(data));
  }, [data]);

  if (!overlay) return null;
  if (!asked)
    return (
      <div className="above-ask" data-land-from-above="ask">
        <Button type="button" variant="outline" onClick={() => setAsked(true)}>
          See it on my land from above
        </Button>
        <p className="small">{PHOTO_NOTICE}</p>
      </div>
    );
  return (
    <figure className="above" data-land-from-above="map">
      <div ref={box} className="above-map" aria-label={`Aerial photo of your land with ${title} drawn on it`} />
      <figcaption className="small">
        {error ||
          `${title}, drawn to scale on a photo of your land. The dashed line is your outline. Photos can be a few years old.`}
      </figcaption>
    </figure>
  );
}
