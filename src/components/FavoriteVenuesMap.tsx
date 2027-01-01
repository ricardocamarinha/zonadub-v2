import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef } from 'react';
import { addTileLayerWithFallback } from '../lib/mapTiles';
import type { Venue } from '../types';

interface FavoriteVenuesMapProps {
  venues: Venue[];
  theme: 'dark' | 'light';
  onSelect: (venueId: string) => void;
}

function favoritePinIcon(venue: Venue) {
  return L.divIcon({
    className: 'venue-pin-wrap',
    html: `<span class="venue-pin favorite-pin" style="background:hsl(${venue.hue} 70% 42%)" title="${venue.name.replace(/"/g, '')}">★</span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 30],
  });
}

/**
 * Mini mapa pessoal do perfil: só os locais favoritados da pessoa.
 * Leve de propósito — sem controles, sem capturar a rolagem da página;
 * tocar num pino abre o local na aba Mapa. Tiles e fallback iguais aos
 * do Mapa principal (CARTO/MapTiler → OpenStreetMap).
 */
export default function FavoriteVenuesMap({ venues, theme, onSelect }: FavoriteVenuesMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.Marker[]>([]);
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      zoomControl: false,
      attributionControl: true,
      dragging: false,
      scrollWheelZoom: false,
      doubleClickZoom: false,
      touchZoom: false,
      keyboard: false,
    }).setView([-23.55, -46.63], 11);
    mapRef.current = map;
    const raf = requestAnimationFrame(() => map.invalidateSize());
    return () => {
      cancelAnimationFrame(raf);
      map.remove();
      mapRef.current = null;
      markersRef.current = [];
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    return addTileLayerWithFallback(map, theme);
  }, [theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current = venues.map((venue) =>
      L.marker([venue.lat, venue.lng], {
        icon: favoritePinIcon(venue),
        title: venue.name,
        keyboard: false,
      })
        .addTo(map)
        .on('click', () => onSelectRef.current(venue.id)),
    );
    map.invalidateSize();
    if (venues.length === 1) {
      map.setView([venues[0].lat, venues[0].lng], 14);
    } else if (venues.length > 1) {
      map.fitBounds(
        L.latLngBounds(venues.map((venue) => [venue.lat, venue.lng] as [number, number])),
        { padding: [30, 30], maxZoom: 14 },
      );
    }
  }, [venues]);

  return (
    <div
      ref={containerRef}
      className="favorite-map-canvas"
      role="img"
      aria-label={`Mini mapa com ${venues.length} ${venues.length === 1 ? 'local favorito' : 'locais favoritos'}`}
    />
  );
}
