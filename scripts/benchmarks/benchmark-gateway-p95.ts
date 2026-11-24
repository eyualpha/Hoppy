process.env.NODE_ENV = process.env.NODE_ENV || 'test';

import http from 'http';
import net from 'net';

import jwt from 'jsonwebtoken';

import app from '../../services/api-gateway/src/app';
import { config } from '../../services/api-gateway/src/config';
import { gatewayRecommendationService } from '../../services/api-gateway/src/services/recommendation-fallback.service';

export interface BenchmarkResult {
  totalRequests: number;
  concurrency: number;
  durationMs: number;
  throughputRps: number;
  latenciesMs: {
    min: number;
    max: number;
    mean: number;
    p50: number;
    p90: number;
    p95: number;
    p99: number;
  };
  successRate: number;
}

export function calculatePercentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.max(0, Math.min(index, sorted.length - 1))];
}

export async function runGatewayReadBenchmark(
  options: {
    totalRequests?: number;
    concurrency?: number;
  } = {},
): Promise<BenchmarkResult> {
  const totalRequests = options.totalRequests ?? 1000;
  const concurrency = options.concurrency ?? 25;

  // 1. Mock upstream microservices for read routing
  const mockUpstreams = http.createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    if (req.url?.includes('events')) {
      res.end(
        JSON.stringify({
          success: true,
          data: [
            { id: '1', title: 'Tech Talk', city: 'Austin', latitude: 30.26, longitude: -97.74 },
          ],
        }),
      );
    } else if (req.url?.includes('hobbies')) {
      res.end(
        JSON.stringify({
          success: true,
          data: [{ id: '1', name: 'Climbing', difficulty: 'intermediate' }],
        }),
      );
    } else if (req.url?.includes('recommendations')) {
      res.end(
        JSON.stringify({
          userId: 'user-123',
          recommendations: [{ hobbyId: 'h1', score: 0.95, name: 'Climbing' }],
          cached: true,
        }),
      );
    } else {
      res.end(JSON.stringify({ success: true, status: 'ok' }));
    }
  });

  await new Promise<void>((resolve) => mockUpstreams.listen(0, resolve));
  const upstreamPort = (mockUpstreams.address() as net.AddressInfo).port;

  // Temporarily override proxy environment to hit local mock upstreams
  process.env.EVENT_SERVICE_URL = `http://localhost:${upstreamPort}`;
  process.env.HOBBY_SERVICE_URL = `http://localhost:${upstreamPort}`;
  process.env.USER_SERVICE_URL = `http://localhost:${upstreamPort}`;
  process.env.MATCHING_SERVICE_URL = `http://localhost:${upstreamPort}`;
  gatewayRecommendationService.setBaseURL(`http://localhost:${upstreamPort}`);

  // 2. Start Gateway HTTP server
  const gatewayServer = http.createServer(app);
  await new Promise<void>((resolve) => gatewayServer.listen(0, resolve));
  const gatewayPort = (gatewayServer.address() as net.AddressInfo).port;

  const testToken = jwt.sign(
    { userId: 'bench-user-1', email: 'bench@example.com', role: 'USER' },
    config.jwt.accessSecret,
    { expiresIn: '1h' },
  );

  const readPaths = [
    '/health',
    '/health/ready',
    '/ready',
    '/api/events',
    '/api/hobbies',
    '/api/recommendations/bench-user-1',
  ];

  const agent = new http.Agent({ keepAlive: true, maxSockets: concurrency });
  const latencies: number[] = [];
  let successCount = 0;
  let errorCount = 0;

  const startBenchmark = process.hrtime.bigint();

  let nextIndex = 0;
  const workers = Array.from({ length: concurrency }).map(async () => {
    while (nextIndex < totalRequests) {
      const idx = nextIndex++;
      const path = readPaths[idx % readPaths.length];

      const reqStart = process.hrtime.bigint();
      await new Promise<void>((resolve) => {
        const req = http.get(
          {
            hostname: 'localhost',
            port: gatewayPort,
            path,
            agent,
            headers: {
              'x-correlation-id': `bench-${idx}`,
              'x-request-id': `bench-${idx}`,
              'x-forwarded-for': `10.0.${idx % 200}.${(Math.floor(idx / 200) % 200) + 1}`,
              authorization: `Bearer ${testToken}`,
            },
          },
          (res) => {
            res.resume();
            res.on('end', () => {
              const reqEnd = process.hrtime.bigint();
              const durationMs = Number(reqEnd - reqStart) / 1e6;
              latencies.push(durationMs);
              if (res.statusCode && res.statusCode < 500) {
                successCount++;
              } else {
                errorCount++;
              }
              resolve();
            });
          },
        );

        req.on('error', () => {
          const reqEnd = process.hrtime.bigint();
          latencies.push(Number(reqEnd - reqStart) / 1e6);
          errorCount++;
          resolve();
        });
      });
    }
  });

  await Promise.all(workers);
  const endBenchmark = process.hrtime.bigint();

  agent.destroy();
  await new Promise<void>((resolve) => gatewayServer.close(() => resolve()));
  await new Promise<void>((resolve) => mockUpstreams.close(() => resolve()));

  const totalDurationMs = Number(endBenchmark - startBenchmark) / 1e6;
  latencies.sort((a, b) => a - b);

  const sum = latencies.reduce((acc, v) => acc + v, 0);
  const mean = Math.round((sum / (latencies.length || 1)) * 100) / 100;
  const min = Math.round((latencies[0] || 0) * 100) / 100;
  const max = Math.round((latencies[latencies.length - 1] || 0) * 100) / 100;
  const p50 = Math.round(calculatePercentile(latencies, 50) * 100) / 100;
  const p90 = Math.round(calculatePercentile(latencies, 90) * 100) / 100;
  const p95 = Math.round(calculatePercentile(latencies, 95) * 100) / 100;
  const p99 = Math.round(calculatePercentile(latencies, 99) * 100) / 100;

  const throughputRps = Math.round((totalRequests / (totalDurationMs / 1000)) * 100) / 100;
  const successRate = Math.round((successCount / totalRequests) * 10000) / 100;

  return {
    totalRequests,
    concurrency,
    durationMs: Math.round(totalDurationMs * 100) / 100,
    throughputRps,
    latenciesMs: { min, max, mean, p50, p90, p95, p99 },
    successRate,
  };
}

if (require.main === module) {
  void (async () => {
    // eslint-disable-next-line no-console
    console.log('Starting Gateway Read p95 Benchmark (SRS NFR-PERF-001)...');
    const result = await runGatewayReadBenchmark({ totalRequests: 1000, concurrency: 25 });
    // eslint-disable-next-line no-console
    console.log(JSON.stringify(result, null, 2));
    if (result.latenciesMs.p95 < 150) {
      // eslint-disable-next-line no-console
      console.log(`PASSED: Gateway read p95 is ${result.latenciesMs.p95}ms (<150ms target)`);
    } else {
      // eslint-disable-next-line no-console
      console.error(`FAILED: Gateway read p95 is ${result.latenciesMs.p95}ms (>=150ms target)`);
      process.exitCode = 1;
    }
  })();
}
