import express from 'express';
import request from 'supertest';

import { checkMongoose, checkPrisma, checkRabbitMQ, createHealthRouter } from '../src/utils/health';

describe('Standardized Health Probes (/health and /health/ready)', () => {
  describe('Liveness Probe (GET /health)', () => {
    it('reports process health and uptime with 200 status', async () => {
      const app = express();
      app.use(createHealthRouter({ serviceName: 'test-service' }));

      const res = await request(app).get('/health');
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        status: 'healthy',
        service: 'test-service',
      });
      expect(typeof res.body.uptime).toBe('number');
      expect(typeof res.body.timestamp).toBe('string');
    });
  });

  describe('Readiness Probe (GET /health/ready and /ready alias)', () => {
    it('returns 200 and ready when all required dependencies are UP', async () => {
      const app = express();
      app.use(
        createHealthRouter({
          serviceName: 'test-service',
          checks: {
            database: async () => 'UP',
            rabbitmq: async () => true,
          },
        }),
      );

      const res = await request(app).get('/health/ready');
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        status: 'ready',
        service: 'test-service',
        checks: {
          database: 'UP',
          rabbitmq: 'UP',
        },
        timestamp: expect.any(String),
      });

      // Alias /ready returns the exact same readiness structure
      const aliasRes = await request(app).get('/ready');
      expect(aliasRes.status).toBe(200);
      expect(aliasRes.body).toMatchObject({
        status: 'ready',
        service: 'test-service',
        checks: {
          database: 'UP',
          rabbitmq: 'UP',
        },
      });
    });

    it('returns 503 and not_ready when a required dependency fails, and recovers automatically', async () => {
      let isDbHealthy = false;
      const app = express();
      app.use(
        createHealthRouter({
          serviceName: 'test-service',
          checks: {
            database: async () => (isDbHealthy ? 'UP' : 'DOWN'),
            rabbitmq: async () => 'UP',
          },
        }),
      );

      // 1. Initial failing state -> 503
      const res1 = await request(app).get('/health/ready');
      expect(res1.status).toBe(503);
      expect(res1.body).toMatchObject({
        status: 'not_ready',
        service: 'test-service',
        checks: {
          database: 'DOWN',
          rabbitmq: 'UP',
        },
      });

      // 2. Dependency recovers -> automatically returns 200
      isDbHealthy = true;
      const res2 = await request(app).get('/health/ready');
      expect(res2.status).toBe(200);
      expect(res2.body).toMatchObject({
        status: 'ready',
        checks: {
          database: 'UP',
          rabbitmq: 'UP',
        },
      });
    });

    it('bounds hanging dependency checks to timeoutMs (within SRS 200ms limit)', async () => {
      const app = express();
      app.use(
        createHealthRouter({
          serviceName: 'test-service',
          timeoutMs: 50,
          checks: {
            hangingService: async () => {
              // Hang for 2 seconds
              await new Promise((r) => setTimeout(r, 2000));
              return 'UP';
            },
          },
        }),
      );

      const start = Date.now();
      const res = await request(app).get('/health/ready');
      const elapsed = Date.now() - start;

      // Must respond bounded well below 200ms
      expect(elapsed).toBeLessThan(150);
      expect(res.status).toBe(503);
      expect(res.body.checks.hangingService).toBe('DOWN');
    });
  });

  describe('Built-in Dependency Check Helpers', () => {
    it('checkPrisma returns UP on success and DOWN on error', async () => {
      const successfulPrisma = { $queryRaw: jest.fn().mockResolvedValue([{ 1: 1 }]) };
      const failingPrisma = {
        $queryRaw: jest.fn().mockRejectedValue(new Error('Connection lost')),
      };

      expect(await checkPrisma(successfulPrisma)()).toBe('UP');
      expect(await checkPrisma(failingPrisma)()).toBe('DOWN');
    });

    it('checkMongoose returns UP when readyState is 1 and DOWN otherwise', () => {
      const connectedMongoose = { connection: { readyState: 1 } };
      const disconnectedMongoose = { connection: { readyState: 0 } };

      expect(checkMongoose(connectedMongoose)()).toBe('UP');
      expect(checkMongoose(disconnectedMongoose)()).toBe('DOWN');
    });

    it('checkRabbitMQ returns UP when isConnected() is true and DOWN otherwise', async () => {
      const connectedPublisher = { isConnected: () => true };
      const disconnectedPublisher = { isConnected: () => false };

      expect(await checkRabbitMQ(connectedPublisher)()).toBe('UP');
      expect(await checkRabbitMQ(disconnectedPublisher)()).toBe('DOWN');

      // Test string URL path
      const checkFn = checkRabbitMQ('amqp://localhost:5672', 50);
      const res = await checkFn();
      expect(['UP', 'DOWN']).toContain(res);
    });
  });
});
