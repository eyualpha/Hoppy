import { NextFunction, Request, Response, Router } from 'express';
import {
  collectDefaultMetrics,
  Counter,
  Gauge,
  Histogram,
  register as defaultRegistry,
  Registry,
} from 'prom-client';

import { circuitBreakerStateGauge } from './circuit-breaker';

let defaultMetricsInitialized = false;

export function ensureDefaultMetrics(registry: Registry = defaultRegistry): void {
  if (!defaultMetricsInitialized) {
    try {
      collectDefaultMetrics({ register: registry, prefix: '' });
      defaultMetricsInitialized = true;
    } catch {
      // Metrics might already be registered in test environments
      defaultMetricsInitialized = true;
    }
  }
}

// ── RED Metrics ──

export const httpRequestsTotal =
  (defaultRegistry.getSingleMetric('http_requests_total') as Counter<string>) ||
  new Counter({
    name: 'http_requests_total',
    help: 'Total number of HTTP requests processed',
    labelNames: ['service', 'method', 'route', 'status_code'],
    registers: [defaultRegistry],
  });

export const httpRequestDurationSeconds =
  (defaultRegistry.getSingleMetric('http_request_duration_seconds') as Histogram<string>) ||
  new Histogram({
    name: 'http_request_duration_seconds',
    help: 'Duration of HTTP requests in seconds',
    labelNames: ['service', 'method', 'route', 'status_code'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [defaultRegistry],
  });

export const httpRequestErrorsTotal =
  (defaultRegistry.getSingleMetric('http_request_errors_total') as Counter<string>) ||
  new Counter({
    name: 'http_request_errors_total',
    help: 'Total number of HTTP request errors processed',
    labelNames: ['service', 'method', 'route', 'status_code', 'error_type'],
    registers: [defaultRegistry],
  });

// ── Defined Domain Observability Gauges ──

/**
 * Domain entity gauge: Tracks count of active domain entities managed by the service.
 * Defined meaning:
 * - user-service: total registered users
 * - hobby-service: total active hobbies in catalog
 * - event-service: total published events
 * - notification-service: pending/stored in-app notifications
 * - review-service: total reviews persisted
 */
export const domainEntityGauge =
  (defaultRegistry.getSingleMetric('domain_entities_count') as Gauge<string>) ||
  new Gauge({
    name: 'domain_entities_count',
    help: 'Count of managed domain entities by entity type',
    labelNames: ['service', 'entity_type'],
    registers: [defaultRegistry],
  });

/**
 * Processed domain events counter: Tracks async RabbitMQ domain events consumed.
 */
export const processedEventsTotal =
  (defaultRegistry.getSingleMetric('processed_events_total') as Counter<string>) ||
  new Counter({
    name: 'processed_events_total',
    help: 'Total number of domain events processed by consumers',
    labelNames: ['service', 'event_type'],
    registers: [defaultRegistry],
  });

/**
 * Normalizes HTTP route paths to prevent high-cardinality label explosion in Prometheus.
 * Replaces UUIDs, MongoDB ObjectIds, numeric path IDs, and specific path parameters.
 */
export function normalizeRoute(path: string, baseUrl?: string, routePath?: string): string {
  // If Express route pattern is provided (e.g. '/:id' or '/profile'), prefer that
  let normalized = routePath ? (baseUrl || '') + routePath : (baseUrl || '') + path;

  // Strip query strings
  normalized = normalized.split('?')[0];

  // Specific API patterns:
  // Recommendations by user ID: /api/recommendations/user-123 (except openapi.json)
  if (normalized.startsWith('/api/recommendations/') && !normalized.includes('openapi')) {
    normalized = '/api/recommendations/:userId';
  }

  // Replace standard UUIDs (8-4-4-4-12 hex)
  normalized = normalized.replace(
    /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
    ':id',
  );

  // Replace MongoDB ObjectIds (24 hex characters)
  normalized = normalized.replace(/\b[0-9a-f]{24}\b/gi, ':id');

  // Replace pure numbers between slashes (e.g. /123/ or /123 at end)
  normalized = normalized.replace(/\/(\d+)(?=\/|$)/g, '/:id');

  // Replace multiple slashes with single slash
  normalized = normalized.replace(/\/+/g, '/');

  // Remove trailing slash if longer than 1 character
  if (normalized.length > 1 && normalized.endsWith('/')) {
    normalized = normalized.slice(0, -1);
  }

  return normalized || '/';
}

/**
 * Express middleware to record request count, latency histogram, and errors.
 * Ensures the served registry includes circuit_breaker_state with initial CLOSED (0) value.
 */
export function createMetricsMiddleware(serviceName: string) {
  ensureDefaultMetrics();

  // Initialize circuit breaker gauge for this service to CLOSED (0)
  circuitBreakerStateGauge.set({ service: serviceName, operation: 'main' }, 0);

  return (req: Request, res: Response, next: NextFunction): void => {
    // Skip recording metrics for the /metrics scraper endpoint itself to avoid recursion/skew
    if (req.path === '/metrics') {
      next();
      return;
    }

    const startHrTime = process.hrtime();

    res.on('finish', () => {
      const diff = process.hrtime(startHrTime);
      const durationInSeconds = diff[0] + diff[1] / 1e9;
      const route = normalizeRoute(req.path, req.baseUrl, req.route?.path);
      const statusCode = res.statusCode.toString();

      httpRequestsTotal.inc({
        service: serviceName,
        method: req.method,
        route,
        status_code: statusCode,
      });

      httpRequestDurationSeconds.observe(
        {
          service: serviceName,
          method: req.method,
          route,
          status_code: statusCode,
        },
        durationInSeconds,
      );

      if (res.statusCode >= 400) {
        const errorType = res.statusCode >= 500 ? '5xx' : '4xx';
        httpRequestErrorsTotal.inc({
          service: serviceName,
          method: req.method,
          route,
          status_code: statusCode,
          error_type: errorType,
        });
      }
    });

    next();
  };
}

/**
 * Express router exposing the /metrics endpoint in Prometheus exposition format.
 */
export function createMetricsRouter(registry: Registry = defaultRegistry): Router {
  const router = Router();

  router.get('/metrics', async (_req: Request, res: Response) => {
    res.setHeader('Content-Type', registry.contentType);
    const metrics = await registry.metrics();
    res.status(200).send(metrics);
  });

  return router;
}

export { circuitBreakerStateGauge } from './circuit-breaker';
export { defaultRegistry };
