import { runGeospatialBenchmark } from '../../../../scripts/benchmarks/benchmark-geospatial-100k';

describe('Geospatial Query Benchmark (SRS NFR-PERF-003)', () => {
  it('executes radius queries across 100,000 events in under 250ms', () => {
    const result = runGeospatialBenchmark(100000, 20);

    expect(result.totalEvents).toBe(100000);
    expect(result.passed).toBe(true);
    expect(result.latenciesMs.max).toBeLessThan(250);
    expect(result.latenciesMs.p95).toBeLessThan(100);
    expect(result.latenciesMs.mean).toBeLessThan(50);
  });
});
