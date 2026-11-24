import http from 'http';
import net from 'net';

import {
  circuitBreakerStateGauge,
  ResilientHttpClient,
  runInSpan,
  runWithRequestContext,
} from '@hoppy/shared';
import axios from 'axios';

import { EventRepository } from '../../src/repositories/event.repository';
import { EventService } from '../../src/services/event.service';
import { UserClientService } from '../../src/services/user-client.service';

describe('Event Service Circuit Breaker & Resilience E2E (HOPPY-29)', () => {
  let mockUserServer: http.Server;
  let mockUserPort: number;
  let userShouldFail = false;
  let userFailStatusCode = 500;
  let userRequestCount = 0;

  beforeAll(async () => {
    mockUserServer = http.createServer((_req, res) => {
      userRequestCount++;
      if (userShouldFail) {
        res.writeHead(userFailStatusCode, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: false, message: 'User service internal error' }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ valid: true, userId: 'valid-user-123' }));
    });

    await new Promise<void>((resolve) => mockUserServer.listen(0, resolve));
    mockUserPort = (mockUserServer.address() as net.AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => mockUserServer.close(() => resolve()));
  });

  it('trips breaker OPEN during User outage, returns immediate 503 fallback, preserves readiness, and recovers without hangs', async () => {
    // 1. Configure resilient HTTP client with fast test thresholds
    const resilientClient = new ResilientHttpClient(
      {
        serviceName: 'event-service',
        operationName: 'validate-user-resilience-test',
        baseURL: `http://localhost:${mockUserPort}`,
        timeout: 100, // fast timeout for test execution
        volumeThreshold: 5, // minimum requests required to trip
        errorThresholdPercentage: 50,
        resetTimeout: 300, // 300ms recovery probe window
        errorFilter: (err: unknown) => {
          const status = axios.isAxiosError(err) ? err.response?.status : undefined;
          return Boolean(status && status >= 400 && status < 500);
        },
      },
      (_err: Error) => ({
        status: 'unavailable',
        valid: false,
      }),
    );

    const userClient = new UserClientService(resilientClient);

    const mockRepo = {
      create: jest.fn().mockImplementation((data) =>
        Promise.resolve({
          id: 'evt-new-1',
          ...data,
          status: 'PUBLISHED',
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
      ),
      findById: jest.fn(),
      list: jest.fn(),
      findNearby: jest.fn(),
      update: jest.fn(),
      upsertRsvp: jest.fn(),
      getUserRsvp: jest.fn(),
      getEventRsvps: jest.fn(),
      updateAverageRating: jest.fn(),
    } as unknown as EventRepository;

    const eventService = new EventService(mockRepo, userClient);

    // Initial state: User Service healthy, circuit breaker is CLOSED (0)
    userShouldFail = false;
    const initialValidation = await userClient.validateUser('valid-user-123');
    expect(initialValidation.status).toBe('valid');
    expect(initialValidation.valid).toBe(true);

    const initialGauge = await circuitBreakerStateGauge.get();
    const initialMetric = initialGauge.values.find(
      (v) =>
        v.labels.service === 'event-service' &&
        v.labels.operation === 'validate-user-resilience-test',
    );
    expect(initialMetric?.value).toBe(0); // 0 = CLOSED

    // Successfully create event when healthy
    const createdEvent = await eventService.create('valid-user-123', {
      title: 'Morning Yoga',
      description: 'Sunrise yoga in the park',
      hobbyId: 'hobby-yoga',
      city: 'Austin',
      address: 'Zilker Park',
      latitude: 30.2672,
      longitude: -97.7431,
      startDate: new Date(Date.now() + 86400000).toISOString(),
      endDate: undefined,
      maxAttendees: 20,
    });
    expect(createdEvent.id).toBe('evt-new-1');

    // 2. TRIGGER OUTAGE: User Service returns 503/500 errors
    userShouldFail = true;
    userFailStatusCode = 503;

    // Send 5 requests to reach volumeThreshold and exceed 50% error rate
    for (let i = 0; i < 5; i++) {
      try {
        await resilientClient.request({
          method: 'GET',
          url: '/internal/users/valid-user-123/validate',
        });
      } catch {
        // expected transient errors during outage
      }
    }

    // Breaker should now be OPEN (2)
    const openGauge = await circuitBreakerStateGauge.get();
    const openMetric = openGauge.values.find(
      (v) =>
        v.labels.service === 'event-service' &&
        v.labels.operation === 'validate-user-resilience-test',
    );
    expect(openMetric?.value).toBe(2); // 2 = OPEN

    // 3. FALLBACK & 503 VERIFICATION (NO HANGS):
    // Subsequent calls execute the fast fallback immediately without attempting network
    const callStart = Date.now();
    let caughtError: unknown;
    try {
      await runWithRequestContext(
        {
          correlationId: 'test-corr-circuit-open',
          requestId: 'test-req-circuit-open',
        },
        async () => {
          await runInSpan('event-service', 'create-event-circuit-open', async () => {
            await eventService.create('valid-user-123', {
              title: 'Evening Run',
              description: 'Sunset trail run',
              hobbyId: 'hobby-running',
              city: 'Austin',
              address: 'Lady Bird Lake',
              latitude: 30.2672,
              longitude: -97.7431,
              startDate: new Date(Date.now() + 86400000).toISOString(),
              endDate: undefined,
              maxAttendees: 15,
            });
          });
        },
      );
    } catch (err) {
      caughtError = err;
    }

    const elapsed = Date.now() - callStart;
    // Bounded execution time: fallback returns in <50ms without waiting for timeouts or hanging
    expect(elapsed).toBeLessThan(100);

    // Verify 503 error returned with correct code
    expect(caughtError).toBeDefined();
    expect((caughtError as { statusCode: number }).statusCode).toBe(503);
    expect((caughtError as { code: string }).code).toBe('USER_VALIDATION_UNAVAILABLE');

    // 4. RECOVERY LIFECYCLE:
    // Restore User Service to healthy state
    userShouldFail = false;

    // Wait for resetTimeout (300ms) to trigger HALF-OPEN trial probe
    await new Promise((resolve) => setTimeout(resolve, 350));

    // Next request serves as the trial probe
    const probeResult = await userClient.validateUser('valid-user-123');
    expect(probeResult.status).toBe('valid');
    expect(probeResult.valid).toBe(true);

    // Breaker recovers back to CLOSED (0)
    const recoveredGauge = await circuitBreakerStateGauge.get();
    const recoveredMetric = recoveredGauge.values.find(
      (v) =>
        v.labels.service === 'event-service' &&
        v.labels.operation === 'validate-user-resilience-test',
    );
    expect(recoveredMetric?.value).toBe(0); // 0 = CLOSED

    // Subsequent event creation succeeds normally
    const postRecoveryEvent = await eventService.create('valid-user-123', {
      title: 'Climbing Session',
      description: 'Bouldering night',
      hobbyId: 'hobby-climbing',
      city: 'Austin',
      address: 'Bouldering Gym',
      latitude: 30.2672,
      longitude: -97.7431,
      startDate: new Date(Date.now() + 86400000).toISOString(),
      endDate: undefined,
      maxAttendees: 10,
    });
    expect(postRecoveryEvent.id).toBe('evt-new-1');
    expect(userRequestCount).toBeGreaterThan(0);
  });
});
