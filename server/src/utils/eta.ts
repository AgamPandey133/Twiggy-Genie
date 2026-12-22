export interface LatLng {
  lat: number;
  lng: number;
}

export interface EtaBreakdown {
  distanceKm: number;
  prepMinutes: number;
  travelMinutes: number;
  etaMinutes: number;
}

const EARTH_RADIUS_KM = 6371;
// Average urban delivery speed in Indian metro traffic (~15 km/h => 4 min/km)
const MINUTES_PER_KM = 4;
const MIN_TRAVEL_MINUTES = 5;

function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceKm(from: LatLng, to: LatLng): number {
  const dLat = toRadians(to.lat - from.lat);
  const dLng = toRadians(to.lng - from.lng);
  const lat1 = toRadians(from.lat);
  const lat2 = toRadians(to.lat);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Number((EARTH_RADIUS_KM * c).toFixed(2));
}

export function calculateTravelMinutes(distanceKm: number): number {
  return Math.max(MIN_TRAVEL_MINUTES, Math.round(distanceKm * MINUTES_PER_KM));
}

export function calculateEta(
  restaurantCoords: LatLng,
  userCoords: LatLng,
  prepMinutes: number,
): EtaBreakdown {
  const distanceKm = haversineDistanceKm(restaurantCoords, userCoords);
  const safePrep = Math.max(0, Math.round(prepMinutes));
  const travelMinutes = calculateTravelMinutes(distanceKm);

  return {
    distanceKm,
    prepMinutes: safePrep,
    travelMinutes,
    etaMinutes: safePrep + travelMinutes,
  };
}
