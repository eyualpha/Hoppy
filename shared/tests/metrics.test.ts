import express, { Request, Response } from 'express';
import request from 'supertest';

import {
  createMetricsMiddleware,
  createMetricsRouter,
  domainEntityGauge,
  normalizeRoute,
  processedEventsTotal,
} from '../src/utils/metrics';

describe('Shared Metrics Utility & Middleware', () => {
  describe('normalizeRoute', () => {
    it('normalizes standard UUIDs into :id', () => {
      const input = '/api/events/c94bfa28-44d4-478e-97f3-d852069cb974';
      expect(normalizeRoute(input)).toBe('/api/events/:id');
    });

    it('normalizes UUIDs with nested sub-resources', () => {
      const input = '/api/events/c94bfa28-44d4-478e-97f3-d852069cb974/rsvp';
      expect(normalizeRoute(input)).toBe('/api/events/:id/rsvp');
    });

    it('normalizes 24-character MongoDB ObjectIds into :id', () => {
      const input = '/api/hobbies/507f1f77bcf86cd799439011';
      expect(normalizeRoute(input)).toBe('/api/hobbies/:id');
    });

    it('normalizes numeric route parameters into :id', () => {
      const input = '/api/v1/items/42';
      expect(normalizeRoute(input)).toBe('/api/v1/items/:id');
    });

    it('strips query parameters from the normalized route label', () => {
      const input = '/api/events?status=ACTIVE&limit=10';
      expect(normalizeRoute(input)).toBe('/api/events');
    });

    it('normalizes recommendations user ID paths', () => {
      expect(normalizeRoute('/api/recommendations/user-100')).toBe('/api/recommendations/:userId');
      expect(normalizeRoute('/api/recommendations/user-abc-123')).toBe(
        '/api/recommendations/:userId',
      );
      // openapi.json spec path should not be replaced with :userId
      expect(normalizeRoute('/api/recommendations/openapi.json')).toBe(
        '/api/recommendations/openapi.json',
      );
    });

    it('prefers express routePath when available', () => {
      const result = normalizeRoute('/api/users/profile', '/api/users', '/profile');
      expect(result).toBe('/api/users/profile');
    });

    it('handles trailing slashes gracefully', () => {
      expect(normalizeRoute('/api/events/')).toBe('/api/events');
      expect(normalizeRoute('/')).toBe('/');
    });
  });

  describe('createMetricsMiddleware & createMetricsRouter', () => {
    let app: express.Express;

    beforeEach(() => {
      app = express();
      app.use(createMetricsMiddleware('test-service'));
      app.use(createMetricsRouter());

      app.get('/api/test/hello', (_req: Request, res: Response) => {
        res.status(200).json({ message: 'world' });
      });

      app.get('/api/test/error-client', (_req: Request, res: Response) => {
        res.status(404).json({ error: 'not found' });
      });

      app.get('/api/test/error-server', (_req: Request, res: Response) => {
        res.status(500).json({ error: 'server fault' });
      });
    });

    it('serves Prometheus exposition format on GET /metrics', async () => {
      const res = await request(app).get('/metrics');
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/plain');
      // Must include circuit_breaker_state with initial CLOSED (0)
      expect(res.text).toContain('circuit_breaker_state');
      expect(res.text).toContain('service="test-service"');
      expect(res.text).toContain('operation="main"');
    });

    it('records request count, duration histogram, and errors on incoming requests', async () => {
      await request(app).get('/api/test/hello');
      await request(app).get('/api/test/error-client');
      await request(app).get('/api/test/error-server');

      const res = await request(app).get('/metrics');
      expect(res.status).toBe(200);

      // Verify http_requests_total recorded
      expect(res.text).toContain('http_requests_total');
      expect(res.text).toContain('route="/api/test/hello"');
      expect(res.text).toContain('status_code="200"');

      // Verify duration histogram observed
      expect(res.text).toContain('http_request_duration_seconds_bucket');

      // Verify error counter recorded 4xx and 5xx
      expect(res.text).toContain('http_request_errors_total');
      expect(res.text).toContain('error_type="4xx"');
      expect(res.text).toContain('error_type="5xx"');
    });

    it('does not record metrics for the /metrics endpoint itself', async () => {
      await request(app).get('/metrics');
      const res = await request(app).get('/metrics');
      expect(res.text).not.toContain('route="/metrics"');
    });

    it('supports defined domain gauges and counters', async () => {
      domainEntityGauge.set({ service: 'test-service', entity_type: 'items' }, 42);
      processedEventsTotal.inc({ service: 'test-service', event_type: 'item.created' }, 3);

      const res = await request(app).get('/metrics');
      expect(res.text).toContain(
        'domain_entities_count{service="test-service",entity_type="items"} 42',
      );
      expect(res.text).toContain(
        'processed_events_total{service="test-service",event_type="item.created"} 3',
      );
    });
  });
});
