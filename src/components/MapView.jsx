import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { getThumbnailSources } from '../utils/imageHelpers.js';

const CLUSTER_PX = 64; // pins closer than this on screen are grouped
const PIN_SIZE = 56;
const MAX_ZOOM = 18;

/** Group photos whose pins would overlap at the current zoom level. */
function clusterPhotos(map, photos) {
  const zoom = map.getZoom();
  const cells = new Map();
  for (const photo of photos) {
    const point = map.project([photo.location.lat, photo.location.lng], zoom);
    const key = `${Math.floor(point.x / CLUSTER_PX)}:${Math.floor(point.y / CLUSTER_PX)}`;
    if (!cells.has(key)) cells.set(key, []);
    cells.get(key).push(photo);
  }
  return [...cells.values()].map((list) => {
    const lat = list.reduce((sum, photo) => sum + photo.location.lat, 0) / list.length;
    const lng = list.reduce((sum, photo) => sum + photo.location.lng, 0) / list.length;
    return { photos: list, center: L.latLng(lat, lng), bounds: L.latLngBounds(list.map((photo) => [photo.location.lat, photo.location.lng])) };
  });
}

/** A round photo pin with a count badge, built with DOM methods (no HTML strings). */
function pinElement(cluster) {
  const cover = cluster.photos.find((photo) => !photo.isVideo) || cluster.photos[0];
  const element = document.createElement('div');
  element.className = 'map-pin';
  element.setAttribute('data-photo-thumb', cover.id);
  const img = document.createElement('img');
  const sources = getThumbnailSources(cover, 160);
  let sourceIndex = 0;
  img.src = sources[0];
  img.alt = '';
  img.referrerPolicy = 'no-referrer';
  img.draggable = false;
  img.onerror = () => {
    sourceIndex += 1;
    if (sourceIndex < sources.length) img.src = sources[sourceIndex];
  };
  element.append(img);
  if (cluster.photos.length > 1) {
    const badge = document.createElement('span');
    badge.textContent = cluster.photos.length > 999 ? '999+' : String(cluster.photos.length);
    element.append(badge);
  }
  return element;
}

export default function MapView({ photos, onOpenPhotos }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const photosRef = useRef(photos);
  const openRef = useRef(onOpenPhotos);
  openRef.current = onOpenPhotos;

  const draw = () => {
    const map = mapRef.current;
    if (!map) return;
    layerRef.current.clearLayers();
    for (const cluster of clusterPhotos(map, photosRef.current)) {
      const count = cluster.photos.length;
      const marker = L.marker(cluster.center, {
        icon: L.divIcon({ html: pinElement(cluster), className: 'map-pin-wrap', iconSize: [PIN_SIZE, PIN_SIZE], iconAnchor: [PIN_SIZE / 2, PIN_SIZE / 2] }),
        title: count === 1 ? cluster.photos[0].title : `${count} photos`,
        keyboard: true,
        riseOnHover: true,
      });
      marker.on('click', () => {
        const spread = map.distance(cluster.bounds.getSouthWest(), cluster.bounds.getNorthEast());
        if (count > 1 && spread > 25 && map.getZoom() < MAX_ZOOM - 1) {
          map.flyToBounds(cluster.bounds.pad(0.35), { maxZoom: MAX_ZOOM, duration: 0.8 });
        } else {
          // Put the pin's cover photo first, so the opening animation starts from the pin.
          const coverId = marker.getElement()?.querySelector('[data-photo-thumb]')?.getAttribute('data-photo-thumb');
          const list = [...cluster.photos].sort((a, b) => (a.id === coverId ? -1 : b.id === coverId ? 1 : (a.displayDate?.getTime() || 0) - (b.displayDate?.getTime() || 0)));
          openRef.current(list);
        }
      });
      marker.addTo(layerRef.current);
    }
  };

  useEffect(() => {
    const map = L.map(containerRef.current, { scrollWheelZoom: false, worldCopyJump: true, zoomSnap: 0.5 });
    mapRef.current = map;
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors',
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    // Wheel zoom only after the visitor clicks the map, so the page still scrolls past it.
    map.on('click focus', () => map.scrollWheelZoom.enable());
    map.on('mouseout blur', () => map.scrollWheelZoom.disable());
    map.on('zoomend', draw);
    const bounds = L.latLngBounds(photosRef.current.map((photo) => [photo.location.lat, photo.location.lng]));
    map.fitBounds(bounds, { maxZoom: 13, padding: [64, 64] });
    draw();
    const resize = new ResizeObserver(() => map.invalidateSize());
    resize.observe(containerRef.current);
    return () => {
      resize.disconnect();
      map.remove();
      mapRef.current = null;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    photosRef.current = photos;
    draw();
  }, [photos]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={containerRef} className="h-full w-full" role="region" aria-label="Map of photo locations" />;
}
