import { useEffect } from 'react';
import { Circle, CircleMarker, MapContainer, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';

function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => { map.setView([lat, lng], map.getZoom()); }, [lat, lng, map]);
  return null;
}
function ClickToMove({ onPick }: { onPick?: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick?.(Number(e.latlng.lat.toFixed(6)), Number(e.latlng.lng.toFixed(6))) });
  return null;
}

export default function MapPicker({ lat, lng, radius, onPick, height = 280, points = [] }: {
  lat: number; lng: number; radius: number; onPick?: (lat: number, lng: number) => void; height?: number;
  points?: { lat: number; lng: number; ok: boolean }[];
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-line" style={{ height }}>
      <MapContainer center={[lat, lng]} zoom={16} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
        <TileLayer attribution='&copy; OpenStreetMap contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <Circle center={[lat, lng]} radius={radius} pathOptions={{ color: '#1D4ED8', fillColor: '#1D4ED8', fillOpacity: 0.12, weight: 2 }} />
        <CircleMarker center={[lat, lng]} radius={7} pathOptions={{ color: '#FFFFFF', fillColor: '#1D4ED8', fillOpacity: 1, weight: 3 }} />
        {points.map((p, i) => <CircleMarker key={i} center={[p.lat, p.lng]} radius={6} pathOptions={{ color: '#FFFFFF', fillColor: p.ok ? '#047857' : '#B91C1C', fillOpacity: 1, weight: 2 }} />)}
        <Recenter lat={lat} lng={lng} />
        <ClickToMove onPick={onPick} />
      </MapContainer>
    </div>
  );
}
