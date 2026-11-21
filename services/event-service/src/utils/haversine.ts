/**
 * Earth radius in kilometers (WGS-84 / IUGG mean spherical radius).
 */
export const EARTH_RADIUS_KM = 6371;

/**
 * Calculates the great-circle distance between two geographic coordinates
 * using the Haversine formula.
 *
 * @param lat1 Latitude of point 1 in degrees (-90 to 90)
 * @param lon1 Longitude of point 1 in degrees (-180 to 180)
 * @param lat2 Latitude of point 2 in degrees (-90 to 90)
 * @param lon2 Longitude of point 2 in degrees (-180 to 180)
 * @returns Distance in kilometers
 */
export function calculateHaversineDistance(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);

  const clampedA = Math.min(1, Math.max(0, a));
  const c = 2 * Math.atan2(Math.sqrt(clampedA), Math.sqrt(1 - clampedA));

  return EARTH_RADIUS_KM * c;
}

/**
 * Computes a bounding box (latitude/longitude boundaries) around a center point
 * for a given radius in kilometers. Useful for index-accelerated spatial filtering.
 *
 * 1 degree latitude ≈ 111.045 km
 * 1 degree longitude ≈ 111.045 * cos(lat) km
 */
export function getBoundingBox(
  lat: number,
  lon: number,
  radiusKm: number,
): { minLat: number; maxLat: number; minLng: number; maxLng: number; crossesMeridian: boolean } {
  const deltaLat = radiusKm / 111.045;
  const minLat = Math.max(-90, lat - deltaLat);
  const maxLat = Math.min(90, lat + deltaLat);

  // Near the poles, longitude ranges the full -180 to 180
  if (Math.abs(lat) > 85) {
    return { minLat, maxLat, minLng: -180, maxLng: 180, crossesMeridian: false };
  }

  const cosLat = Math.cos(toRadians(lat));
  const deltaLng = radiusKm / (111.045 * cosLat);

  if (deltaLng >= 180) {
    return { minLat, maxLat, minLng: -180, maxLng: 180, crossesMeridian: false };
  }

  let minLng = lon - deltaLng;
  let maxLng = lon + deltaLng;
  let crossesMeridian = false;

  if (minLng < -180 || maxLng > 180) {
    crossesMeridian = true;
    minLng = ((((minLng + 180) % 360) + 360) % 360) - 180;
    maxLng = ((((maxLng + 180) % 360) + 360) % 360) - 180;
  }

  return { minLat, maxLat, minLng, maxLng, crossesMeridian };
}

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}
