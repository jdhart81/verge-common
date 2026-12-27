'use client';

import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { GeoJSONSource, Map as LibreMap, Marker } from 'maplibre-gl';
import { Button } from '@/components/ui/button';
import { boundaryFeatures } from '@/lib/boundary-editor.mjs';
type Point = number[];
import { browserTimeZone, mapStart } from '@/lib/map-start.mjs';
import { PHOTO_SOURCE } from '@/lib/land-overlay.mjs';
import mapContent from '@/content/land-map.json';
import {
  LOCATE_LABEL,
  LOCATE_NOTE,
  LOCATE_UNAVAILABLE,
  LOCATE_ZOOM,
  MARKER_DOT_PX,
  PHOTO_BUTTON_NOTE,
  REMOVE_CORNER_LABEL,
  TOUCH_TARGET_PX,
  clickAfterDrag,
  tapAddsCorner,
  tapGate,
} from '@/lib/draw-land.mjs';
import { PHOTO_OUTSIDE, surveyCovers } from '@/lib/coverage.mjs';
import {
  PARCELS_BEFORE,
  PARCELS_DRAFT,
  PARCELS_LABEL,
  PARCELS_OUTSIDE,
  PARCELS_ZOOM,
  PARCEL_MIN_ZOOM,
  chosenNote,
  outlineAt,
  outlineForDraft,
  parcelBox,
  parcelQuery,
  parcelSource,
  parcelsFromAnswer,
  parcelsNote,
} from '@/lib/public-parcels.mjs';
type Outline = { ring: Point[]; holes: number; pieces: number };

type Props = {
  points: Point[];
  // The parcel's latest saved boundary, drawn dashed so the map opens on the land.
  reference?: Point[];
  // A corner of another boundary in the same co-op: where to open when this parcel has none.
  near?: Point;
  drawing: boolean;
  // DP1: offer an aerial photo under the outline, loaded only when asked for.
  photoToggle?: boolean;
  // PH1 to PH3 (lib/draw-land.mjs): taps add corners only zoomed in and only as single taps,
  // and a "Go to my location" button sits under the map.
  tapToDraw?: boolean;
  // PH1: told true when a tap is refused for the zoom, false once zoomed in far enough.
  onZoomHint?: (shown: boolean) => void;
  // ZH1: told whether the map is too far out to draw, when it opens and after each zoom.
  onTooFarOut?: (tooFarOut: boolean) => void;
  disabled: boolean;
  focus: { point: Point; request: number; zoom?: number } | null;
  onAdd: (point: Point) => void;
  onMove: (index: number, point: Point) => void;
  onSelect: (index: number) => void;
  // RC1: the chosen corner, or -1. With onRemove, a button under the map removes it.
  selected?: number;
  onRemove?: (index: number) => void;
  // PP1 to PP7 (lib/public-parcels.mjs): offer public parcel lines to start the outline from.
  // Called with the chosen outline as boundary text, only while there are no corners.
  onOutline?: (text: string) => void;
  // ZH1: words shown right under the map, above its buttons, so a phone shows both at once.
  under?: ReactNode;
  // a corridor sketch drawn inside the outline; it stays in this browser like the outline
  corridor?: unknown;
  // LV1 (docs/LAND_MAP.md): land and corridor the person may see, drawn under the outline
  land?: GeoJSON.FeatureCollection;
  onPick?: (id: string) => void;
  // what the corners make: an area (the default), an open line or a single place
  shape?: 'area' | 'line' | 'point';
  // LV2: the browser's own locate button keeps following while it is on and the map is open
  follow?: boolean;
  label?: string;
};

export function BoundaryMap(props: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LibreMap | null>(null);
  const latest = useRef(props);
  const markers = useRef<Marker[]>([]);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [openedOn, setOpenedOn] = useState('');
  const [photo, setPhoto] = useState(false);
  const [photoOutside, setPhotoOutside] = useState(false);
  const [locateFailed, setLocateFailed] = useState(false);
  // PP4: fetched outlines live here, in this browser, and nowhere else.
  const outlines = useRef<Outline[]>([]);
  const [choosing, setChoosing] = useState(false);
  const [parcelBusy, setParcelBusy] = useState(false);
  const [parcelWords, setParcelWords] = useState('');
  const choosingNow = useRef(false);
  // RC2: when the last drag of a corner ended
  const dragEnded = useRef<number | null>(null);
  useLayoutEffect(() => {
    choosingNow.current = choosing;
  }, [choosing]);
  const showParcels = async () => {
    const m = map.current;
    if (!m || !latest.current.onOutline) return;
    const centre = m.getCenter();
    const source = parcelSource([centre.lng, centre.lat]);
    // PP3: no request where no source covers; PP6: never over corners the member placed
    if (!source) return setParcelWords(PARCELS_OUTSIDE);
    if (latest.current.points.length) return setParcelWords(PARCELS_DRAFT);
    if (m.getZoom() < PARCEL_MIN_ZOOM) return setParcelWords(PARCELS_ZOOM);
    setParcelBusy(true);
    setParcelWords('Asking for the parcel outlines…');
    try {
      const response = await fetch(
        parcelQuery(source, parcelBox([centre.lng, centre.lat])),
      );
      if (!response.ok) throw new Error('refused');
      const answer = parcelsFromAnswer(await response.json());
      outlines.current = answer.outlines as Outline[];
      const data = {
        type: 'FeatureCollection',
        features: outlines.current.map((o) => ({
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: [...o.ring, o.ring[0]] },
        })),
      } as Parameters<GeoJSONSource['setData']>[0];
      if (map.current !== m) return;
      const existing = m.getSource('parcels') as GeoJSONSource | undefined;
      if (existing) void existing.setData(data);
      else {
        m.addSource('parcels', {
          type: 'geojson',
          data,
          attribution: source.credit,
        });
        m.addLayer(
          {
            id: 'parcels-line',
            type: 'line',
            source: 'parcels',
            paint: { 'line-color': '#b45309', 'line-width': 1.5 },
          },
          'boundary-fill',
        );
      }
      setChoosing(outlines.current.length > 0);
      setParcelWords(parcelsNote(source, answer));
    } catch {
      setParcelWords(
        'The parcel map did not answer. Try again, or draw your outline by tapping its corners.',
      );
    } finally {
      setParcelBusy(false);
    }
  };
  const hideParcels = () => {
    outlines.current = [];
    setChoosing(false);
    void (
      map.current?.getSource('parcels') as GeoJSONSource | undefined
    )?.setData({
      type: 'FeatureCollection',
      features: [],
    });
  };
  useLayoutEffect(() => {
    latest.current = props;
  }, [props]);

  useEffect(() => {
    let cancelled = false;
    let instance: LibreMap | null = null;
    let resize: ResizeObserver | null = null;
    // PH2: a tap is held briefly so a double-tap or a pinch never drops a corner.
    const gate = tapGate({
      onTap: (point: Point) => {
        if (!cancelled && latest.current.drawing && !latest.current.disabled)
          latest.current.onAdd(point);
      },
    });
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
        const points = latest.current.points;
        // Where the map opens: lib/map-start.mjs (MS1–MS5). Read locally; nothing is sent.
        const opening = mapStart({
          points,
          reference: latest.current.reference,
          near: latest.current.near,
          timeZone: browserTimeZone(),
        });
        if (!cancelled) setOpenedOn(opening.source);
        instance = new lib.Map({
          container: container.current,
          style: 'https://tiles.openfreemap.org/styles/liberty',
          center: [opening.center[0], opening.center[1]],
          zoom: opening.zoom,
          renderWorldCopies: false,
          attributionControl: { compact: false },
        });
        map.current = instance;
        // ZH1: nobody has to tap to find out that the map is too far out
        const reportZoom = () => {
          if (!cancelled && instance)
            latest.current.onTooFarOut?.(
              !tapAddsCorner({ zoom: instance.getZoom() }),
            );
        };
        reportZoom();
        instance.on('zoomend', reportZoom);
        instance.addControl(new lib.NavigationControl(), 'top-right');
        const locate = new lib.GeolocateControl({
          positionOptions: { enableHighAccuracy: true },
          trackUserLocation: latest.current.follow === true,
        });
        instance.addControl(locate, 'top-right');
        locate.on('error', () =>
          setError(
            'Location is unavailable. Pan the map or enter coordinates instead.',
          ),
        );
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
            data: boundaryFeatures([]) as Parameters<
              GeoJSONSource['setData']
            >[0],
          });
          instance.addLayer({
            id: 'boundary-fill',
            type: 'fill',
            source: 'boundary',
            filter: ['==', '$type', 'Polygon'],
            paint: { 'fill-color': '#315a48', 'fill-opacity': 0.2 },
          });
          instance.addLayer({
            id: 'boundary-line',
            type: 'line',
            source: 'boundary',
            filter: ['==', '$type', 'LineString'],
            paint: { 'line-color': '#193628', 'line-width': 3 },
          });
          instance.addSource('corridor', {
            type: 'geojson',
            data: corridorFeature(latest.current.corridor),
          });
          instance.addLayer(
            {
              id: 'corridor-fill',
              type: 'fill',
              source: 'corridor',
              paint: { 'fill-color': '#17513b', 'fill-opacity': 0.65 },
            },
            'boundary-line',
          );
          instance.addSource('reference', {
            type: 'geojson',
            data: referenceFeature(latest.current.reference),
          });
          instance.addLayer({
            id: 'reference-line',
            type: 'line',
            source: 'reference',
            paint: {
              'line-color': '#193628',
              'line-width': 2,
              'line-dasharray': [2, 2],
            },
          });
          if (latest.current.land) addLand(instance, latest.current.land);
          const start = points.length
            ? points
            : (latest.current.reference ?? []);
          if (start.length > 1) fit(instance, start);
          setReady(true);
        });
        instance.on('click', (event) => {
          // RC2: the click a browser sends as a corner is let go is not a tap on the map
          if (clickAfterDrag(dragEnded.current, performance.now())) return;
          const point = [event.lngLat.wrap().lng, event.lngLat.lat];
          // PP5, PP6: while choosing, a tap picks a public outline and never adds a corner
          if (choosingNow.current) {
            if (latest.current.disabled || latest.current.points.length) return;
            const index = outlineAt(outlines.current, point);
            if (index < 0)
              return setParcelWords(
                'No public outline there. Tap inside one of the orange outlines, or stop and draw your own.',
              );
            try {
              const draft = outlineForDraft(outlines.current[index]);
              latest.current.onOutline?.(draft.text);
              hideParcels();
              // show the whole of what was chosen, as Fit boundary would
              if (instance) fit(instance, draft.points as Point[]);
              setParcelWords(chosenNote(draft));
            } catch (e) {
              setParcelWords((e as Error).message);
            }
            return;
          }
          if (!latest.current.drawing && latest.current.onPick && instance?.getLayer('land-fill')) {
            // a mark is small, so a tap near one counts; marks come before the land under them
            const { x, y } = event.point;
            const near = instance.queryRenderedFeatures([[x - 12, y - 12], [x + 12, y + 12]], { layers: ['mark-dot', 'land-line'] }).find((f) => ['mark', 'tree'].includes(String(f.properties.who)));
            const id = (near ?? instance.queryRenderedFeatures(event.point, { layers: ['land-fill'] })[0])?.properties.id;
            if (id) latest.current.onPick(String(id));
            return;
          }
          if (!latest.current.drawing || latest.current.disabled) return;
          if (!latest.current.tapToDraw) return latest.current.onAdd(point);
          // PH1: below DRAW_MIN_ZOOM a tap only says to zoom in
          if (!instance || !tapAddsCorner({ zoom: instance.getZoom() })) {
            gate.cancel();
            latest.current.onZoomHint?.(true);
            return;
          }
          gate.tap(point);
        });
        // PH2: a double-tap, a pinch or a second finger drops the tap being held
        instance.on('dblclick', () => gate.cancel());
        instance.on('zoomstart', (event) => {
          if (event.originalEvent) gate.cancel();
        });
        instance.on('touchstart', (event) => {
          if (event.originalEvent.touches.length > 1) gate.cancel();
        });
        instance.on('zoomend', () => {
          if (instance && tapAddsCorner({ zoom: instance.getZoom() }))
            latest.current.onZoomHint?.(false);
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
      gate.cancel();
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
      (props.shape === 'line' && props.points.length > 1
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: props.points } }
        : boundaryFeatures(props.points)) as Parameters<GeoJSONSource['setData']>[0],
    );
    instance.getCanvas().style.cursor = choosing
      ? 'pointer'
      : props.drawing && !props.disabled
        ? 'crosshair'
        : '';
    markers.current.forEach((marker) => marker.remove());
    markers.current = [];
    void import('maplibre-gl').then(({ Marker }) => {
      if (cancelled) return;
      markers.current = props.points.map((point, index) => {
        // PH4: a finger-sized hit area around the same small dot
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('aria-label', `Select corner ${index + 1}`);
        button.style.cssText = `width:${TOUCH_TARGET_PX}px;height:${TOUCH_TARGET_PX}px;display:grid;place-items:center;padding:0;border:0;background:transparent;cursor:pointer`;
        const dot = document.createElement('span');
        dot.textContent = String(index + 1);
        dot.style.cssText = `width:${MARKER_DOT_PX}px;height:${MARKER_DOT_PX}px;box-sizing:border-box;display:grid;place-items:center;border-radius:50%;background:#fff;color:#193628;border:2px solid #193628;font-size:12px;font-weight:bold`;
        button.appendChild(dot);
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          if (clickAfterDrag(dragEnded.current, performance.now())) return;
          latest.current.onSelect(index);
        });
        markChosen(button, index, latest.current.selected);
        const marker = new Marker({
          element: button,
          draggable: !props.disabled,
        })
          .setLngLat([point[0], point[1]])
          .addTo(instance);
        marker.on('dragend', () => {
          dragEnded.current = performance.now();
          const location = marker.getLngLat().wrap();
          // Reset immediately if a move is rejected; accepted moves arrive through props.
          const original = latest.current.points[index];
          if (original) marker.setLngLat([original[0], original[1]]);
          if (!latest.current.disabled)
            latest.current.onMove(index, [location.lng, location.lat]);
        });
        return marker;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [props.points, props.drawing, props.disabled, props.shape, ready, choosing]);

  // RC1: show which corner is chosen without rebuilding the markers, which would lose the focus
  useEffect(() => {
    markers.current.forEach((marker, index) =>
      markChosen(marker.getElement(), index, props.selected),
    );
  }, [props.selected]);

  useEffect(() => {
    if (!ready || !map.current) return;
    void (
      map.current.getSource('reference') as GeoJSONSource | undefined
    )?.setData(referenceFeature(props.reference));
  }, [props.reference, ready]);

  useEffect(() => {
    if (ready && props.land)
      void (map.current?.getSource('land') as GeoJSONSource | undefined)?.setData(props.land);
  }, [props.land, ready]);

  const corridorText = props.corridor ? JSON.stringify(props.corridor) : '';
  useEffect(() => {
    if (!ready || !map.current) return;
    void (
      map.current.getSource('corridor') as GeoJSONSource | undefined
    )?.setData(corridorFeature(corridorText ? JSON.parse(corridorText) : null));
  }, [corridorText, ready]);

  // DP1, DP2: the photo source is added the first time it is asked for, under the outline.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    if (photo && !m.getSource('photo')) {
      m.addSource('photo', {
        type: 'raster',
        tiles: [PHOTO_SOURCE.tiles],
        tileSize: 256,
        maxzoom: PHOTO_SOURCE.maxZoom,
        attribution: PHOTO_SOURCE.attribution,
      });
      m.addLayer({ id: 'photo', type: 'raster', source: 'photo' }, m.getLayer('land-fill') ? 'land-fill' : 'boundary-fill');
    } else if (m.getLayer('photo'))
      m.setLayoutProperty('photo', 'visibility', photo ? 'visible' : 'none');
  }, [photo, ready]);
  useEffect(() => {
    if (ready && props.focus)
      map.current?.flyTo({
        center: [props.focus.point[0], props.focus.point[1]],
        zoom: props.focus.zoom ?? 17,
      });
  }, [props.focus, ready]);

  const chosen = props.selected ?? -1;
  return (
    <div className="mt-4">
      <div
        ref={container}
        className="boundary-map-canvas w-full overflow-hidden rounded-xl border"
        aria-label={props.label ?? 'Private parcel boundary map'}
      />
      {props.onRemove && chosen >= 0 && (
        <Button
          type="button"
          variant="outline"
          className="draw-land-remove-corner"
          disabled={props.disabled}
          data-remove-corner
          onClick={() => {
            props.onRemove?.(chosen);
            // the button goes away with the corner; keep a keyboard user at the map
            map.current?.getCanvas().focus({ preventScroll: true });
          }}
        >
          {REMOVE_CORNER_LABEL}
        </Button>
      )}
      {props.under}
      <div className="flex flex-wrap gap-2 mt-2">
        {(!props.land || props.points.length > 0) && (
          <Button
            type="button"
            variant="outline"
            disabled={!ready || !(props.points.length || props.reference?.length)}
            onClick={() =>
              map.current &&
              fit(
                map.current,
                props.points.length ? props.points : (props.reference ?? []),
              )
            }
          >
            Fit boundary
          </Button>
        )}
        {props.photoToggle && (
          <Button
            type="button"
            variant={photo ? 'default' : 'outline'}
            aria-pressed={photo}
            disabled={!ready}
            onClick={() => {
              // CV4: no photo is asked for where the Survey has none
              const centre = map.current?.getCenter();
              const here = !!centre && surveyCovers([centre.lng, centre.lat]);
              setPhotoOutside(!photo && !here);
              if (photo || here) setPhoto(!photo);
            }}
          >
            {photo ? 'Street map' : 'Aerial photo'}
          </Button>
        )}
        {props.onOutline && (
          <Button
            type="button"
            variant={choosing ? 'default' : 'outline'}
            aria-pressed={choosing}
            disabled={!ready || parcelBusy || props.disabled}
            data-parcel-lines
            onClick={() => {
              if (choosing) {
                hideParcels();
                setParcelWords('');
              } else void showParcels();
            }}
          >
            {choosing ? 'Stop choosing a parcel line' : PARCELS_LABEL}
          </Button>
        )}
        {error && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              outlines.current = [];
              setChoosing(false);
              setParcelWords('');
              setReady(false);
              setPhoto(false);
              setError('');
              setAttempt((n) => n + 1);
            }}
          >
            Retry map
          </Button>
        )}
      </div>
      {props.tapToDraw && (
        <div className="draw-land-locate" data-locate>
          {/* PH3: the browser asks for the location only after this press; it is never sent */}
          <Button
            type="button"
            variant="outline"
            className="draw-land-locate-button"
            disabled={!ready}
            onClick={() => {
              setLocateFailed(false);
              if (!navigator.geolocation) return setLocateFailed(true);
              navigator.geolocation.getCurrentPosition(
                (position) =>
                  map.current?.flyTo({
                    center: [
                      position.coords.longitude,
                      position.coords.latitude,
                    ],
                    zoom: LOCATE_ZOOM,
                  }),
                () => setLocateFailed(true),
                { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
              );
            }}
          >
            {LOCATE_LABEL}
          </Button>
          <p className="small">{LOCATE_NOTE}</p>
          {locateFailed && (
            <output className="small block" data-locate-failed>
              {LOCATE_UNAVAILABLE}
            </output>
          )}
        </div>
      )}
      {props.onOutline && (
        <p className="small" aria-live="polite" data-parcel-note>
          {parcelWords || PARCELS_BEFORE}
        </p>
      )}
      {props.photoToggle && !photo && (
        <p className="small" data-photo-note>
          {photoOutside ? PHOTO_OUTSIDE : PHOTO_BUTTON_NOTE}
        </p>
      )}
      {!ready && !error && (
        <output className="small block">Loading background map…</output>
      )}
      {ready && !props.land && !props.points.length && openedOn === 'region' && (
        <p className="small" data-map-opened="region">
          The map opened on your part of the world, from this device&apos;s time
          zone. Nothing was sent. Zoom in to your land, or use the locate
          button on the map.
        </p>
      )}
      {ready && !props.land && !props.points.length && openedOn === 'world' && (
        <p className="small" data-map-opened="world">
          Zoom in to your land, or use the locate button on the map.
        </p>
      )}
      {ready && !props.land && !props.points.length && openedOn === 'near' && (
        <p className="small" data-map-opened="near">
          The map opened near land this co-op has already mapped.
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </div>
  );
}

// RC1: a chosen corner is filled in, and says so to a screen reader. Where nothing can be chosen
// (selected is undefined) the marker is left as it was.
function markChosen(
  button: HTMLElement,
  index: number,
  selected: number | undefined,
) {
  if (selected === undefined) return;
  const chosen = index === selected;
  button.setAttribute('aria-pressed', String(chosen));
  const dot = button.firstElementChild as HTMLElement | null;
  if (!dot) return;
  dot.style.background = chosen ? '#193628' : '#fff';
  dot.style.color = chosen ? '#fff' : '#193628';
}

// LV1: the same colors as the phone apps (content/land-map.json)
function addLand(map: LibreMap, data: GeoJSON.FeatureCollection) {
  const { colors } = mapContent;
  const who = (['match', ['get', 'who'], 'mine', colors.mine, 'record', colors.record, 'mark', colors.mark, 'tree', colors.tree, colors.shown] as unknown) as string;
  map.addSource('land', { type: 'geojson', data });
  map.addLayer({ id: 'land-fill', type: 'fill', source: 'land', filter: ['all', ['!=', ['get', 'who'], 'corridor'], ['==', ['geometry-type'], 'Polygon']], paint: { 'fill-color': who, 'fill-opacity': 0.25 } }, 'boundary-fill');
  map.addLayer({ id: 'land-corridor', type: 'fill', source: 'land', filter: ['==', ['get', 'who'], 'corridor'], paint: { 'fill-color': colors.corridor, 'fill-opacity': 0.55 } }, 'boundary-fill');
  map.addLayer({ id: 'terrain-halo', type: 'line', source: 'land', filter: ['in', ['get', 'who'], ['literal', ['contour', 'water']]], paint: { 'line-color': colors.line, 'line-width': 3.5, 'line-opacity': 0.55 } }, 'boundary-fill');
  map.addLayer({ id: 'terrain-contour', type: 'line', source: 'land', filter: ['==', ['get', 'who'], 'contour'], paint: { 'line-color': colors.contour, 'line-width': 1.2 } }, 'boundary-fill');
  map.addLayer({ id: 'terrain-water', type: 'line', source: 'land', filter: ['==', ['get', 'who'], 'water'], paint: { 'line-color': colors.water, 'line-width': 2.5 } }, 'boundary-fill');
  map.addLayer({ id: 'land-halo', type: 'line', source: 'land', filter: ['!', ['in', ['get', 'who'], ['literal', ['corridor', 'contour', 'water']]]], paint: { 'line-color': colors.line, 'line-width': 5, 'line-opacity': 0.8 } }, 'boundary-fill');
  map.addLayer({ id: 'land-line', type: 'line', source: 'land', filter: ['!', ['in', ['get', 'who'], ['literal', ['corridor', 'contour', 'water']]]], paint: { 'line-color': who, 'line-width': 2.5 } }, 'boundary-fill');
  // LT4, LT5: contours thin with their height on them, water by how much land drains through it
  map.addLayer({ id: 'mark-dot', type: 'circle', source: 'land', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-color': who, 'circle-radius': 7, 'circle-stroke-color': colors.line, 'circle-stroke-width': 2.5 } }, 'boundary-fill');
  // a dot's name sits under it; other names sit on the land
  const name = (id: string, point: boolean) => map.addLayer({ id, type: 'symbol', source: 'land', minzoom: 12, filter: ['all', ['!=', ['get', 'name'], ''], [point ? '==' : '!=', ['geometry-type'], 'Point']], layout: { 'text-field': ['get', 'name'], 'text-font': ['Noto Sans Regular'], 'text-size': 14, ...(point ? { 'text-anchor': 'top', 'text-offset': [0, 0.7] } : {}) }, paint: { 'text-color': '#142d24', 'text-halo-color': '#ffffff', 'text-halo-width': 2 } }, 'boundary-fill');
  name('land-name', false); name('mark-name', true);
  map.addLayer({ id: 'contour-label', type: 'symbol', source: 'land', minzoom: 14, filter: ['==', ['get', 'who'], 'contour'], layout: { 'symbol-placement': 'line', 'text-field': ['get', 'label'], 'text-font': ['Noto Sans Regular'], 'text-size': 11 }, paint: { 'text-color': colors.contour, 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 } }, 'boundary-fill');
}

function corridorFeature(geometry: unknown) {
  return {
    type: 'FeatureCollection' as const,
    features: geometry
      ? [
          {
            type: 'Feature' as const,
            properties: {},
            geometry: geometry as GeoJSON.Polygon,
          },
        ]
      : [],
  };
}

function referenceFeature(reference: Point[] | undefined) {
  return {
    type: 'FeatureCollection' as const,
    features:
      reference && reference.length > 1
        ? [
            {
              type: 'Feature' as const,
              properties: {},
              geometry: {
                type: 'LineString' as const,
                coordinates: [...reference, reference[0]],
              },
            },
          ]
        : [],
  };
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
