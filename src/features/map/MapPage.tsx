import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import { nextId, useApp } from '../../app/store';
import { flyerBackground } from '../../components/FlyerCard';
import {
  GearIcon,
  InstagramIcon,
  LocateIcon,
  MapPinIcon,
  StarIcon,
  TikTokIcon,
  WhatsAppIcon,
  XIcon,
} from '../../components/icons';
import { flyerPriceLabel, normalizeSearch } from '../../lib/format';
import { formatClock, hasTemporaryPin, isTemporaryPinActive } from '../../lib/flyerEvent';
import { GeocodeError, geocodeAddress } from '../../lib/geocode';
import { uploadOrDataUrl } from '../../lib/upload';
import { isFirebaseConfigured } from '../../services/firebase/env';
import type { Flyer, Venue, Zone } from '../../types';
import '../../styles/area-map.css';

const ZONES: Zone[] = ['Centro', 'Zona Sul', 'Zona Leste', 'Zona Oeste', 'Zona Norte'];

function pinIcon(hue: number, label: string) {
  return L.divIcon({
    className: 'venue-pin-wrap',
    html: `<span class="venue-pin" style="background:hsl(${hue} 70% 42%)" title="${label.replace(/"/g, '')}">🔊</span>`,
    iconSize: [34, 34],
    iconAnchor: [17, 30],
  });
}

/** Pin temporário de evento (flyer com endereço fora do mapa): amarelo
 *  pulsante com ingresso, bem diferente do pin fixo de local. */
function eventPinIcon(label: string) {
  return L.divIcon({
    className: 'venue-pin-wrap',
    html: `<span class="event-pin" title="${label.replace(/"/g, '')}"><span>🎟️</span></span>`,
    iconSize: [38, 38],
    iconAnchor: [19, 34],
  });
}

export default function MapPage() {
  const {
    venues,
    flyers,
    me,
    addVenue,
    toggleFavoriteVenue,
    focusVenueId,
    clearFocusVenue,
    focusFlyer,
    clearFocusFlyer,
    showToast,
    theme,
    locationSharing,
    setLocationSharing,
  } = useApp();
  const mapRef = useRef<L.Map | null>(null);
  const tileRef = useRef<L.TileLayer | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [selected, setSelected] = useState<Venue | null>(null);
  const [selectedFlyer, setSelectedFlyer] = useState<Flyer | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [registerOpen, setRegisterOpen] = useState(false);
  const [mapSettingsOpen, setMapSettingsOpen] = useState(false);
  const dragStartY = useRef<number | null>(null);
  const myMarkerRef = useRef<L.CircleMarker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const watchIdRef = useRef<string | null>(null);
  const [locationActive, setLocationActive] = useState(false);
  const [locating, setLocating] = useState(false);
  const [myPosition, setMyPosition] = useState<{ lat: number; lng: number } | null>(null);

  // formulário de local (conta comercial)
  const [venueName, setVenueName] = useState('');
  const [venueAddress, setVenueAddress] = useState('');
  const [venueNeighborhood, setVenueNeighborhood] = useState('');
  const [venueZone, setVenueZone] = useState<Zone>('Zona Leste');
  const [venueType, setVenueType] = useState<Venue['type']>('Bar');
  const [venuePhoto, setVenuePhoto] = useState<string | undefined>(undefined);
  const [venuePhotoFile, setVenuePhotoFile] = useState<File | null>(null);
  const [registeringVenue, setRegisteringVenue] = useState(false);
  const [tilesFailed, setTilesFailed] = useState(false);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      zoomControl: false, // sem botões +/− (decisão do produto); zoom por gesto
      // Sem a caixa/prefixo padrão do Leaflet: só o crédito mínimo exigido
      // pelos provedores (OSM/CARTO/MapTiler), discreto via area-map.css.
      attributionControl: false,
    }).setView([-23.55, -46.63], 11);
    L.control.attribution({ prefix: false, position: 'bottomleft' }).addTo(map);

    map.on('click', () => {
      setSelected(null);
      setSelectedFlyer(null);
    }); // tocar no mapa fecha o card
    mapRef.current = map;
    // A aba pode montar durante o skeleton/transição: recalcula o tamanho
    // para os tiles e pinos caírem no lugar (sem isso o mapa abre "branco").
    const raf = requestAnimationFrame(() => map.invalidateSize());
    const timer = window.setTimeout(() => map.invalidateSize(), 350);
    const onResize = () => map.invalidateSize();
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
      window.removeEventListener('resize', onResize);
      map.remove();
      mapRef.current = null;
    };
  }, []);

  useEffect(
    () => () => {
      if (watchIdRef.current) void Geolocation.clearWatch({ id: watchIdRef.current });
    },
    [],
  );

  // Relógio da expiração: confere a cada 30s com a aba aberta (e ao abrir,
  // pelo estado inicial) quais pins temporários já passaram do horário final.
  useEffect(() => {
    setNow(new Date());
    // Sem pin temporário no mapa, o relógio nem precisa acordar a tela.
    if (!flyers.some((flyer) => hasTemporaryPin(flyer))) return;
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, [flyers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    tileRef.current?.remove();
    setTilesFailed(false);
    const maptilerKey = import.meta.env.VITE_MAPTILER_KEY as string | undefined;
    const dark = theme === 'dark';
    const primaryUrl = maptilerKey
      ? `https://api.maptiler.com/maps/${dark ? 'dataviz-dark' : 'streets-v2'}/{z}/{x}/{y}.png?key=${maptilerKey}`
      : `https://{s}.basemaps.cartocdn.com/${dark ? 'dark_all' : 'light_all'}/{z}/{x}/{y}{r}.png`;
    let errors = 0;
    let fellBack = false;
    const layer = L.tileLayer(primaryUrl, {
      maxZoom: 20,
      subdomains: 'abcd',
      attribution: maptilerKey
        ? '© MapTiler © OpenStreetMap'
        : '© OpenStreetMap © CARTO',
    });
    // Se o provedor principal falhar (rede/VPN/bloqueio no aparelho),
    // troca para os tiles padrão do OpenStreetMap em vez de tela branca.
    layer.on('tileerror', () => {
      errors += 1;
      if (fellBack || errors < 4) return;
      fellBack = true;
      layer.remove();
      const fallback = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© OpenStreetMap',
      });
      let fallbackErrors = 0;
      fallback.on('tileerror', () => {
        fallbackErrors += 1;
        if (fallbackErrors >= 4) setTilesFailed(true);
      });
      fallback.addTo(map);
      tileRef.current = fallback;
    });
    layer.addTo(map);
    tileRef.current = layer;
  }, [theme]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach((marker) => marker.remove());
    markersRef.current.clear();
    venues.forEach((venue) => {
      const marker = L.marker([venue.lat, venue.lng], { icon: pinIcon(venue.hue, venue.name) })
        .addTo(map)
        .on('click', () => {
          setSelectedFlyer(null);
          setSelected(venue);
        });
      markersRef.current.set(venue.id, marker);
    });
    // Pins temporários: só enquanto o evento não acabou. Quando o relógio
    // passa do horário final, este efeito roda de novo e o pin some.
    flyers
      .filter((flyer) => isTemporaryPinActive(flyer, now))
      .forEach((flyer) => {
        const marker = L.marker([flyer.lat!, flyer.lng!], { icon: eventPinIcon(flyer.title) })
          .addTo(map)
          .on('click', () => {
            setSelected(null);
            setSelectedFlyer(flyer);
          });
        markersRef.current.set(`flyer:${flyer.id}`, marker);
      });
  }, [venues, flyers, now]);

  // Se o pin temporário aberto expirar com o card na tela, fecha o card.
  useEffect(() => {
    if (selectedFlyer && !isTemporaryPinActive(selectedFlyer, now)) {
      setSelectedFlyer(null);
    }
  }, [selectedFlyer, now]);

  useEffect(() => {
    if (!focusVenueId) return;
    const venue = venues.find((v) => v.id === focusVenueId);
    if (venue && mapRef.current) {
      mapRef.current.flyTo([venue.lat, venue.lng], 15, { duration: 0.8 });
      setSelectedFlyer(null);
      setSelected(venue);
    }
    clearFocusVenue();
  }, [focusVenueId, venues, clearFocusVenue]);

  useEffect(() => {
    if (!focusFlyer) return;
    const flyer = flyers.find((f) => f.id === focusFlyer.id) ?? focusFlyer;
    const map = mapRef.current;
    if (map) {
      if (flyer.venueId) {
        const venue = venues.find((v) => v.id === flyer.venueId);
        if (venue) {
          map.flyTo([venue.lat, venue.lng], 15, { duration: 0.8 });
          setSelectedFlyer(null);
          setSelected(venue);
        }
      } else if (typeof flyer.lat === 'number' && typeof flyer.lng === 'number') {
        map.flyTo([flyer.lat, flyer.lng], 15, { duration: 0.8 });
        if (isTemporaryPinActive(flyer)) {
          setSelected(null);
          setSelectedFlyer(flyer);
        } else {
          // Pin expirado: mostra a região do endereço e avisa que acabou.
          setSelected(null);
          setSelectedFlyer(null);
          showToast('Esse evento já acabou — o pin temporário saiu do mapa.');
        }
      }
    }
    clearFocusFlyer();
  }, [focusFlyer, flyers, venues, clearFocusFlyer, showToast]);

  const showMyPosition = (lat: number, lng: number, accuracy: number, center: boolean) => {
    const map = mapRef.current;
    if (!map) return;
    setMyPosition({ lat, lng });
    if (myMarkerRef.current) myMarkerRef.current.setLatLng([lat, lng]);
    else {
      myMarkerRef.current = L.circleMarker([lat, lng], {
        radius: 8,
        color: '#fff',
        weight: 3,
        fillColor: '#2f7bff',
        fillOpacity: 1,
      })
        .addTo(map)
        .bindTooltip('Você está aqui');
    }
    if (accuracyCircleRef.current) {
      accuracyCircleRef.current.setLatLng([lat, lng]).setRadius(Math.max(accuracy, 10));
    } else {
      accuracyCircleRef.current = L.circle([lat, lng], {
        radius: Math.max(accuracy, 10),
        color: '#2f7bff',
        weight: 1,
        fillColor: '#2f7bff',
        fillOpacity: 0.15,
      }).addTo(map);
    }
    if (center) map.flyTo([lat, lng], Math.max(map.getZoom(), 16), { duration: 0.8 });
  };

  const stopLocation = () => {
    if (watchIdRef.current) {
      void Geolocation.clearWatch({ id: watchIdRef.current });
      watchIdRef.current = null;
    }
    myMarkerRef.current?.remove();
    accuracyCircleRef.current?.remove();
    myMarkerRef.current = null;
    accuracyCircleRef.current = null;
    setMyPosition(null);
    setLocationActive(false);
    setLocationSharing(false);
  };

  const activateLocation = async (center = true): Promise<boolean> => {
    if (locating) return false;
    setLocating(true);
    try {
      if (Capacitor.isNativePlatform()) {
        const permission = await Geolocation.requestPermissions();
        if (permission.location !== 'granted' && permission.coarseLocation !== 'granted') {
          throw new Error('permission-denied');
        }
      }
      const position = await Geolocation.getCurrentPosition({
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0,
      });
      showMyPosition(
        position.coords.latitude,
        position.coords.longitude,
        position.coords.accuracy,
        center,
      );
      setLocationActive(true);
      setLocationSharing(true);
      if (!watchIdRef.current) {
        watchIdRef.current = await Geolocation.watchPosition(
          { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 },
          (next, err) => {
            if (err || !next) return;
            showMyPosition(
              next.coords.latitude,
              next.coords.longitude,
              next.coords.accuracy,
              false,
            );
          },
        );
      }
      return true;
    } catch {
      showToast('Não consegui acessar sua localização. Confira a permissão do aparelho.');
      return false;
    } finally {
      setLocating(false);
    }
  };

  const toggleLocationFromSettings = async () => {
    if (locationActive) {
      stopLocation();
      return;
    }
    // Ligou: fecha a folha pra pessoa ver o mapa recentralizado nela.
    if (await activateLocation(true)) setMapSettingsOpen(false);
  };

  const recenterOnMe = () => {
    if (locationActive && myPosition) {
      mapRef.current?.flyTo([myPosition.lat, myPosition.lng], 16, { duration: 0.8 });
      return;
    }
    void activateLocation(true);
  };

  const focusVenue = (venue: Venue) => {
    mapRef.current?.flyTo([venue.lat, venue.lng], 15, { duration: 0.8 });
    setSelectedFlyer(null);
    setSelected(venue);
  };

  const submitVenue = async () => {
    if (registeringVenue) return;
    setRegisteringVenue(true);
    try {
      // Endereço geocodificado de verdade (nos dois modos): sem coordenada
      // certa não cadastra, pra não colocar pin no lugar errado.
      let coords: { lat: number; lng: number };
      try {
        coords = await geocodeAddress(venueAddress, venueNeighborhood);
      } catch (error) {
        showToast(
          error instanceof GeocodeError
            ? error.message
            : 'Não consegui buscar o endereço. Confira e tente de novo.',
        );
        return;
      }
      // Foto sobe pelo Cloudinary.
      let photoUrl = venuePhoto;
      if (venuePhotoFile) {
        try {
          photoUrl = await uploadOrDataUrl(me?.uid, 'photos', venuePhotoFile, true);
        } catch {
          showToast('Não consegui enviar a foto do local. Tenta de novo.');
          return;
        }
      }
      const venue: Venue = {
        id: nextId('venue'),
        name: venueName.trim(),
        username: normalizeSearch(venueName).replace(/[^a-z0-9]+/g, ''),
        type: venueType,
        address: venueAddress.trim(),
        neighborhood: venueNeighborhood.trim(),
        zone: venueZone,
        lat: coords.lat,
        lng: coords.lng,
        socials: {},
        hue: Math.floor(Math.random() * 360),
        photoUrl,
      };
      addVenue(venue);
      setRegisterOpen(false);
      showToast('Local cadastrado no mapa!');
      window.setTimeout(() => focusVenue(venue), 80);
    } finally {
      setRegisteringVenue(false);
    }
  };

  const anySelected = Boolean(selected || selectedFlyer);

  return (
    <div className="page page--map">
      <div ref={containerRef} className="map-canvas" aria-label="Mapa dos points de sound system" />

      <button
        type="button"
        className="map-gear-btn"
        onClick={() => setMapSettingsOpen(true)}
        aria-label="Configurações do mapa"
        aria-haspopup="dialog"
      >
        <GearIcon size={20} />
      </button>

      {tilesFailed && (
        <p className="map-tiles-note" role="status">
          Sem conexão para carregar o mapa — os points continuam marcados.
        </p>
      )}

      {locationSharing && (
        <p className="map-location-note">Sua localização está visível para quem te segue</p>
      )}

      {me?.accountType === 'commercial' && !anySelected && (
        <button
          type="button"
          className="btn btn--primary map-register-btn"
          onClick={() => setRegisterOpen(true)}
        >
          + Cadastrar meu local
        </button>
      )}

      {!anySelected && (
        <button
          type="button"
          className={`map-recenter-btn${locationActive ? ' is-active' : ''}`}
          onClick={recenterOnMe}
          aria-label={
            locationActive ? 'Recentralizar na minha localização' : 'Ativar minha localização'
          }
          title={locationActive ? 'Recentralizar' : 'Ativar minha localização'}
          disabled={locating}
        >
          <LocateIcon size={22} />
        </button>
      )}

      {selected && (
        <section
          className="venue-sheet"
          aria-label={`Local ${selected.name}`}
          onTouchStart={(e) => {
            dragStartY.current = e.touches[0].clientY;
          }}
          onTouchEnd={(e) => {
            if (
              dragStartY.current !== null &&
              e.changedTouches[0].clientY - dragStartY.current > 60
            ) {
              setSelected(null); // arrastar para baixo fecha
            }
            dragStartY.current = null;
          }}
        >
          <span className="sheet-handle" aria-hidden="true" />
          {selected.photoUrl ? (
            <img loading="lazy" decoding="async" className="venue-photo" src={selected.photoUrl} alt={`Foto de ${selected.name}`} />
          ) : (
            <div
              className="venue-photo venue-photo--art"
              style={{
                background: `linear-gradient(140deg, hsl(${selected.hue} 65% 38%), hsl(${(selected.hue + 70) % 360} 70% 22%))`,
              }}
              role="img"
              aria-label={`Foto de ${selected.name}`}
            >
              <span aria-hidden="true">🔊</span>
              <strong>{selected.name}</strong>
            </div>
          )}
          <div className="venue-sheet-head">
            <h2>{selected.name}</h2>
            <span className="tag">{selected.type}</span>
            <button
              type="button"
              className={`venue-favorite-btn${
                me?.favoriteVenueIds?.includes(selected.id) ? ' is-favorite' : ''
              }`}
              onClick={() => toggleFavoriteVenue(selected.id)}
              aria-pressed={Boolean(me?.favoriteVenueIds?.includes(selected.id))}
              aria-label={
                me?.favoriteVenueIds?.includes(selected.id)
                  ? `Remover ${selected.name} dos favoritos`
                  : `Favoritar ${selected.name}`
              }
              title={
                me?.favoriteVenueIds?.includes(selected.id)
                  ? 'Remover dos favoritos'
                  : 'Favoritar local'
              }
            >
              <StarIcon
                size={21}
                filled={Boolean(me?.favoriteVenueIds?.includes(selected.id))}
              />
            </button>
          </div>
          <p className="muted">@{selected.username}</p>
          {(selected.socials.instagram || selected.socials.tiktok || selected.socials.whatsapp) && (
            <p className="venue-socials">
              {selected.socials.instagram && (
                <a
                  href={`https://www.instagram.com/${selected.socials.instagram}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`Instagram de ${selected.name}`}
                >
                  <InstagramIcon size={20} />
                </a>
              )}
              {selected.socials.tiktok && (
                <a
                  href={`https://www.tiktok.com/@${selected.socials.tiktok}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`TikTok de ${selected.name}`}
                >
                  <TikTokIcon size={20} />
                </a>
              )}
              {selected.socials.whatsapp && (
                <a
                  href={`https://wa.me/${selected.socials.whatsapp}`}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={`WhatsApp de ${selected.name}`}
                >
                  <WhatsAppIcon size={20} />
                </a>
              )}
            </p>
          )}
          <p>{selected.address}</p>
          {selected.nextEvent && <p className="venue-next">Próximo: {selected.nextEvent}</p>}
          <a
            className="btn btn--primary btn--block"
            href={`https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lng}`}
            target="_blank"
            rel="noreferrer"
            onClick={() => {
              if (isFirebaseConfigured && me && selected.ownerUid) {
                void import('../../services/firebase/backend').then((m) =>
                  m.recordStatsEvent(me.uid, 'directions', {
                    targetUid: selected.ownerUid,
                    venueId: selected.id,
                  }),
                );
              }
            }}
          >
            <MapPinIcon size={17} /> Como chegar
          </a>
        </section>
      )}

      {selectedFlyer && (
        <section
          className="venue-sheet"
          aria-label={`Evento ${selectedFlyer.title}`}
          onTouchStart={(e) => {
            dragStartY.current = e.touches[0].clientY;
          }}
          onTouchEnd={(e) => {
            if (
              dragStartY.current !== null &&
              e.changedTouches[0].clientY - dragStartY.current > 60
            ) {
              setSelectedFlyer(null); // arrastar para baixo fecha
            }
            dragStartY.current = null;
          }}
        >
          <span className="sheet-handle" aria-hidden="true" />
          {selectedFlyer.imageUrl ? (
            <img loading="lazy" decoding="async"
              className="venue-photo"
              src={selectedFlyer.imageUrl}
              alt={`Flyer de ${selectedFlyer.title}`}
            />
          ) : (
            <div
              className="venue-photo venue-photo--art"
              style={{ background: flyerBackground(selectedFlyer) }}
              role="img"
              aria-label={`Flyer de ${selectedFlyer.title}`}
            >
              <img loading="lazy" decoding="async" className="event-card-logo" src="/assets/logo-zonadub.webp" alt="" />
              <strong>{selectedFlyer.title}</strong>
            </div>
          )}
          <div className="venue-sheet-head">
            <h2>{selectedFlyer.title}</h2>
            <span className="tag tag--event">Evento</span>
          </div>
          <p>
            {selectedFlyer.dateLabel} • {selectedFlyer.timeLabel}
          </p>
          <p className="venue-next">{selectedFlyer.venueName}</p>
          {selectedFlyer.address && <p>{selectedFlyer.address}</p>}
          <p className="muted">
            {selectedFlyer.neighborhood} • {selectedFlyer.zone}
          </p>
          <p className="flyer-price">{flyerPriceLabel(selectedFlyer)}</p>
          {selectedFlyer.endsAt && (
            <p className="muted">
              Pin temporário no mapa até {formatClock(new Date(selectedFlyer.endsAt))}
            </p>
          )}
          <a
            className="btn btn--primary btn--block"
            href={`https://www.google.com/maps/dir/?api=1&destination=${selectedFlyer.lat},${selectedFlyer.lng}`}
            target="_blank"
            rel="noreferrer"
          >
            <MapPinIcon size={17} /> Como chegar
          </a>
        </section>
      )}

      {mapSettingsOpen && (
        <div
          className="overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Configurações do mapa"
        >
          <button
            type="button"
            className="overlay-backdrop"
            onClick={() => setMapSettingsOpen(false)}
            aria-label="Fechar"
          />
          <div className="sheet map-settings-sheet">
            <span className="sheet-handle" aria-hidden="true" />
            <header className="sheet-header">
              <h2>Configurações do mapa</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setMapSettingsOpen(false)}
                aria-label="Fechar"
              >
                <XIcon size={20} />
              </button>
            </header>
            <div className="switch-row map-settings-row">
              <span>
                <strong>Ativar localização</strong>
                <small>
                  {locating
                    ? 'Buscando sua localização…'
                    : locationActive
                      ? 'Você aparece no mapa e quem te segue pode te ver'
                      : 'Mostra você no mapa e acompanha seu movimento'}
                </small>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={locationActive}
                aria-label="Ativar localização"
                className={`switch${locationActive ? ' is-on' : ''}`}
                onClick={() => void toggleLocationFromSettings()}
                disabled={locating}
              >
                <span />
              </button>
            </div>
          </div>
        </div>
      )}

      {registerOpen && (
        <div className="overlay" role="dialog" aria-modal="true" aria-label="Cadastrar meu local">
          <button
            type="button"
            className="overlay-backdrop"
            onClick={() => setRegisterOpen(false)}
            aria-label="Fechar"
          />
          <div className="sheet">
            <header className="sheet-header">
              <h2>Cadastrar meu local</h2>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setRegisterOpen(false)}
                aria-label="Fechar"
              >
                <XIcon size={20} />
              </button>
            </header>
            <form
              className="form sheet-body"
              onSubmit={(e) => {
                e.preventDefault();
                void submitVenue();
              }}
            >
              <label>
                Foto do local
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    setVenuePhotoFile(file);
                    const reader = new FileReader();
                    reader.onload = () => setVenuePhoto(String(reader.result));
                    reader.readAsDataURL(file);
                  }}
                />
              </label>
              <label>
                Nome do local
                <input value={venueName} onChange={(e) => setVenueName(e.target.value)} required />
              </label>
              <label>
                Endereço completo
                <input
                  value={venueAddress}
                  onChange={(e) => setVenueAddress(e.target.value)}
                  required
                />
              </label>
              <div className="form-row">
                <label>
                  Bairro
                  <input
                    value={venueNeighborhood}
                    onChange={(e) => setVenueNeighborhood(e.target.value)}
                    required
                  />
                </label>
                <label>
                  Zona
                  <select value={venueZone} onChange={(e) => setVenueZone(e.target.value as Zone)}>
                    {ZONES.map((z) => (
                      <option key={z}>{z}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                Tipo
                <select
                  value={venueType}
                  onChange={(e) => setVenueType(e.target.value as Venue['type'])}
                >
                  <option>Bar</option>
                  <option>Comércio</option>
                  <option>Praça</option>
                </select>
              </label>
              <button
                type="submit"
                className="btn btn--primary btn--block"
                disabled={registeringVenue}
              >
                {registeringVenue ? 'Colocando no mapa…' : 'Colocar no mapa'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
