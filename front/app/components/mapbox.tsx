import "mapbox-gl/dist/mapbox-gl.css";
import Map, { Layer, MapLayerMouseEvent, MapRef, Marker, NavigationControl, Source } from "react-map-gl";
import { GeoJSONSource } from "mapbox-gl";
import { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { Site } from "../types/sites";
import { Bounds, boundsOf, MapSite } from "../lib/sites";

export type Focus = { bounds: Bounds } | { center: [number, number] } | { france: true };

type Props = {
  mode: 'explore' | 'plan';
  sites: MapSite[];
  types: string[];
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

// Straight-line span of the day, to walk short days and drive long ones.
function spanKm(points: Site[]) {
  const lats = points.map(p => p.lat), lngs = points.map(p => p.lng);
  const dLat = Math.max(...lats) - Math.min(...lats);
  const dLng = (Math.max(...lngs) - Math.min(...lngs)) * Math.cos(lats[0] * Math.PI / 180);
  return Math.hypot(dLat, dLng) * 111;
}

export default function MapView({ mode, sites, types, selected, onSelect, onBounds, focus, trip, tripSelected }: Props) {
  const mapRef = useRef<MapRef>(null);
  const [route, setRoute] = useState(null);
  const [cursor, setCursor] = useState('');
  const profile = trip.length > 1 && spanKm(trip) >= 5 ? 'driving' : 'walking';

  const geojson = useMemo(() => ({
    type: 'FeatureCollection' as const,
    features: sites.filter(s => types.includes(s.type)).map(s => ({
      type: 'Feature' as const,
      geometry: { type: 'Point' as const, coordinates: [s.lng, s.lat] },
      properties: { id: s.id, name: s.name },
    })),
  }), [sites, types]);
  const selectedSite = sites.find(s => s.id === selected);

  const reportBounds = () => {
    const b = mapRef.current?.getBounds();
    if (b) onBounds([[b.getWest(), b.getSouth()], [b.getEast(), b.getNorth()]]);
  };

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focus) return;
    if ('bounds' in focus) map.fitBounds(focus.bounds, { padding: 60, maxZoom: 14 });
    else if ('center' in focus) map.flyTo({ center: focus.center, zoom: Math.max(map.getZoom(), 15) });
    else map.flyTo({ center: [FRANCE.longitude, FRANCE.latitude], zoom: FRANCE.zoom });
  }, [focus]);

  useEffect(() => {
    setRoute(null);
    if (mode !== 'plan' || trip.length === 0) return;
    mapRef.current?.fitBounds(boundsOf(trip), { padding: 80, maxZoom: 15 });
    if (trip.length < 2) return;
    const coordinates = trip.map(p => `${p.lng},${p.lat}`).join(';');
    axios.get(`https://api.mapbox.com/directions/v5/mapbox/${profile}/${coordinates}`, {
      params: { geometries: 'geojson', access_token: process.env.MAPBOX_ACCESS_TOKEN },
    }).then(r => setRoute(r.data.routes[0]?.geometry ?? null)).catch(console.error);
  }, [mode, trip, profile]);

  useEffect(() => {
    const stop = tripSelected === null ? undefined : trip[tripSelected];
    if (stop) mapRef.current?.flyTo({ center: [stop.lng, stop.lat], zoom: 15 });
  }, [tripSelected, trip]);

  const click = (e: MapLayerMouseEvent) => {
    const f = e.features?.[0];
    if (!f) return;
    if (f.properties?.cluster) {
      const source = mapRef.current?.getSource('sites') as GeoJSONSource;
      const center = (f.geometry as GeoJSON.Point).coordinates as [number, number];
      source.getClusterExpansionZoom(f.properties.cluster_id, (err, zoom) => {
        if (!err && zoom != null) mapRef.current?.easeTo({ center, zoom });
      });
    } else {
      onSelect(f.properties?.id);
    }
  };

  return (
    <div className="relative h-full w-full">
      <Map
        ref={mapRef}
        mapboxAccessToken={process.env.MAPBOX_ACCESS_TOKEN}
        initialViewState={FRANCE}
        style={{ width: "100%", height: "100%" }}
        mapStyle="mapbox://styles/mapbox/light-v11"
        interactiveLayerIds={mode === 'explore' ? ['clusters', 'points'] : []}
        onClick={click}
        onMouseEnter={() => setCursor('pointer')}
        onMouseLeave={() => setCursor('')}
        cursor={cursor}
        onLoad={reportBounds}
        onMoveEnd={reportBounds}
      >
        {mode === 'explore' && (
          <Source id="sites" type="geojson" data={geojson} cluster clusterMaxZoom={11} clusterRadius={45}>
            <Layer id="clusters" type="circle" filter={['has', 'point_count']}
              paint={{
                'circle-color': '#000',
                'circle-radius': ['step', ['get', 'point_count'], 13, 20, 17, 100, 22, 500, 28],
                'circle-stroke-color': '#fff', 'circle-stroke-width': 2,
              }} />
            <Layer id="cluster-count" type="symbol" filter={['has', 'point_count']}
              layout={{ 'text-field': ['get', 'point_count_abbreviated'], 'text-size': 11, 'text-font': FONT }}
              paint={{ 'text-color': '#fff' }} />
            <Layer id="points" type="circle" filter={['!', ['has', 'point_count']]}
              paint={{ 'circle-color': '#000', 'circle-radius': 5, 'circle-stroke-color': '#fff', 'circle-stroke-width': 1.5 }} />
            <Layer id="labels" type="symbol" minzoom={12} filter={['!', ['has', 'point_count']]}
              layout={{
                'text-field': ['get', 'name'], 'text-size': 11, 'text-font': FONT,
                'text-anchor': 'top', 'text-offset': [0, 0.7], 'text-max-width': 10, 'text-optional': true,
              }}
              paint={{ 'text-color': '#000', 'text-halo-color': '#fff', 'text-halo-width': 1.5 }} />
          </Source>
        )}
        {mode === 'explore' && selectedSite && (
          <Marker longitude={selectedSite.lng} latitude={selectedSite.lat}>
            <div className="h-4 w-4 rounded-full border-[3px] border-white bg-primary shadow-md" />
          </Marker>
        )}

        {mode === 'plan' && route && (
          <Source id="route" type="geojson" data={route}>
            <Layer id="route" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }}
              paint={{ 'line-color': PRIMARY, 'line-width': 3 }} />
          </Source>
        )}
        {mode === 'plan' && trip.map((p, i) => (
          <Marker key={p.id} longitude={p.lng} latitude={p.lat}>
            <div title={p.name}
              className={`grid h-6 w-6 place-items-center rounded-full border-2 border-white text-[11px] font-semibold text-white shadow ${tripSelected === i ? 'bg-primary' : 'bg-black'}`}>
              {i + 1}
            </div>
          </Marker>
        ))}
        <NavigationControl position="top-right" showCompass={false} />
      </Map>
      {mode === 'plan' && trip.length > 1 && (
        <span className="absolute left-3 top-3 rounded bg-white px-2 py-1 text-xs font-medium shadow-sm">
          {profile === 'walking' ? 'Walking' : 'Driving'} route
        </span>
      )}
    </div>
  );
}
