import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin, Search } from 'lucide-react';
import { Button, Input } from '../ui/Primitives.tsx';

const DEFAULT_COLOMBIA_CENTER = { lat: 4.711, lng: -74.0721 }; // Bogotá D.C.

interface PinPickerProps {
  latitude: number;
  longitude: number;
  onLocationChange: (next: {
    lat: number;
    lng: number;
    formattedAddress?: string;
  }) => void;
}

interface NominatimResult {
  place_id: number;
  display_name: string;
  lat: string;
  lon: string;
}

function createBotanicalPinIcon(): L.DivIcon {
  return L.divIcon({
    className: 'surco-osm-pin',
    html: `<div style="width:30px;height:30px;border-radius:50% 50% 50% 0;background:#1b5e3a;border:3px solid #ffffff;transform:rotate(-45deg);box-shadow:0 4px 12px rgba(0,0,0,0.28);display:flex;align-items:center;justify-content:center;"><div style="width:8px;height:8px;border-radius:50%;background:#ffffff;transform:rotate(45deg);"></div></div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
  });
}

export function FreeMapPinPicker({ latitude, longitude, onLocationChange }: PinPickerProps) {
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  const onChangeRef = useRef(onLocationChange);
  onChangeRef.current = onLocationChange;

  const [query, setQuery] = useState('');
  const [results, setResults] = useState<NominatimResult[]>([]);
  const [searching, setSearching] = useState(false);

  const safeLat = Number.isFinite(latitude) ? latitude : DEFAULT_COLOMBIA_CENTER.lat;
  const safeLng = Number.isFinite(longitude) ? longitude : DEFAULT_COLOMBIA_CENTER.lng;

  // Initialize free OpenStreetMap Leaflet map (zero API keys, zero billing)
  useEffect(() => {
    const container = mapContainerRef.current;
    if (!container || mapRef.current) return;

    const map = L.map(container, {
      center: [safeLat, safeLng],
      zoom: 14,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    const marker = L.marker([safeLat, safeLng], {
      draggable: true,
      icon: createBotanicalPinIcon(),
    }).addTo(map);

    marker.on('dragend', () => {
      const pos = marker.getLatLng();
      onChangeRef.current({
        lat: Number(pos.lat.toFixed(6)),
        lng: Number(pos.lng.toFixed(6)),
      });
    });

    map.on('click', (ev: L.LeafletMouseEvent) => {
      marker.setLatLng(ev.latlng);
      onChangeRef.current({
        lat: Number(ev.latlng.lat.toFixed(6)),
        lng: Number(ev.latlng.lng.toFixed(6)),
      });
    });

    mapRef.current = map;
    markerRef.current = marker;

    // Ensure proper tile sizing inside animated BottomSheet/Modal
    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 220);

    return () => {
      window.clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Sync external coordinate changes (GPS / search selection) to map & marker
  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    const current = markerRef.current.getLatLng();
    if (
      Math.abs(current.lat - safeLat) > 0.00001 ||
      Math.abs(current.lng - safeLng) > 0.00001
    ) {
      markerRef.current.setLatLng([safeLat, safeLng]);
      mapRef.current.setView([safeLat, safeLng], Math.max(mapRef.current.getZoom(), 15), {
        animate: true,
      });
    }
  }, [safeLat, safeLng]);

  // Free OpenStreetMap Nominatim search scoped to Colombia
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setResults([]);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        setSearching(true);
        const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=co&limit=5&addressdetails=0&q=${encodeURIComponent(trimmed)}`;
        const res = await fetch(url, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          setResults([]);
          return;
        }
        const data = (await res.json()) as NominatimResult[];
        setResults(Array.isArray(data) ? data : []);
      } catch {
        setResults([]);
      } finally {
        setSearching(false);
      }
    }, 400);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const handleGeolocate = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onLocationChange({
          lat: Number(pos.coords.latitude.toFixed(6)),
          lng: Number(pos.coords.longitude.toFixed(6)),
        });
      },
      () => {
        // User denied geolocation; keep current pin
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1 min-w-0">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--fg-muted)]"
            aria-hidden="true"
          />
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar dirección, barrio o municipio en Colombia..."
            className="pl-10"
            aria-label="Buscar dirección en el mapa"
          />
          {searching && (
            <p className="mt-1 text-xs text-[var(--fg-muted)]">Buscando coincidencias...</p>
          )}
          {results.length > 0 && (
            <ul className="absolute left-0 right-0 top-full z-[1000] mt-1.5 max-h-56 overflow-y-auto rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-elevated)] shadow-[var(--shadow-overlay)] divide-y divide-[var(--border-hairline)]">
              {results.map((item) => (
                <li key={item.place_id}>
                  <button
                    type="button"
                    onClick={() => {
                      onLocationChange({
                        lat: Number(Number(item.lat).toFixed(6)),
                        lng: Number(Number(item.lon).toFixed(6)),
                        formattedAddress: item.display_name,
                      });
                      setQuery('');
                      setResults([]);
                    }}
                    className="flex w-full min-h-[44px] items-center gap-2.5 px-3.5 py-2.5 text-left text-sm text-[var(--fg-primary)] hover:bg-[var(--bg-subtle)] cursor-pointer"
                  >
                    <MapPin className="w-4 h-4 text-[var(--brand-primary)] shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.display_name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Button variant="outline" size="md" onClick={handleGeolocate}>
          <LocateFixed className="w-4 h-4" />
          Mi ubicación
        </Button>
      </div>

      <div
        ref={mapContainerRef}
        className="relative z-0 h-[260px] sm:h-[300px] w-full overflow-hidden rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-subtle)]"
        aria-label="Mapa interactivo OpenStreetMap para seleccionar punto de entrega"
      />

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fg-muted)]">
        <span>Toca el mapa o arrastra el pin verde para precisar el punto exacto de entrega.</span>
        <span className="font-mono-tabular text-[var(--fg-secondary)]">
          {safeLat.toFixed(6)}, {safeLng.toFixed(6)}
        </span>
      </div>
    </div>
  );
}
