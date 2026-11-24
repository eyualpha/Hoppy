import { runGatewayReadBenchmark } from '../../../../scripts/benchmarks/benchmark-gateway-p95';

describe('API Gateway Read Performance & Latency Benchmark (SRS NFR-PERF-001)', () => {
  it('measures read p95 under documented normal load and verifies p95 < 150ms', async () => {
    const result = await runGatewayReadBenchmark({
      totalRequests: 200,
      concurrency: 10,
    });

    expect(result.totalRequests).toBe(200);
    expect(result.successRate).toBeGreaterThanOrEqual(99);
    expect(result.latenciesMs.p95).toBeLessThan(150);
    expect(result.latenciesMs.p50).toBeLessThan(100);
  }, 30000);
});
