import request from 'supertest';

import app from '../../src/app';

describe('API Gateway Prometheus Metrics Exposure (NFR-OBS-001)', () => {
  it('exposes /metrics in Prometheus exposition format without authentication', async () => {
    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/plain');

    const body = res.text;
    // Circuit breaker state gauge must be present with initial CLOSED (0) state
    expect(body).toContain('circuit_breaker_state');
    expect(body).toContain('service="api-gateway"');

    // RED request metrics
    expect(body).toContain('http_requests_total');
    expect(body).toContain('http_request_duration_seconds');
  });

  it('normalizes route paths to avoid high-cardinality time series explosion', async () => {
    // Invoke an endpoint with UUID
    const randomUuid = '123e4567-e89b-12d3-a456-426614174000';
    await request(app).get(`/api/recommendations/${randomUuid}`);

    const res = await request(app).get('/metrics');
    expect(res.status).toBe(200);

    const body = res.text;
    expect(body).toContain('route="/api/recommendations/:userId"');
    // Ensure the raw UUID does not appear as a route label
    expect(body).not.toContain(`route="/api/recommendations/${randomUuid}"`);
  });
});
