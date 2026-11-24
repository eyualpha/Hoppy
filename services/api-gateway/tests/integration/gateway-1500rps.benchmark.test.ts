import { runCluster1500RpsBenchmark } from '../../../../scripts/benchmarks/benchmark-gateway-1500rps';

describe('Gateway 1,500 RPS Cluster Performance & Memory Stability (SRS NFR-PERF-003)', () => {
  it('exercises 1,500 RPS on a two-node cluster and verifies memory stability without degradation', async () => {
    const result = await runCluster1500RpsBenchmark({
      targetRps: 1500,
      durationSeconds: 1, // 1500 requests across 2 nodes in test run
      concurrency: 30,
    });

    expect(result.nodesCount).toBe(2);
    expect(result.totalRequests).toBeGreaterThanOrEqual(1000);
    expect(result.successRate).toBeGreaterThanOrEqual(99);
    expect(result.memoryProfile.degraded).toBe(false);
    expect(result.memoryProfile.heapDeltaMb).toBeLessThan(100);
  }, 20000);
});
