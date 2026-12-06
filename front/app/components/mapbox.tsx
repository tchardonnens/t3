import "mapbox-gl/dist/mapbox-gl.css";
import Map, { Layer, MapLayerMouseEvent, MapRef, Marker, NavigationControl, Popup, Source } from "react-map-gl";
import { GeoJSONSource } from "mapbox-gl";
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Site } from "../types/sites";
import { PLACE_TYPES, PlaceType } from "../enums/place-type";
import { Bounds, boundsOf, fetchRoute, MapSite, photo } from "../lib/sites";
import { usePrefetchSite } from "../lib/use-prefetch";

export type Focus = { bounds: Bounds } | { center: [number, number] } | { france: true };

type Props = {
  mode: 'explore' | 'plan';
  sites: MapSite[];
  selected: number | null;
  onSelect: (id: number) => void;
  onBounds: (b: Bounds) => void;
  focus: Focus | null;
  trip: Site[];
  tripSelected: number | null;
};

const PRIMARY = '#1d4ed8';
const FRANCE = { longitude: 2.4, latitude: 46.6, zoom: 4.8 };
const FONT = ['DIN Pro Medium', 'Arial Unicode MS Regular'];
const FLY = { duration: 1400, curve: 1.5, essential: false }; // non-essential: skipped when the OS asks for reduced motion
const hovered = ['boolean', ['feature-state', 'hover'], false];

// Straight-line span of the day, to walk short days and drive long ones.
function spanKm(points: Site[]) {
  const lats = points.map(p => p.lat), lngs = points.map(p => p.lng);
  const dLat = Math.max(...lats) - Math.min(...lats);
  const dLng = (Math.max(...lngs) - Math.min(...lngs)) * Math.cos(lats[0] * Math.PI / 180);
  return Math.hypot(dLat, dLng) * 111;
}

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function MapView({ mode, sites, selected, onSelect, onBounds, focus, trip, tripSelected }: Props) {
  const mapRef = useRef<MapRef>(null);
  const [loaded, setLoaded] = useState(false);
  const [labelsBelow, setLabelsBelow] = useState<string>();
  const [peek, setPeek] = useState<MapSite | null>(null);
  const [cursor, setCursor] = useState('');
  const hoverId = useRef<number | null>(null);
  const prefetch = usePrefetchSite();
  const profile = trip.length > 1 && spanKm(trip) >= 5 ? 'driving' : 'walking';

  const byId = useMemo(() => new globalThis.Map(sites.map(s => [s.id, s])), [sites]);
  const geojson = useMemo(() => ({
    type: 'FeatureCollection' as const,
    features: sites.map(s => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [s.lng, s.lat] },
      properties: { id: s.id, name: s.name },
    })),
  }), [sites]);
  const selectedSite = selected === null ? undefined : byId.get(selected);
  const ready = loaded && sites.length > 0;

  const reportBounds = () => {
    const b = mapRef.current?.getBounds();
    if (b) onBounds([[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]]);
  };

  const onLoad = () => {
    const map = mapRef.current!.getMap();
    // Shops and restaurants from the base style compete with the sites for attention.
    for (const id of ['poi-label', 'transit-label']) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none');
    setLabelsBelow(map.getStyle().layers?.find(l => l.type === 'symbol')?.id);
    setLoaded(true);
    reportBounds();
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;
    // A site is shown tilted, so its neighbourhood's buildings stand up; areas are shown flat.
    if ('bounds' in focus) map.fitBounds(focus.bounds, { padding: 60, maxZoom: 14, pitch: 0, ...FLY, duration: 1000 });
    else if ('center' in focus) map.flyTo({ center: focus.center, zoom: Math.max(map.getZoom(), 16), pitch: 45, ...FLY });
    else map.flyTo({ center: [FRANCE.longitude, FRANCE.latitude], zoom: FRANCE.zoom, pitch: 0, ...FLY });
  }, [focus]);

  const { data: route } = useQuery({
    queryKey: ['route', profile, trip.map(p => p.id)],
    queryFn: () => fetchRoute(profile, trip),
    enabled: mode === 'plan' && trip.length > 1,
    staleTime: Infinity,
  });

  useEffect(() => {
    if (mode === 'plan' && trip.length > 0) mapRef.current?.fitBounds(boundsOf(trip), { padding: 80, maxZoom: 15, ...FLY, duration: 1000 });
  }, [mode, trip]);

  useEffect(() => {
    const stop = tripSelected === null ? undefined : trip[tripSelected];
    if (stop) mapRef.current?.flyTo({ center: [stop.lng, stop.lat], zoom: 15, ...FLY });
  }, [tripSelected, trip]);

  // Draws the route from its start to its end.
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!route || !map || reducedMotion()) return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, now - start) / 1200); // the first frame can be stamped before `start`
      if (map.getLayer('route')) map.setPaintProperty('route', 'line-trim-offset', [1 - (1 - t) ** 3, 1]);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [route]);

  const setHover = (id: number | null) => {
    const map = mapRef.current?.getMap();
    if (!map?.getSource('sites') || hoverId.current === id) return;
    if (hoverId.current !== null) map.setFeatureState({ source: 'sites', id: hoverId.current }, { hover: false });
    if (id !== null) map.setFeatureState({ source: 'sites', id }, { hover: true });
    hoverId.current = id;
  };

  const move = (e: MapLayerMouseEvent) => {
    const f = e.features?.[0];
    const site = f && !f.properties?.cluster ? byId.get(f.properties?.id) : undefined;
    setHover(site?.id ?? null);
    setPeek(site ?? null);
    setCursor(f ? 'pointer' : '');
    if (site) prefetch(site);
  };

  const leave = () => {
    setHover(null);
    setPeek(null);
    setCursor('');
  };

  const click = (e: MapLayerMouseEvent) => {
    const f = e.features?.[0];
    if (!f) return;
    if (f.properties?.cluster) {
      const source = mapRef.current?.getSource('sites') as GeoJSONSource;
      const center = (f.geometry as GeoJSON.Point).coordinates as [number, number];
      source.getClusterExpansionZoom(f.properties.cluster_id, (err, zoom) => {
        if (!err && zoom != null) mapRef.current?.easeTo({ center, zoom: zoom + 0.5, duration: 700, essential: false });
      });
    } else {
      setPeek(null);
      onSelect(f.properties?.id);
    }
  };

  return (
    <div className="relative h-full w-full bg-[#f6f6f4]">
      <Map
        ref={mapRef}
        mapboxAccessToken={process.env.MAPBOX_ACCESS_TOKEN}
        initialViewState={FRANCE}
        style={{ width: "100%", height: "100%" }}
        mapStyle="mapbox://styles/mapbox/light-v11"
        interactiveLayerIds={mode === 'explore' ? ['clusters', 'points'] : []}
        onClick={click}
        onMouseMove={move}
        onMouseLeave={leave}
        cursor={cursor}
        onLoad={onLoad}
        onMoveEnd={reportBounds}
        dragRotate={false}
      >
        {loaded && (
          <Layer id="buildings-3d" type="fill-extrusion" source="composite" source-layer="building" minzoom={14} beforeId={labelsBelow}
            filter={['==', 'extrude', 'true']}
            paint={{
              'fill-extrusion-color': '#e6e6e3',
              'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14, 0, 15.5, ['get', 'height']],
              'fill-extrusion-base': ['get', 'min_height'],
              'fill-extrusion-opacity': 0.7,
            }} />
        )}

        {mode === 'explore' && (
          <Source id="sites" type="geojson" data={geojson} cluster clusterMaxZoom={11} clusterRadius={48} promoteId="id">
            <Layer id="clusters" type="circle" filter={['has', 'point_count']}
              paint={{
                'circle-color': '#000',
                'circle-opacity': ready ? 0.85 : 0,
                'circle-opacity-transition': { duration: 600 },
                'circle-radius': ['step', ['get', 'point_count'], 14, 20, 18, 100, 23, 500, 29],
                'circle-stroke-color': '#fff', 'circle-stroke-width': 2.5,
                'circle-stroke-opacity': ready ? 1 : 0,
              }} />
            <Layer id="cluster-count" type="symbol" filter={['has', 'point_count']}
              layout={{ 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 11, 'text-font': FONT }}
              paint={{ 'text-color': '#fff', 'text-opacity': ready ? 1 : 0 }} />
            <Layer id="points" type="circle" filter={['!', ['has', 'point_count']]}
              paint={{
                'circle-color': ['case', hovered, PRIMARY, '#000'],
                'circle-radius': ['interpolate', ['linear'], ['zoom'], 8, ['case', hovered, 7, 4.5], 15, ['case', hovered, 9, 6]],
                'circle-radius-transition': { duration: 150 },
                'circle-color-transition': { duration: 150 },
                'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5,
                'circle-opacity': ready ? 1 : 0,
                'circle-opacity-transition': { duration: 600 },
              }} />
            <Layer id="labels" type="symbol" minzoom={12} filter={['!', ['has', 'point_count']]}
              layout={{
                'text-field': ['get', 'name'], 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10.5, 16, 12.5], 'text-font': FONT,
                'text-anchor': 'top', 'text-offset': [0, 0.8], 'text-max-width': 10, 'text-optional': true,
              }}
              paint={{
                'text-color': ['case', hovered, PRIMARY, '#000'], 'text-halo-color': '#fff', 'text-halo-width': 1.5,
                'text-opacity': ['interpolate', ['linear'], ['zoom'], 12, 0, 12.6, 1],
              }} />
          </Source>
        )}

        {mode === 'explore' && peek && peek.id !== selected && (
          <Popup longitude={peek.lng} latitude={peek.lat} offset={12} closeButton={false} closeOnClick={false} className="peek" maxWidth="240px">
            <div className="flex items-center gap-2.5 p-2 pr-3 motion-safe:animate-drop-in">
              {peek.image && <img key={peek.id} src={photo(peek.image, 160)} alt="" onError={e => { e.currentTarget.hidden = true; }} className="h-10 w-10 shrink-0 rounded object-cover" />}
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium leading-snug text-black">{peek.name}</p>
                <p className="truncate text-[11px] text-black/55">{PLACE_TYPES[peek.type as PlaceType]?.label.replace(/s$/, '')} · {peek.city}</p>
              </div>
            </div>
          </Popup>
        )}

        {mode === 'explore' && selectedSite && (
          <Marker longitude={selectedSite.lng} latitude={selectedSite.lat}>
            <div className="relative h-4 w-4">
              <span className="absolute inset-0 rounded-full bg-primary motion-safe:animate-ring" aria-hidden />
              <div className="relative h-4 w-4 rounded-full border-[3px] border-white bg-primary shadow-md" />
            </div>
          </Marker>
        )}

        {mode === 'plan' && trip.length > 1 && route && (
          <Source id="route" type="geojson" data={route} lineMetrics>
            <Layer id="route-casing" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }}
              paint={{ 'line-color': '#fff', 'line-width': 7, 'line-opacity': 0.9 }} />
            <Layer id="route" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }}
              paint={{ 'line-color': PRIMARY, 'line-width': 3.5 }} />
          </Source>
        )}
        {mode === 'plan' && trip.map((p, i) => (
          <Marker key={p.id} longitude={p.lng} latitude={p.lat}>
            <div title={p.name} style={{ animationDelay: `${i * 70}ms` }}
              className={`grid h-6 w-6 place-items-center rounded-full border-2 border-white text-[11px] font-semibold text-white shadow transition-transform duration-200 motion-safe:animate-fade-in ${tripSelected === i ? 'scale-125 bg-primary' : 'bg-black'}`}>
              {i + 1}
            </div>
          </Marker>
        ))}
        <NavigationControl position="top-right" showCompass={false} />
      </Map>
      {!ready && mode === 'explore' && (
        <div className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="rounded-full bg-white px-3 py-1.5 text-xs font-medium text-black/60 shadow-sm motion-safe:animate-pulse">Loading places…</span>
        </div>
      )}
      {mode === 'plan' && trip.length > 1 && (
        <span className="absolute left-3 top-3 rounded bg-white px-2 py-1 text-xs font-medium shadow-sm motion-safe:animate-fade-in">
          {profile === 'walking' ? 'Walking' : 'Driving'} route
        </span>
      )}
    </div>
  );
}
