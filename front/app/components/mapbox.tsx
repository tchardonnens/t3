import "mapbox-gl/dist/mapbox-gl.css";
import Map, { Layer, MapRef, Marker, NavigationControl, Source } from "react-map-gl";
import { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { Site } from "../types/sites";

type Props = { points: Site[], selected: number | null, onSelect: (i: number) => void };

const PRIMARY = '#1d4ed8';
const FRANCE = { longitude: 2.4, latitude: 46.6, zoom: 4.8 };

// Straight-line span of the day, to walk short days and drive long ones.
function spanKm(points: Site[]) {
  const lats = points.map(p => p.lat), lngs = points.map(p => p.lng);
  const dLat = Math.max(...lats) - Math.min(...lats);
  const dLng = (Math.max(...lngs) - Math.min(...lngs)) * Math.cos(lats[0] * Math.PI / 180);
  return Math.hypot(dLat, dLng) * 111;
}

function initialView(points: Site[]) {
  if (points.length === 0) return FRANCE;
  if (points.length === 1) return { longitude: points[0].lng, latitude: points[0].lat, zoom: 14 };
  const lngs = points.map(p => p.lng), lats = points.map(p => p.lat);
  return {
    bounds: [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]] as [[number, number], [number, number]],
    fitBoundsOptions: { padding: 80, maxZoom: 15 },
  };
}

export default function MapboxMap({ points, selected, onSelect }: Props) {
  const mapRef = useRef<MapRef>(null);
  const [route, setRoute] = useState(null);
  const profile = points.length > 1 && spanKm(points) >= 5 ? 'driving' : 'walking';

  useEffect(() => {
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
    <div className="relative h-full w-full">
      <Map
        ref={mapRef}
        mapboxAccessToken={process.env.MAPBOX_ACCESS_TOKEN}
        initialViewState={initialView(points)}
        style={{ width: "100%", height: "100%" }}
        mapStyle="mapbox://styles/mapbox/light-v11"
      >
        {route && (
          <Source id="route" type="geojson" data={route}>
            <Layer id="route" type="line" layout={{ 'line-join': 'round', 'line-cap': 'round' }}
              paint={{ 'line-color': PRIMARY, 'line-width': 3 }} />
          </Source>
        )}
        {points.map((p, i) => (
          <Marker key={p.id} longitude={p.lng} latitude={p.lat} onClick={e => { e.originalEvent.stopPropagation(); onSelect(i); }}>
            <div title={p.name}
              className={`grid h-6 w-6 cursor-pointer place-items-center rounded-full border-2 border-white text-[11px] font-semibold text-white shadow ${selected === i ? 'bg-primary' : 'bg-black'}`}>
              {i + 1}
            </div>
          </Marker>
        ))}
        <NavigationControl position="top-right" showCompass={false} />
      </Map>
      {points.length > 1 && (
        <span className="absolute left-3 top-3 rounded bg-white px-2 py-1 text-xs font-medium shadow-sm">
          {profile === 'walking' ? 'Walking' : 'Driving'} route
        </span>
      )}
    </div>
  );
}
