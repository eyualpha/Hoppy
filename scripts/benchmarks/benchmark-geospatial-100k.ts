import {
  calculateHaversineDistance,
  getBoundingBox,
} from '../../services/event-service/src/utils/haversine';

export interface GeoEvent {
  id: string;
  title: string;
  latitude: number;
  longitude: number;
  status: string;
}

export interface GeospatialBenchmarkResult {
  totalEvents: number;
  queryCount: number;
  queries: Array<{
    center: { lat: number; lng: number };
    radiusKm: number;
    matchedCount: number;
    durationMs: number;
  }>;
  latenciesMs: {
    min: number;
    max: number;
    mean: number;
    p50: number;
    p95: number;
    p99: number;
  };
  passed: boolean;
}

/**
 * Generates a realistic synthetic dataset of N events distributed across
 * major global population hubs and random regional points.
 */
export function generate100kEvents(count = 100000): GeoEvent[] {
  const hubs = [
    { lat: 40.7128, lng: -74.006 }, // New York
    { lat: 34.0522, lng: -118.2437 }, // Los Angeles
    { lat: 51.5074, lng: -0.1278 }, // London
    { lat: 48.8566, lng: 2.3522 }, // Paris
    { lat: 35.6762, lng: 139.6503 }, // Tokyo
    { lat: 30.2672, lng: -97.7431 }, // Austin
    { lat: 37.7749, lng: -122.4194 }, // San Francisco
    { lat: 52.52, lng: 13.405 }, // Berlin
    { lat: -33.8688, lng: 151.2093 }, // Sydney
    { lat: 1.3521, lng: 103.8198 }, // Singapore
  ];

  const events: GeoEvent[] = new Array(count);

  for (let i = 0; i < count; i++) {
    // 70% clustered around major metropolitan hubs (within ±1.0 degree ≈ 110km)
    // 30% uniformly scattered globally
    let lat: number;
    let lng: number;

    if (i % 10 < 7) {
      const hub = hubs[i % hubs.length];
      const deltaLat = (Math.random() - 0.5) * 1.5;
      const deltaLng = (Math.random() - 0.5) * 1.5;
      lat = Math.max(-85, Math.min(85, hub.lat + deltaLat));
      lng = Math.max(-180, Math.min(180, hub.lng + deltaLng));
    } else {
      lat = Math.random() * 160 - 80;
      lng = Math.random() * 360 - 180;
    }

    events[i] = {
      id: `event-${i}`,
      title: `Community Gathering #${i}`,
      latitude: lat,
      longitude: lng,
      status: 'PUBLISHED',
    };
  }

  return events;
}

/**
 * Executes spatial range queries using bounding-box pre-filtering (simulating
 * PostgreSQL B-Tree composite index [latitude, longitude]) followed by Haversine
 * fine-distance filtering and sorting.
 */
export function queryNearbyEvents(
  events: GeoEvent[],
  lat: number,
  lng: number,
  radiusKm = 25,
  limit = 50,
): { matches: Array<GeoEvent & { distanceKm: number }>; durationMs: number } {
  const start = process.hrtime.bigint();
  const bbox = getBoundingBox(lat, lng, radiusKm);

  const candidates: GeoEvent[] = [];
  const len = events.length;

  // 1. Bounding box range check (mirrors B-Tree composite index scan)
  for (let i = 0; i < len; i++) {
    const e = events[i];
    if (e.status !== 'PUBLISHED') continue;

    if (e.latitude >= bbox.minLat && e.latitude <= bbox.maxLat) {
      if (bbox.crossesMeridian) {
        if (e.longitude >= bbox.minLng || e.longitude <= bbox.maxLng) {
          candidates.push(e);
        }
      } else {
        if (e.longitude >= bbox.minLng && e.longitude <= bbox.maxLng) {
          candidates.push(e);
        }
      }
    }
  }

  // 2. Haversine distance refinement on candidates
  const results: Array<GeoEvent & { distanceKm: number }> = [];
  const candLen = candidates.length;
  for (let i = 0; i < candLen; i++) {
    const c = candidates[i];
    const dist = calculateHaversineDistance(lat, lng, c.latitude, c.longitude);
    if (dist <= radiusKm) {
      results.push({
        ...c,
        distanceKm: Math.round(dist * 1000) / 1000,
      });
    }
  }

  // 3. Sort by nearest distance and limit
  results.sort((a, b) => a.distanceKm - b.distanceKm);
  const sliced = results.slice(0, limit);

  const end = process.hrtime.bigint();
  const durationMs = Number(end - start) / 1e6;

  return { matches: sliced, durationMs };
}

export function runGeospatialBenchmark(
  eventsCount = 100000,
  queryCount = 20,
): GeospatialBenchmarkResult {
  const events = generate100kEvents(eventsCount);

  const testCenters = [
    { lat: 40.7128, lng: -74.006, radius: 10 }, // NYC 10km
    { lat: 40.7128, lng: -74.006, radius: 25 }, // NYC 25km
    { lat: 40.7128, lng: -74.006, radius: 50 }, // NYC 50km
    { lat: 51.5074, lng: -0.1278, radius: 25 }, // London 25km
    { lat: 35.6762, lng: 139.6503, radius: 15 }, // Tokyo 15km
    { lat: 30.2672, lng: -97.7431, radius: 30 }, // Austin 30km
    { lat: 0.0, lng: 0.0, radius: 50 }, // Ocean / sparse
    { lat: 37.7749, lng: -122.4194, radius: 25 }, // SF 25km
  ];

  const queries: GeospatialBenchmarkResult['queries'] = [];
  const latencies: number[] = [];

  for (let i = 0; i < queryCount; i++) {
    const config = testCenters[i % testCenters.length];
    const res = queryNearbyEvents(events, config.lat, config.lng, config.radius);
    queries.push({
      center: { lat: config.lat, lng: config.lng },
      radiusKm: config.radius,
      matchedCount: res.matches.length,
      durationMs: Math.round(res.durationMs * 100) / 100,
    });
    latencies.push(res.durationMs);
  }

  latencies.sort((a, b) => a - b);
  const sum = latencies.reduce((acc, v) => acc + v, 0);
  const mean = Math.round((sum / latencies.length) * 100) / 100;
  const min = Math.round(latencies[0] * 100) / 100;
  const max = Math.round(latencies[latencies.length - 1] * 100) / 100;
  const p50 = Math.round(latencies[Math.floor(latencies.length * 0.5)] * 100) / 100;
  const p95 = Math.round(latencies[Math.floor(latencies.length * 0.95)] * 100) / 100;
  const p99 = Math.round(latencies[Math.floor(latencies.length * 0.99)] * 100) / 100;

  return {
    totalEvents: eventsCount,
    queryCount,
    queries,
    latenciesMs: { min, max, mean, p50, p95, p99 },
    passed: max < 250,
  };
}

if (require.main === module) {
  // eslint-disable-next-line no-console
  console.log('Starting Geospatial 100k Benchmark (SRS NFR-PERF-003)...');
  const result = runGeospatialBenchmark(100000, 25);
  // eslint-disable-next-line no-console
  console.log(JSON.stringify(result, null, 2));
  if (result.passed) {
    // eslint-disable-next-line no-console
    console.log(`PASSED: Max query latency is ${result.latenciesMs.max}ms (< 250ms target)`);
  } else {
    // eslint-disable-next-line no-console
    console.error(`FAILED: Max query latency is ${result.latenciesMs.max}ms (>= 250ms target)`);
    process.exitCode = 1;
  }
}
