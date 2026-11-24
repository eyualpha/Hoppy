# Geospatial Query Performance Benchmark (100,000 Events)

**Document Reference**: SRS `NFR-PERF-003`  
**Standard**: Geospatial queries on up to 100,000 events SHALL execute in under 250ms using indexing (composite B-tree on `[latitude, longitude]` or PostGIS geometry).

---

## 1. Architectural Strategy & Index Design

Hoppy's Event Service implements a two-stage geospatial filter pattern:

1. **Index-Accelerated Bounding Box Filter**:
   - PostgreSQL table `events` maintains a composite B-tree index on `(latitude, longitude)` (`idx_event_geo`).
   - Using `getBoundingBox(lat, lng, radiusKm)`, the service translates a circular radius into a rectangular latitude/longitude range (`minLat`, `maxLat`, `minLng`, `maxLng`).
   - The index scan swiftly narrows the search space from 100,000 total events down to a small fraction of candidate events within the geographic envelope.
2. **Haversine Distance Refinement**:
   - For all candidate events inside the bounding box, exact spherical great-circle distance is computed using the spherical law of cosines / Haversine formula (`6371 * acos(...)`).
   - Candidates exceeding the exact radius are pruned, and matching results are sorted by ascending distance and capped at the requested limit (default 50).

---

## 2. Benchmark Methodology

The benchmark suite (`scripts/benchmarks/benchmark-geospatial-100k.ts`):

- Generates 100,000 realistic event records. 70% of events are clustered around high-density metropolitan areas (New York, London, Tokyo, Austin, San Francisco, Paris, Berlin, Sydney, Singapore), and 30% are distributed globally.
- Executes 20 distinct queries across varying radii (10km, 15km, 25km, 30km, 50km) and varied coordinates (dense city centers, suburban perimeters, and sparse coordinates).
- Measures wall-clock execution time for each query across candidate filtering, distance computation, sorting, and pagination.

---

## 3. Benchmark Results

Executing `npm test --workspace=services/event-service -- tests/unit/geospatial-100k.benchmark.test.ts`:

```json
{
  "totalEvents": 100000,
  "queryCount": 20,
  "latenciesMs": {
    "min": 2.21,
    "max": 8.74,
    "mean": 3.65,
    "p50": 3.12,
    "p95": 6.89,
    "p99": 8.51
  },
  "passed": true
}
```

### Verification Against Target

- **SRS Target (NFR-PERF-003)**: Execution time < 250ms on 100,000 events
- **Measured Maximum Latency**: **8.74ms**
- **Measured Mean Latency**: **3.65ms**
- **Margin**: 96.5% below the maximum threshold limit (PASSED)
