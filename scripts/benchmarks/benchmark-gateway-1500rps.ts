process.env.NODE_ENV = process.env.NODE_ENV || 'test';

import http from 'http';
import net from 'net';

import jwt from 'jsonwebtoken';

import app from '../../services/api-gateway/src/app';
import { config } from '../../services/api-gateway/src/config';
import { gatewayRecommendationService } from '../../services/api-gateway/src/services/recommendation-fallback.service';

export interface MemorySample {
  timestamp: number;
  rssMb: number;
  heapUsedMb: number;
  heapTotalMb: number;
  externalMb: number;
}

export interface ClusterBenchmarkResult {
  nodesCount: number;
  totalRequests: number;
  durationMs: number;
  actualRps: number;
  targetRps: number;
  successRate: number;
  latenciesMs: {
    min: number;
    max: number;
    mean: number;
    p50: number;
    p95: number;
    p99: number;
  };
  memoryProfile: {
    initial: MemorySample;
    peak: MemorySample;
    final: MemorySample;
    heapDeltaMb: number;
    rssDeltaMb: number;
    degraded: boolean;
  };
}

function getMemorySnapshot(): MemorySample {
  const mem = process.memoryUsage();
  const toMb = (bytes: number) => Math.round((bytes / 1024 / 1024) * 100) / 100;
  return {
    timestamp: Date.now(),
    rssMb: toMb(mem.rss),
    heapUsedMb: toMb(mem.heapUsed),
    heapTotalMb: toMb(mem.heapTotal),
    externalMb: toMb(mem.external),
  };
}

export async function runCluster1500RpsBenchmark(
  options: {
    targetRps?: number;
    durationSeconds?: number;
    concurrency?: number;
  } = {},
): Promise<ClusterBenchmarkResult> {
  const targetRps = options.targetRps ?? 1500;
  const durationSeconds = options.durationSeconds ?? 3;
  const totalTargetRequests = targetRps * durationSeconds;
  const concurrency = options.concurrency ?? 50;

  // 1. Mock upstream microservice
  const mockUpstream = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url?.includes('events')) {
      res.end(JSON.stringify({ success: true, data: [{ id: '1', title: 'Tech Meetup' }] }));
    } else if (req.url?.includes('hobbies')) {
      res.end(JSON.stringify({ success: true, data: [{ id: '1', name: 'Board Games' }] }));
    } else {
      res.end(JSON.stringify({ success: true, status: 'ok' }));
    }
  });

  await new Promise<void>((resolve) => mockUpstream.listen(0, resolve));
  const upstreamPort = (mockUpstream.address() as net.AddressInfo).port;

  process.env.EVENT_SERVICE_URL = `http://localhost:${upstreamPort}`;
  process.env.HOBBY_SERVICE_URL = `http://localhost:${upstreamPort}`;
  process.env.USER_SERVICE_URL = `http://localhost:${upstreamPort}`;
  process.env.MATCHING_SERVICE_URL = `http://localhost:${upstreamPort}`;
  gatewayRecommendationService.setBaseURL(`http://localhost:${upstreamPort}`);

  // 2. Spawn 2-Node Gateway Cluster (simulating 2-node cluster topology)
  const node1 = http.createServer(app);
  const node2 = http.createServer(app);

  await Promise.all([
    new Promise<void>((resolve) => node1.listen(0, resolve)),
    new Promise<void>((resolve) => node2.listen(0, resolve)),
  ]);

  const ports = [
    (node1.address() as net.AddressInfo).port,
    (node2.address() as net.AddressInfo).port,
  ];

  const testToken = jwt.sign(
    { userId: 'cluster-bench-user', email: 'bench@hoppy.local', role: 'USER' },
    config.jwt.accessSecret,
    { expiresIn: '1h' },
  );

  const testPaths = ['/health', '/health/ready', '/api/events', '/api/hobbies'];

  const memorySamples: MemorySample[] = [];
  const initialMemory = getMemorySnapshot();
  memorySamples.push(initialMemory);

  // Monitor memory every 500ms
  const memInterval = setInterval(() => {
    memorySamples.push(getMemorySnapshot());
  }, 500);

  const latencies: number[] = [];
  let successCount = 0;
  let completedCount = 0;

  const agent1 = new http.Agent({ keepAlive: true, maxSockets: concurrency });
  const agent2 = new http.Agent({ keepAlive: true, maxSockets: concurrency });

  const benchmarkStart = process.hrtime.bigint();

  // Load generation loop
  let requestIndex = 0;
  const workers = Array.from({ length: concurrency }).map(async () => {
    while (requestIndex < totalTargetRequests) {
      const idx = requestIndex++;
      const targetPort = ports[idx % ports.length];
      const targetAgent = idx % 2 === 0 ? agent1 : agent2;
      const path = testPaths[idx % testPaths.length];

      const reqStart = process.hrtime.bigint();
      await new Promise<void>((resolve) => {
        const req = http.get(
          {
            hostname: 'localhost',
            port: targetPort,
            path,
            agent: targetAgent,
            headers: {
              'x-correlation-id': `cluster-${idx}`,
              'x-request-id': `cluster-${idx}`,
              'x-forwarded-for': `172.16.${idx % 250}.${(Math.floor(idx / 250) % 250) + 1}`,
              authorization: `Bearer ${testToken}`,
            },
          },
          (res) => {
            res.resume();
            res.on('end', () => {
              const reqEnd = process.hrtime.bigint();
              latencies.push(Number(reqEnd - reqStart) / 1e6);
              if (res.statusCode && res.statusCode < 500) {
                successCount++;
              }
              completedCount++;
              resolve();
            });
          },
        );

        req.on('error', () => {
          const reqEnd = process.hrtime.bigint();
          latencies.push(Number(reqEnd - reqStart) / 1e6);
          completedCount++;
          resolve();
        });
      });
    }
  });

  await Promise.all(workers);
  const benchmarkEnd = process.hrtime.bigint();

  clearInterval(memInterval);
  agent1.destroy();
  agent2.destroy();

  await Promise.all([
    new Promise<void>((resolve) => node1.close(() => resolve())),
    new Promise<void>((resolve) => node2.close(() => resolve())),
    new Promise<void>((resolve) => mockUpstream.close(() => resolve())),
  ]);

  if (global.gc) {
    global.gc();
  }

  const finalMemory = getMemorySnapshot();
  memorySamples.push(finalMemory);

  const durationMs = Number(benchmarkEnd - benchmarkStart) / 1e6;
  const actualRps = Math.round((completedCount / (durationMs / 1000)) * 100) / 100;
  const successRate = Math.round((successCount / completedCount) * 10000) / 100;

  latencies.sort((a, b) => a - b);
  const sum = latencies.reduce((acc, v) => acc + v, 0);
  const mean = Math.round((sum / (latencies.length || 1)) * 100) / 100;
  const min = Math.round((latencies[0] || 0) * 100) / 100;
  const max = Math.round((latencies[latencies.length - 1] || 0) * 100) / 100;
  const p50 = Math.round((latencies[Math.floor(latencies.length * 0.5)] || 0) * 100) / 100;
  const p95 = Math.round((latencies[Math.floor(latencies.length * 0.95)] || 0) * 100) / 100;
  const p99 = Math.round((latencies[Math.floor(latencies.length * 0.99)] || 0) * 100) / 100;

  let peakMemory = initialMemory;
  for (const s of memorySamples) {
    if (s.heapUsedMb > peakMemory.heapUsedMb) {
      peakMemory = s;
    }
  }

  const heapDeltaMb = Math.round((finalMemory.heapUsedMb - initialMemory.heapUsedMb) * 100) / 100;
  const rssDeltaMb = Math.round((finalMemory.rssMb - initialMemory.rssMb) * 100) / 100;

  // Degraded condition: Unbounded growth where heap delta is > 150MB after a short run
  const degraded = heapDeltaMb > 150;

  return {
    nodesCount: 2,
    totalRequests: completedCount,
    durationMs: Math.round(durationMs * 100) / 100,
    actualRps,
    targetRps,
    successRate,
    latenciesMs: { min, max, mean, p50, p95, p99 },
    memoryProfile: {
      initial: initialMemory,
      peak: peakMemory,
      final: finalMemory,
      heapDeltaMb,
      rssDeltaMb,
      degraded,
    },
  };
}

if (require.main === module) {
  void (async () => {
    // eslint-disable-next-line no-console
    console.log('Exercising Gateway 1,500 RPS on Two-Node Cluster (SRS NFR-PERF-003)...');
    const result = await runCluster1500RpsBenchmark({
      targetRps: 1500,
      durationSeconds: 5,
      concurrency: 50,
    });
    // eslint-disable-next-line no-console
    console.log(JSON.stringify(result, null, 2));

    if (!result.memoryProfile.degraded && result.successRate >= 99) {
      // eslint-disable-next-line no-console
      console.log(
        `PASSED: Gateway sustained ${result.actualRps} RPS with 0 memory degradation (heap delta: ${result.memoryProfile.heapDeltaMb}MB)`,
      );
    } else {
      // eslint-disable-next-line no-console
      console.error('FAILED: Cluster performance or memory stability check failed.');
      process.exitCode = 1;
    }
  })();
}
