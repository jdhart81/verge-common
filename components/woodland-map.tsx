'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { browserTimeZone, mapStart } from '@/lib/map-start.mjs';
import type { GeoJSONSource, Map as LibreMap, Marker } from 'maplibre-gl';
import { Button } from '@/components/ui/button';
import { featurePoints } from '@/lib/woodland-editor.mjs';
import {
  propertyText,
  type WoodlandFeature,
  type MapFeature,
  type WoodlandLayers,
} from './woodland-map-editor';

type Point = number[];
/** Public forest blocks and roads, and the joins last read, drawn under the co-op's own layers (FL6, JN2). */
export type ForestOnMap = {
  blocks: { rings: Point[][] }[];
  roads: { line: Point[]; highway?: boolean }[];
  joins?: { at: Point; gapM: number; roads: number }[];
  places?: { at: Point; kind?: string }[];
  /** TI5: the links that would tie woodlots off the plan back in. */
  ties?: { line: Point[]; second?: boolean }[];
};
type Props = {
  points: Point[];
  drawing: boolean;
  disabled: boolean;
  layers: WoodlandLayers;
  treatments: WoodlandFeature[];
  parcels: WoodlandFeature[];
  loss: MapFeature[];
  /** Routes and areas of corridor uses and facts, and a shape being drawn (optional). */
  routes?: WoodlandFeature[];
  /** Public parcel outlines kept with the landscape: context, drawn thin and unlabelled (CX8). */
  context?: Point[][];
  forest?: ForestOnMap | null;
  /** Label shapes with their name alone, and nothing where there is none (the guided drawing). */
  namesOnly?: boolean;
  onAdd: (point: Point) => void;
  onMove: (index: number, point: Point) => void;
  onSelect: (index: number) => void;
};

export function WoodlandMap(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const latest = useRef(props);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  useLayoutEffect(() => {
    latest.current = props;
  }, [props]);

  useEffect(() => {
    let cancelled = false;
    let instance: LibreMap | null = null;
    let resize: ResizeObserver | null = null;
    const slowMessage =
      'The background map is taking too long to load. You can keep editing coordinates, retry, or turn off the map.';
    const loadingTimeout = setTimeout(() => {
      if (!cancelled) setError(slowMessage);
    }, 15000);
    void (async () => {
      try {
        const lib = await import('maplibre-gl');
        const { default: workerUrl } =
          await import('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url');
        await import('maplibre-gl/dist/maplibre-gl.css');
        if (cancelled || !container.current) return;
        // MapLibre's computed relative worker URL cannot survive Vite chunk naming.
        lib.setWorkerUrl(workerUrl);
        const points = allPoints(latest.current);
        // An empty corridor map opens on the member's region, not the world
        // (lib/map-start.mjs MS1–MS5). Read locally; nothing is sent.
        const opening = mapStart({ points, timeZone: browserTimeZone() });
        instance = new lib.Map({
          container: container.current,
          style: 'https://tiles.openfreemap.org/styles/liberty',
          center: [opening.center[0], opening.center[1]],
          zoom: opening.zoom,
          renderWorldCopies: false,
          attributionControl: { compact: false },
        });
        map.current = instance;
        instance.addControl(new lib.NavigationControl(), 'top-right');
        instance.on('error', () => {
          clearTimeout(loadingTimeout);
          setError(
            'The background map could not fully load. Your draft is still available below. Retry or turn off the map to continue with coordinates.',
          );
        });
        instance.once('load', () => {
          clearTimeout(loadingTimeout);
          setError((current) => (current === slowMessage ? '' : current));
        });
        instance.once('style.load', () => {
          if (cancelled || !instance) return;
          instance.addSource('boundary', {
            type: 'geojson',
            data: mapFeatures(latest.current) as Parameters<
              GeoJSONSource['setData']
            >[0],
          });
          const styles: [string, string, number[]][] = [
            ['forestBlocks', '#2f6b45', [1, 0]],
            ['publicRoads', '#6b7280', [1, 0]],
            ['publicHighways', '#374151', [1, 0]],
            ['context', '#b45309', [1, 0]],
            ['coreAreas', '#235b35', [1, 0]],
            ['retained', '#8b6c15', [6, 2]],
            ['roads', '#353535', [2, 2]],
            ['water', '#176da5', [6, 2, 1, 2]],
            ['streams', '#0b5d8f', [1, 0]],
            ['connectors', '#6b4aa0', [8, 2, 1, 2]],
            ['treatments', '#a63aa6', [1, 2]],
            ['parcels', '#555555', [2, 4]],
            ['routes', '#c2410c', [1, 0]],
            ['woodlotTies', '#0b7f86', [1, 0]],
            ['woodlotSecondWays', '#0b7f86', [3, 2]],
            ['loss', '#df2424', [5, 2]],
          ];
          for (const [layer, color, dash] of styles) {
            instance.addLayer({
              id: layer + '-fill',
              type: 'fill',
              source: 'boundary',
              filter: [
                'all',
                ['==', '$type', 'Polygon'],
                ['==', 'editor_layer', layer],
              ],
              paint: {
                'fill-color': color,
                'fill-opacity':
                  layer === 'loss'
                    ? 0.45
                    : layer === 'context'
                      ? 0
                      : layer === 'forestBlocks'
                        ? 0.1
                        : 0.15,
              },
            });
            instance.addLayer({
              id: layer + '-line',
              type: 'line',
              source: 'boundary',
              filter: [
                'all',
                ['!=', '$type', 'Point'],
                ['==', 'editor_layer', layer],
              ],
              paint: {
                'line-color': color,
                'line-width':
                  layer === 'loss' || layer === 'routes'
                    ? 4
                    : layer === 'streams'
                      ? 3
                      : layer === 'context' ||
                          layer === 'forestBlocks' ||
                          layer === 'publicRoads'
                        ? 1
                        : 2,
                'line-dasharray': dash,
              },
            });
          }
          instance.addLayer({
            id: 'crossings-ring',
            type: 'circle',
            source: 'boundary',
            filter: [
              'all',
              ['==', '$type', 'Point'],
              ['!in', 'editor_layer', 'forestJoins', 'forestPlaces'],
            ],
            paint: {
              'circle-radius': 7,
              'circle-color': '#fff',
              'circle-stroke-color': '#333',
              'circle-stroke-width': 3,
            },
          });
          // JN2: places two forest blocks come close (dots) and the joins to look at first (rings)
          instance.addLayer({
            id: 'forest-places',
            type: 'circle',
            source: 'boundary',
            filter: ['==', 'editor_layer', 'forestPlaces'],
            paint: { 'circle-radius': 4, 'circle-color': '#be185d' },
          });
          instance.addLayer({
            id: 'forest-joins',
            type: 'circle',
            source: 'boundary',
            filter: ['==', 'editor_layer', 'forestJoins'],
            paint: {
              'circle-radius': 11,
              'circle-color': 'rgba(255,255,255,0.35)',
              'circle-stroke-color': '#be185d',
              'circle-stroke-width': 3.5,
            },
          });
          instance.addLayer({
            id: 'feature-labels',
            type: 'symbol',
            source: 'boundary',
            layout: {
              'text-field': ['get', 'editor_label'],
              'text-font': ['Noto Sans Regular'],
              'text-size': 12,
              'text-offset': [0, 1.5],
            },
            paint: {
              'text-color': '#222',
              'text-halo-color': '#fff',
              'text-halo-width': 2,
            },
          });
          if (points.length > 1) fit(instance, points);
          setReady(true);
        });
        instance.on('click', (event) => {
          if (!latest.current.drawing || latest.current.disabled) return;
          latest.current.onAdd([event.lngLat.wrap().lng, event.lngLat.lat]);
        });
        resize = new ResizeObserver(() => instance?.resize());
        resize.observe(container.current);
      } catch {
        clearTimeout(loadingTimeout);
        if (!cancelled)
          setError(
            'This browser could not start the map. Use the coordinate editor or upload a boundary below.',
          );
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(loadingTimeout);
      resize?.disconnect();
      markers.current.forEach((marker) => marker.remove());
      markers.current = [];
      instance?.remove();
      map.current = null;
    };
  }, [attempt]);

  useEffect(() => {
    if (!ready || !map.current) return;
    let cancelled = false;
    const instance = map.current;
    void (instance.getSource('boundary') as GeoJSONSource)?.setData(
      mapFeatures(latest.current) as Parameters<GeoJSONSource['setData']>[0],
    );
    instance.getCanvas().style.cursor =
      props.drawing && !props.disabled ? 'crosshair' : '';
    markers.current.forEach((marker) => marker.remove());
    markers.current = [];
    void import('maplibre-gl').then(({ Marker }) => {
      if (cancelled) return;
      markers.current = props.points
        .map((point, index) => {
          if (!validPoint(point)) return null;
          const button = document.createElement('button');
          button.type = 'button';
          button.textContent = String(index + 1);
          button.setAttribute('aria-label', `Select corner ${index + 1}`);
          button.style.cssText =
            'width:28px;height:28px;border-radius:50%;background:#fff;color:#193628;border:2px solid #193628;font-size:12px;font-weight:bold;cursor:pointer';
          button.addEventListener('click', (event) => {
            event.stopPropagation();
            latest.current.onSelect(index);
          });
          const marker = new Marker({
            element: button,
            draggable: !props.disabled,
          })
            .setLngLat([point[0], point[1]])
            .addTo(instance);
          marker.on('dragend', () => {
            const location = marker.getLngLat().wrap();
            // Reset immediately if a move is rejected; accepted moves arrive through props.
            const original = latest.current.points[index];
            if (original) marker.setLngLat([original[0], original[1]]);
            if (!latest.current.disabled)
              latest.current.onMove(index, [location.lng, location.lat]);
          });
          return marker;
        })
        .filter((marker): marker is Marker => marker !== null);
    });
    return () => {
      cancelled = true;
    };
  }, [
    props.points,
    props.layers,
    props.treatments,
    props.parcels,
    props.loss,
    props.routes,
    props.context,
    props.forest,
    props.drawing,
    props.disabled,
    ready,
  ]);

  return (
    <div className="mt-4">
      <div
        ref={container}
        className="h-[420px] w-full overflow-hidden rounded-xl border"
        aria-label="Private woodland map"
        data-loss-feature-count={props.loss.length}
        data-forest-blocks={props.forest?.blocks.length ?? 0}
        data-forest-roads={props.forest?.roads.length ?? 0}
        data-forest-joins={props.forest?.joins?.length ?? 0}
        data-forest-places={props.forest?.places?.length ?? 0}
        data-woodlot-ties={props.forest?.ties?.length ?? 0}
      />
      <div className="flex flex-wrap gap-2 mt-2">
        <Button
          type="button"
          variant="outline"
          disabled={!ready || !allPoints(props).length}
          onClick={() => map.current && fit(map.current, allPoints(props))}
        >
          Fit to features
        </Button>
        {error && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setReady(false);
              setError('');
              setAttempt((n) => n + 1);
            }}
          >
            Retry map
          </Button>
        )}
      </div>
      {!ready && !error && (
        <output className="small block">Loading background map…</output>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </div>
  );
}

function fit(map: LibreMap, points: Point[]) {
  if (!points.length) return;
  map.fitBounds(
    [
      [
        Math.min(...points.map((p) => p[0])),
        Math.min(...points.map((p) => p[1])),
      ],
      [
        Math.max(...points.map((p) => p[0])),
        Math.max(...points.map((p) => p[1])),
      ],
    ],
    { padding: 45, maxZoom: 18, duration: 400 },
  );
}

function allPoints(props: Props): Point[] {
  return [
    ...Object.values(props.layers).flat(),
    ...props.treatments,
    ...props.parcels,
    ...(props.routes ?? []),
  ]
    .flatMap((f) => featurePoints(f))
    .concat(props.points)
    .filter(validPoint);
}
function mapFeatures(props: Props) {
  const features = Object.entries({
    ...props.layers,
    treatments: props.treatments,
    parcels: props.parcels,
    loss: props.loss,
    routes: props.routes ?? [],
  }).flatMap(([layer, list]) =>
    list.flatMap((f) => {
      let geometry = f.geometry;
      if (!Array.isArray(geometry.coordinates)) return [];
      const pointsForMap =
        geometry.type === 'MultiPolygon'
          ? geometry.coordinates.flat(2)
          : geometry.type === 'Polygon'
            ? geometry.coordinates.flat()
            : featurePoints(f);
      if (pointsForMap.some((point: number[]) => !validPoint(point))) return [];
      if (geometry.type === 'Point' && geometry.coordinates.length !== 2)
        return [];
      if (geometry.type === 'LineString' && geometry.coordinates.length < 2)
        return [];
      if (
        geometry.type === 'Polygon' &&
        (geometry.coordinates[0]?.length ?? 0) < 4
      ) {
        const points = featurePoints(f);
        if (points.length < 2) return [];
        geometry = { type: 'LineString', coordinates: points };
      }
      return [
        {
          ...f,
          geometry,
          properties: {
            ...f.properties,
            editor_layer: layer,
            editor_label: props.namesOnly
              ? propertyText(f.properties.name)
              : layer +
                ': ' +
                (propertyText(f.properties.name) ||
                  propertyText(f.properties.dfm_id)),
          },
        },
      ];
    }),
  );
  // CX8: context outlines carry no label and no property but the layer they are drawn in
  const context = (props.context ?? []).map((ring) => ({
    type: 'Feature',
    properties: { editor_layer: 'context', editor_label: '' },
    geometry: { type: 'LineString', coordinates: [...ring, ring[0]] },
  }));
  return {
    type: 'FeatureCollection',
    features: [...forestFeatures(props.forest), ...context, ...features],
  };
}

/** FL6, JN2: the public layers and the joins as map features: no label on a block or a road. */
export function forestFeatures(forest: ForestOnMap | null | undefined) {
  if (!forest) return [];
  const plain = (editor_layer: string, geometry: unknown, editor_label = '') => ({
    type: 'Feature',
    properties: { editor_layer, editor_label },
    geometry,
  });
  return [
    ...forest.blocks.map((b) =>
      plain('forestBlocks', { type: 'Polygon', coordinates: b.rings }),
    ),
    ...forest.roads.map((r) =>
      plain(r.highway ? 'publicHighways' : 'publicRoads', {
        type: 'LineString',
        coordinates: r.line,
      }),
    ),
    ...(forest.ties ?? []).map((t) =>
      plain(t.second ? 'woodlotSecondWays' : 'woodlotTies', {
        type: 'LineString',
        coordinates: t.line,
      }),
    ),
    ...(forest.places ?? []).map((p) =>
      plain('forestPlaces', { type: 'Point', coordinates: p.at }),
    ),
    ...(forest.joins ?? []).map((j) =>
      plain(
        'forestJoins',
        { type: 'Point', coordinates: j.at },
        `join: ${Math.round(j.gapM)} m, ${j.roads === 0 ? 'no road' : j.roads === 1 ? '1 road' : j.roads + ' roads'}`,
      ),
    ),
  ];
}

function validPoint(p: number[]): boolean {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    Math.abs(p[0]) <= 180 &&
    Math.abs(p[1]) <= 90
  );
}
