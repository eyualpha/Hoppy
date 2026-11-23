import request from 'supertest';

import app from '../../src/app';

describe('Hobby Service Health Probes (SRS NFR-OBS-002)', () => {
  it('GET /health returns 200 with liveness payload', async () => {
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body.status).toBe('healthy');
    expect(res.body.service).toBe('hobby-service');
    expect(res.body.timestamp).toBeDefined();
  });

  it('GET /health/ready returns readiness probe bounded under 200ms', async () => {
    const start = Date.now();
    const res = await request(app).get('/health/ready');
    const duration = Date.now() - start;

    expect(duration).toBeLessThanOrEqual(200);
    expect([200, 503]).toContain(res.status);
    expect(res.body.service).toBe('hobby-service');
    expect(res.body.checks).toBeDefined();
  });

  it('GET /ready aliases /health/ready per PROJECT.md reconciliation', async () => {
    const res = await request(app).get('/ready');

    expect([200, 503]).toContain(res.status);
    expect(res.body.service).toBe('hobby-service');
    expect(res.body.checks).toBeDefined();
  });

  it('GET /metrics returns 200 with Prometheus metrics and circuit breaker gauge', async () => {
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/plain');
    expect(res.text).toContain('circuit_breaker_state');
    expect(res.text).toContain('service="hobby-service"');
  });
});
