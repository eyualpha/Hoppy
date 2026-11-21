import {
  calculateHaversineDistance,
  EARTH_RADIUS_KM,
  getBoundingBox,
} from '../../src/utils/haversine';

describe('Haversine formula & Geographic Boundaries', () => {
  describe('calculateHaversineDistance', () => {
    it('returns 0 for identical coordinates', () => {
      const distance = calculateHaversineDistance(45.5231, -122.6765, 45.5231, -122.6765);
      expect(distance).toBe(0);
    });

    it('calculates approximately 111.19 km for 1 degree latitude at the Equator', () => {
      const distance = calculateHaversineDistance(0, 0, 1, 0);
      // Earth circumference / 360 ≈ 40075 / 360 ≈ 111.32 km; mean sphere: 2 * pi * 6371 / 360 ≈ 111.195 km
      expect(distance).toBeCloseTo(111.19, 0);
    });

    it('calculates accurate distance between London and Paris (~343 km)', () => {
      // London: 51.5074° N, 0.1278° W
      // Paris: 48.8566° N, 2.3522° E
      const distance = calculateHaversineDistance(51.5074, -0.1278, 48.8566, 2.3522);
      expect(distance).toBeGreaterThan(340);
      expect(distance).toBeLessThan(346);
    });

    it('handles North Pole and South Pole coordinates without NaN', () => {
      const distance = calculateHaversineDistance(90, 0, -90, 0);
      // Half the circumference: pi * R ≈ 3.14159 * 6371 ≈ 20015 km
      expect(Number.isFinite(distance)).toBe(true);
      expect(distance).toBeCloseTo(Math.PI * EARTH_RADIUS_KM, -1);
    });

    it('handles points across the International Date Line (-180 and +180 degrees)', () => {
      const distance = calculateHaversineDistance(0, -179.5, 0, 179.5);
      // 1 degree apart longitude at equator ≈ 111.19 km
      expect(distance).toBeCloseTo(111.19, 0);
    });
  });

  describe('Geographic Boundary Tests (25 km radius)', () => {
    const centerLat = 37.7749; // San Francisco
    const centerLng = -122.4194;
    const defaultRadius = 25; // 25 km

    it('correctly includes events within 25 km boundary', () => {
      // Point ~10 km away
      // deltaLat = 10 / 111.19 ≈ 0.09
      const insideLat = centerLat + 10 / 111.195;
      const insideLng = centerLng;
      const distance = calculateHaversineDistance(centerLat, centerLng, insideLat, insideLng);
      expect(distance).toBeLessThan(defaultRadius);
      expect(distance <= defaultRadius).toBe(true);
    });

    it('correctly includes an event right at the boundary (distance <= 25.0 km)', () => {
      // Exact 25.0 km north
      const boundaryLat = centerLat + 25.0 / ((2 * Math.PI * EARTH_RADIUS_KM) / 360);
      const distance = calculateHaversineDistance(centerLat, centerLng, boundaryLat, centerLng);
      expect(distance).toBeCloseTo(25.0, 2);
      expect(distance <= 25.0001).toBe(true);
    });

    it('correctly excludes an event outside the 25 km boundary (e.g., 25.5 km away)', () => {
      const outsideLat = centerLat + 25.5 / ((2 * Math.PI * EARTH_RADIUS_KM) / 360);
      const distance = calculateHaversineDistance(centerLat, centerLng, outsideLat, centerLng);
      expect(distance).toBeGreaterThan(25.0);
      expect(distance <= defaultRadius).toBe(false);
    });
  });

  describe('getBoundingBox', () => {
    it('computes symmetric bounds around normal mid-latitude points', () => {
      const bbox = getBoundingBox(40, -74, 25);
      expect(bbox.minLat).toBeLessThan(40);
      expect(bbox.maxLat).toBeGreaterThan(40);
      expect(bbox.minLng).toBeLessThan(-74);
      expect(bbox.maxLng).toBeGreaterThan(-74);
      expect(bbox.crossesMeridian).toBe(false);
    });

    it('handles polar regions safely by clamping latitude and expanding longitude', () => {
      const bboxNorth = getBoundingBox(89.8, 0, 50);
      expect(bboxNorth.maxLat).toBe(90);
      expect(bboxNorth.minLng).toBe(-180);
      expect(bboxNorth.maxLng).toBe(180);

      const bboxSouth = getBoundingBox(-89.8, 0, 50);
      expect(bboxSouth.minLat).toBe(-90);
      expect(bboxSouth.minLng).toBe(-180);
      expect(bboxSouth.maxLng).toBe(180);
    });

    it('detects anti-meridian crossing when bounding box spans across -180/180', () => {
      const bbox = getBoundingBox(0, 179.9, 25);
      expect(bbox.crossesMeridian).toBe(true);
    });
  });

  describe('Performance Check over 100,000 Simulated Events (NFR-PERF-002)', () => {
    it('evaluates bounding-box prefiltered Haversine query over 100,000 events in under 250ms', () => {
      const TOTAL_EVENTS = 100_000;
      const centerLat = 40.7128;
      const centerLng = -74.006;
      const radiusKm = 25;

      // Seed 100,000 events distributed globally with a cluster near the search center
      const latitudes = new Float64Array(TOTAL_EVENTS);
      const longitudes = new Float64Array(TOTAL_EVENTS);

      for (let i = 0; i < TOTAL_EVENTS; i++) {
        if (i < 500) {
          // Cluster around NYC within ~50 km
          latitudes[i] = centerLat + (Math.random() - 0.5) * 0.9;
          longitudes[i] = centerLng + (Math.random() - 0.5) * 0.9;
        } else {
          // Spread across the globe
          latitudes[i] = (Math.random() - 0.5) * 180;
          longitudes[i] = (Math.random() - 0.5) * 360;
        }
      }

      const bbox = getBoundingBox(centerLat, centerLng, radiusKm);

      const startTime = performance.now();

      // Bounding-box indexing pre-filter followed by exact Haversine calculation
      const matchingEvents: Array<{ index: number; distance: number }> = [];

      for (let i = 0; i < TOTAL_EVENTS; i++) {
        const lat = latitudes[i];
        const lng = longitudes[i];

        // Spatial index simulation (bounding box)
        if (lat >= bbox.minLat && lat <= bbox.maxLat && lng >= bbox.minLng && lng <= bbox.maxLng) {
          const dist = calculateHaversineDistance(centerLat, centerLng, lat, lng);
          if (dist <= radiusKm) {
            matchingEvents.push({ index: i, distance: dist });
          }
        }
      }

      // Sort nearest-first and cap at 50
      matchingEvents.sort((a, b) => a.distance - b.distance);
      const top50 = matchingEvents.slice(0, 50);

      const durationMs = performance.now() - startTime;

      expect(top50.length).toBeGreaterThan(0);
      expect(top50.length).toBeLessThanOrEqual(50);
      // Validate nearest-first ordering
      for (let i = 1; i < top50.length; i++) {
        expect(top50[i].distance).toBeGreaterThanOrEqual(top50[i - 1].distance);
      }
      // NFR-PERF-002 requirement: must return in under 250ms
      expect(durationMs).toBeLessThan(250);
    });
  });
});
