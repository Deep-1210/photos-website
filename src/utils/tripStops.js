/** Turning located photos into the stops of a trip, for the trip replay. */
const MAX_STOPS = 60;

/** Distance in metres between two { lat, lng } points. */
export function distance(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** Consecutive photos (in date order) taken close together become one stop. */
function groupStops(sorted, radius) {
  const stops = [];
  for (const photo of sorted) {
    const last = stops[stops.length - 1];
    if (last && distance(last.center, photo.location) <= radius) {
      last.photos.push(photo);
      const n = last.photos.length;
      last.center = { lat: last.center.lat + (photo.location.lat - last.center.lat) / n, lng: last.center.lng + (photo.location.lng - last.center.lng) / n };
      last.end = photo.displayDate;
    } else {
      stops.push({ photos: [photo], center: { ...photo.location }, start: photo.displayDate, end: photo.displayDate });
    }
  }
  return stops;
}

export function buildStops(photos) {
  const sorted = photos.filter((photo) => photo.location && photo.displayDate && !photo.hidden).sort((a, b) => a.displayDate - b.displayDate);
  let radius = 1000;
  let stops = groupStops(sorted, radius);
  while (stops.length > MAX_STOPS) {
    radius *= 2;
    stops = groupStops(sorted, radius);
  }
  return stops;
}

