# Phase 4 — Resilience & Observability (Weeks 7–8)

> **Goal**: Fortify the microservice landscape with production resilience patterns (**Circuit Breaker**, **Retry with Exponential Backoff**) and full-stack observability (**Prometheus Metrics**, **Grafana Dashboards**, **Jaeger Distributed Tracing**, and **Structured Correlated Logging**).

---

## 📋 Objectives & Learning Milestones

- [ ] **Circuit Breaker Pattern**: Prevent cascading failures using `opossum` with fallbacks and state monitoring.
- [ ] **Idempotent Retry Strategies**: Graceful recovery from transient network errors via `axios-retry`.
- [ ] **Comprehensive Health Probes**: Detailed `/health` (liveness) and `/health/ready` (readiness) checking downstream dependencies.
- [ ] **Prometheus Metrics Instrumentation**: Exposing RED metrics (Rate, Errors, Duration) and custom domain gauges.
- [ ] **Distributed Request Tracing**: Correlating spans across Gateway $\rightarrow$ Service A $\rightarrow$ Service B using OpenTelemetry and Jaeger.
- [ ] **Correlated Structured Logging**: Attaching trace and request IDs to every JSON log entry.

---

## 🏗️ Observability & Resilience Architecture

```mermaid
flowchart TD
    Client["Client Request"] --> GW["API Gateway\n(Extracts/Injects TraceContext)"]
    
    subgraph Services
        US["User Service"]
        ES["Event Service\n(With Circuit Breaker)"]
        MS["Matching Service"]
    end

    GW -->|Trace Context + RequestID| ES
    ES -->|Protected by Opossum Circuit Breaker| US

    subgraph Observability
        Prom["Prometheus\n(Pulls /metrics every 15s)"]
        Graf["Grafana\n(Visualizes Dashboards)"]
        Jaeg["Jaeger Collector & UI\n(Ingests OpenTelemetry Spans)"]
    end

    GW -.->|Otel Spans| Jaeg
    ES -.->|Otel Spans| Jaeg
    US -.->|Otel Spans| Jaeg
    MS -.->|Otel Spans| Jaeg

    Prom -->|Scrapes| GW
    Prom -->|Scrapes| ES
    Prom -->|Scrapes| US
    Prom -->|Scrapes| MS
    Graf -->|Queries| Prom
```

---

## 1. Circuit Breaker (`shared/utils/circuit-breaker.ts`)

We protect synchronous inter-service calls (like Event Service $\rightarrow$ User Service) using `opossum`. If User Service goes down or lags, the circuit trips OPEN, returning an immediate fallback response without exhausting connection pools.

### Architectural Rules & Invariants:
- **Wrap Retry Client**: The circuit breaker executes requests through the `retryClient`. Transient errors are retried up to 3 times internally; if all retries fail, it counts as a single failure toward the breaker's error threshold.
- **Minimum Volume Threshold (`volumeThreshold: 5`)**: The circuit requires at least 5 requests within the 10-second rolling window (`rollingCountTimeout: 10000`) before evaluating the 50% failure rate threshold (`errorThresholdPercentage: 50`). This prevents 1 or 2 isolated failures from prematurely opening the circuit before a statistically significant sample is reached.
- **Probe HALF-OPEN State**: When OPEN, the breaker waits for `resetTimeout: 10000` (10 seconds) before sending a trial probe in the HALF-OPEN state. A successful probe recovers the circuit back to CLOSED; a failed probe re-trips the circuit back to OPEN.
- **Typed Fallbacks**: Breaker fallbacks return shapes matching caller expectations (for example, `{ status: 'unavailable', valid: false }` for `UserValidationResult`), avoiding unhandled crashes in callers.
- **Terminal Error Filtering**: 4xx client errors (400, 401, 403, 404, 422) are domain responses, not downstream outages, and are filtered by `errorFilter` so they do not count toward circuit breaker failure rates.

```typescript
import CircuitBreaker from 'opossum';
import { AxiosInstance, AxiosRequestConfig, AxiosResponse } from 'axios';
import { Gauge, register as defaultRegistry } from 'prom-client';
import { createRetryClient } from './http-retry';

// Prometheus gauge for circuit breaker state (0 = CLOSED, 1 = HALF-OPEN, 2 = OPEN)
export const circuitBreakerStateGauge =
  (defaultRegistry.getSingleMetric('circuit_breaker_state') as Gauge<string>) ||
  new Gauge({
    name: 'circuit_breaker_state',
    help: 'State of the circuit breaker: 0=CLOSED, 1=HALF_OPEN, 2=OPEN',
    labelNames: ['service', 'operation'],
  });

export interface BreakerConfig {
  serviceName: string;
  operationName: string;
  timeout?: number; // Total timeout for the operation (ms), default 5000ms
  errorThresholdPercentage?: number; // % failures before opening, default 50% per NFR-REL-001
  resetTimeout?: number; // Time before attempting half-open probe (ms), default 10000ms per NFR-REL-001
  rollingCountTimeout?: number; // Window for evaluating error rate (ms), default 10000ms
  volumeThreshold?: number; // Minimum requests in rolling window before threshold evaluation (default: 5)
  retryClient?: AxiosInstance; // Custom retry client; defaults to createRetryClient()
  baseURL?: string;
  allowUnsafeWriteRetries?: boolean;
  errorFilter?: (error: unknown) => boolean;
  fallback?: FallbackFunction;
}
```

---

## 2. Retry with Exponential Backoff (`shared/utils/http-retry.ts`)

Graceful recovery from transient network errors via `axios-retry`.

### Safety & Idempotency Rules:
- **Unsafe Writes (POST / PATCH)**: Unsafe writes without an explicit `Idempotency-Key` or `X-Idempotency-Key` header MUST NOT be retried, even on network errors or 503 Service Unavailable.
- **503 Handling Respects Method Safety**: 503 is retried for safe/idempotent methods (`GET`, `HEAD`, `OPTIONS`, `PUT`, `DELETE`) or protected writes carrying an idempotency key, but never for unprotected mutations.
- **Bounded Exponential Backoff with Jitter**:
  - Attempt 1: 400ms + jitter (up to 100ms)
  - Attempt 2: 800ms + jitter (up to 100ms)
  - Attempt 3: 1600ms + jitter (up to 100ms)
- **Terminal Client Errors**: 4xx errors (400, 401, 403, 404, 409, 422) and 501 Not Implemented are rejected immediately without retrying.

```typescript
import axios, { AxiosError, AxiosInstance, AxiosRequestConfig } from 'axios';
import axiosRetry from 'axios-retry';

export function createRetryClient(options: RetryClientOptions = {}): AxiosInstance {
  const {
    baseURL,
    timeout = 3000,
    retries = 3,
    headers = {},
    allowUnsafeWriteRetries = false,
    onRetry,
  } = options;

  const client = axios.create({ baseURL, timeout, headers });

  axiosRetry(client, {
    retries,
    retryDelay: (retryCount) => {
      // 400ms, 800ms, 1600ms backoff schedule
      const delay = Math.pow(2, retryCount) * 200;
      const jitter = Math.random() * 100;
      return delay + jitter;
    },
    retryCondition: (error: AxiosError) => {
      return isEligibleForRetry(error, allowUnsafeWriteRetries);
    },
    onRetry: (retryCount, error, requestConfig) => {
      if (onRetry) {
        onRetry(retryCount, error, requestConfig);
      }
    },
  });

  return client;
}
```

---

## 3. Standardized Health Probes (`/health` & `/health/ready`)

Every microservice implements deep health checks distinguishing between liveness (process up) and readiness (ready to take traffic).

```typescript
import { Router, Request, Response } from 'express';
import { PrismaClient } from '@prisma/client';
import amqp from 'amqplib';

export function createHealthRouter(prisma?: PrismaClient, rabbitUrl?: string): Router {
  const router = Router();

  // Liveness Probe (K8s: livenessProbe)
  router.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'UP',
      uptime: process.uptime(),
      timestamp: new Date().toISOString()
    });
  });

  // Readiness Probe (K8s: readinessProbe)
  router.get('/health/ready', async (_req: Request, res: Response) => {
    const checks: Record<string, string> = {};
    let isReady = true;

    // 1. Database Check
    if (prisma) {
      try {
        await prisma.$queryRaw`SELECT 1`;
        checks.database = 'UP';
      } catch (err) {
        checks.database = 'DOWN';
        isReady = false;
      }
    }

    // 2. RabbitMQ Check
    if (rabbitUrl) {
      try {
        const conn = await amqp.connect(rabbitUrl);
        await conn.close();
        checks.rabbitmq = 'UP';
      } catch (err) {
        checks.rabbitmq = 'DOWN';
        isReady = false;
      }
    }

    const statusCode = isReady ? 200 : 503;
    res.status(statusCode).json({
      status: isReady ? 'READY' : 'DEGRADED',
      checks,
      timestamp: new Date().toISOString()
    });
  });

  return router;
}
```

---

## 4. Prometheus Metrics

### Setup with `prom-client` in Express
```typescript
import { collectDefaultMetrics, Registry, Counter, Histogram } from 'prom-client';
import { Request, Response, NextFunction } from 'express';

export const register = new Registry();
collectDefaultMetrics({ register, prefix: 'hoppy_' });

export const httpRequestDuration = new Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.01, 0.05, 0.1, 0.3, 0.5, 1, 2, 5],
  registers: [register]
});

export const httpRequestsTotal = new Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests processed',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register]
});

export function metricsMiddleware(req: Request, res: Response, next: NextFunction) {
  const start = process.hrtime();
  res.on('finish', () => {
    const diff = process.hrtime(start);
    const durationInSeconds = diff[0] + diff[1] / 1e9;
    const route = req.route ? req.route.path : req.path;

    httpRequestsTotal.inc({
      method: req.method,
      route,
      status_code: res.statusCode.toString()
    });

    httpRequestDuration.observe(
      {
        method: req.method,
        route,
        status_code: res.statusCode.toString()
      },
      durationInSeconds
    );
  });
  next();
}
```

### Prometheus Config (`infra/monitoring/prometheus.yml`)
```yaml
global:
  scrape_interval: 15s
  evaluation_interval: 15s

scrape_configs:
  - job_name: 'api-gateway'
    static_configs:
      - targets: ['api-gateway:3000']

  - job_name: 'user-service'
    static_configs:
      - targets: ['user-service:4001']

  - job_name: 'hobby-service'
    static_configs:
      - targets: ['hobby-service:4002']

  - job_name: 'event-service'
    static_configs:
      - targets: ['event-service:4003']

  - job_name: 'matching-service'
    static_configs:
      - targets: ['matching-service:4005']
```

---

## 5. Distributed Tracing with Jaeger & OpenTelemetry

### Shared OpenTelemetry Tracing Initialization (`shared/utils/tracing.ts`)
Run before any other modules load:

```typescript
import { NodeSDK } from '@opentelemetry/sdk-node';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-grpc';

const serviceName = process.env.SERVICE_NAME || 'unknown-service';

const traceExporter = new OTLPTraceExporter({
  url: process.env.OTEL_EXPORTER_OTLP_ENDPOINT || 'http://jaeger:4317'
});

export const otelSdk = new NodeSDK({
  serviceName,
  traceExporter,
  instrumentations: [
    getNodeAutoInstrumentations({
      '@opentelemetry/instrumentation-fs': { enabled: false }
    })
  ]
});

otelSdk.start();
console.log(`[OpenTelemetry] Tracing initialized for ${serviceName}`);

process.on('SIGTERM', () => {
  otelSdk.shutdown().finally(() => process.exit(0));
});
```

---

## 6. Structured Correlated Logging with Winston

```typescript
import winston from 'winston';
import { trace, context } from '@opentelemetry/api';

const tracingFormat = winston.format((info) => {
  const span = trace.getSpan(context.active());
  if (span) {
    const spanContext = span.spanContext();
    info.traceId = spanContext.traceId;
    info.spanId = spanContext.spanId;
  }
  return info;
});

export const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    tracingFormat(),
    winston.format.json()
  ),
  defaultMeta: { service: process.env.SERVICE_NAME },
  transports: [new winston.transports.Console()]
});
```

Sample output:
```json
{
  "timestamp": "2026-10-28T09:12:34.120Z",
  "level": "info",
  "message": "Event created successfully",
  "service": "event-service",
  "traceId": "4bf92f3577b34da6a3ce929d0e0e4736",
  "spanId": "00f067aa0ba902b7",
  "eventId": "e92b3c10-28b9-4d6b-9c6f-00912cb84193"
}
```

---

## 7. Monitoring Infrastructure in `infra/docker-compose.yml`

```yaml
  prometheus:
    image: prom/prometheus:v2.52.0
    container_name: hoppy-prometheus
    volumes:
      - ./monitoring/prometheus.yml:/etc/prometheus/prometheus.yml:ro
      - prometheus_data:/prometheus
    ports:
      - "9090:9090"
    networks:
      - hoppy-network

  grafana:
    image: grafana/grafana:11.0.0
    container_name: hoppy-grafana
    environment:
      - GF_SECURITY_ADMIN_PASSWORD=admin
    volumes:
      - ./monitoring/grafana/provisioning:/etc/grafana/provisioning:ro
      - grafana_data:/var/lib/grafana
    ports:
      - "3001:3000"
    depends_on:
      - prometheus
    networks:
      - hoppy-network

  jaeger:
    image: jaegertracing/all-in-one:1.57
    container_name: hoppy-jaeger
    environment:
      - COLLECTOR_OTLP_ENABLED=true
    ports:
      - "16686:16686" # Jaeger Web UI
      - "4317:4317"   # OTLP gRPC receiver
      - "4318:4318"   # OTLP HTTP receiver
    networks:
      - hoppy-network

volumes:
  prometheus_data:
  grafana_data:
```

---

## 8. Verification & Stress Testing Chaos

1. **Start entire stack with monitoring**:
   ```bash
   docker compose up -d
   ```
2. **Access Monitoring Dashboards**:
   - Prometheus: `http://localhost:9090`
   - Grafana: `http://localhost:3001` (login `admin` / `admin`)
   - Jaeger Tracing: `http://localhost:16686`
3. **Trigger Chaos (Circuit Breaker Verification)**:
   ```bash
   # Stop User Service while Event Service is taking traffic
   docker compose stop user-service

   # Attempt to create an event that requires user verification
   curl -X POST http://localhost:3000/api/events ...
   ```
   - Observe: Call triggers fallback without hanging.
   - Prometheus query `circuit_breaker_state` changes from 0 to 2 (`OPEN`).
   - Jaeger UI displays degraded spans with caught error attributes.

