import "mapbox-gl/dist/mapbox-gl.css";
import Map, { GeolocateControl, Layer, MapRef, Marker, NavigationControl, Source } from "react-map-gl";
import { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import { Site } from "../types/sites";

type Props = { points: Site[], selected: number | null, onSelect: (i: number) => void };

// Straight-line span of the day, to walk short days and drive long ones.
function spanKm(points: Site[]) {
  const lats = points.map(p => p.lat), lngs = points.map(p => p.lng);
  const dLat = Math.max(...lats) - Math.min(...lats);
  const dLng = (Math.max(...lngs) - Math.min(...lngs)) * Math.cos(lats[0] * Math.PI / 180);
  return Math.hypot(dLat, dLng) * 111;
}

export default function MapboxMap({ points, selected, onSelect }: Props) {
  const mapRef = useRef<MapRef>(null);
  const [route, setRoute] = useState(null);
  const bounds = useMemo(() => {
    const lngs = points.map(p => p.lng), lats = points.map(p => p.lat);
    return [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]] as [[number, number], [number, number]];
  }, [points]);
  const profile = spanKm(points) < 5 ? 'walking' : 'driving';

  useEffect(() => {
    setRoute(null);
    if (points.length < 2) return;
    const coordinates = points.map(p => `${p.lng},${p.lat}`).join(';');
    axios.get(`https://api.mapbox.com/directions/v5/mapbox/${profile}/${coordinates}`, {
      params: { geometries: 'geojson', access_token: process.env.MAPBOX_ACCESS_TOKEN },
    }).then(r => setRoute(r.data.routes[0]?.geometry ?? null)).catch(console.error);
  }, [points, profile]);

  useEffect(() => {
    if (selected === null || !points[selected]) return;
    mapRef.current?.flyTo({ center: [points[selected].lng, points[selected].lat], zoom: 15 });
  }, [selected, points]);

  return (
    <div className="relative h-full w-full overflow-hidden rounded-2xl border border-stone-200 dark:border-stone-800">
      <Map
        ref={mapRef}
        mapboxAccessToken={process.env.MAPBOX_ACCESS_TOKEN}
        initialViewState={points.length > 1
          ? { bounds, fitBoundsOptions: { padding: 60, maxZoom: 15 } }
          : { longitude: points[0].lng, latitude: points[0].lat, zoom: 14 }}
        style={{ width: "100%", height: "100%" }}
        mapStyle="mapbox://styles/tom78/clikblx6900g801r06zf71lyi"
      >
        {route && (
          <Source id="route" type="geojson" data={route}>
            <Layer id="route" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }}
              paint={{ 'line-color': '#6d28d9', 'line-width': 5, 'line-opacity': 0.8 }} />
          </Source>
        )}
        {points.map((p, i) => (
          <Marker key={p.id} longitude={p.lng} latitude={p.lat} onClick={e => { e.originalEvent.stopPropagation(); onSelect(i); }}>
            <div title={p.name}
              className={`grid place-items-center h-8 w-8 rounded-full font-bold text-white shadow-md border-2 border-white cursor-pointer ${selected === i ? 'bg-amber-500 scale-125' : 'bg-violet-700'}`}>
              {i + 1}
            </div>
          </Marker>
        ))}
        <NavigationControl position="top-right" />
        <GeolocateControl position="top-right" positionOptions={{ enableHighAccuracy: true }} />
      </Map>
      <span className="absolute bottom-2 left-2 rounded-full bg-white/90 text-stone-700 text-xs px-2 py-1">
        {points.length > 1 ? `${profile === 'walking' ? '🚶 Walking' : '🚗 Driving'} route` : 'One stop'}
      </span>
    </div>
  );
}
