import { RedisRateLimitStore } from '../../src/config/redis';

describe('RedisRateLimitStore', () => {
  it('should initialize with custom prefix and 60-second window', () => {
    const store = new RedisRateLimitStore('rl:ip:', 60000, null);
    expect(store.prefix).toBe('rl:ip:');
    expect(store.windowSeconds).toBe(60);
  });

  it('should increment hits in memory store fallback and track reset time', async () => {
    const store = new RedisRateLimitStore('rl:ip:', 60000, null);
    const key = '192.168.1.1';

    const first = await store.increment(key);
    expect(first.totalHits).toBe(1);
    expect(first.resetTime.getTime()).toBeGreaterThan(Date.now());

    const second = await store.increment(key);
    expect(second.totalHits).toBe(2);
    expect(second.resetTime.getTime()).toBe(first.resetTime.getTime());
  });

  it('should decrement hit count and reset key', async () => {
    const store = new RedisRateLimitStore('rl:ip:', 60000, null);
    const key = '192.168.1.2';

    await store.increment(key);
    await store.increment(key);
    await store.decrement(key);

    const hit = await store.increment(key);
    expect(hit.totalHits).toBe(2);

    await store.resetKey(key);
    const afterReset = await store.increment(key);
    expect(afterReset.totalHits).toBe(1);
  });

  it('should interact with Redis client multi() pipeline when client is provided', async () => {
    const mockMulti = {
      incr: jest.fn().mockReturnThis(),
      ttl: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([
        [null, 1], // totalHits
        [null, 60], // ttl
      ]),
    };

    const mockRedis = {
      status: 'ready',
      multi: jest.fn().mockReturnValue(mockMulti),
      expire: jest.fn().mockResolvedValue(1),
      decr: jest.fn().mockResolvedValue(0),
      del: jest.fn().mockResolvedValue(1),
    } as unknown as import('ioredis').default;

    const store = new RedisRateLimitStore('rl:ip:', 60000, mockRedis);
    const result = await store.increment('10.0.0.1');

    expect(mockRedis.multi).toHaveBeenCalled();
    expect(mockMulti.incr).toHaveBeenCalledWith('rl:ip:10.0.0.1');
    expect(mockMulti.ttl).toHaveBeenCalledWith('rl:ip:10.0.0.1');
    expect(mockRedis.expire).toHaveBeenCalledWith('rl:ip:10.0.0.1', 60);
    expect(result.totalHits).toBe(1);

    await store.decrement('10.0.0.1');
    expect(mockRedis.decr).toHaveBeenCalledWith('rl:ip:10.0.0.1');

    await store.resetKey('10.0.0.1');
    expect(mockRedis.del).toHaveBeenCalledWith('rl:ip:10.0.0.1');
  });
});
