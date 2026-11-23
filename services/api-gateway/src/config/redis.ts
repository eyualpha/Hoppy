import type { Options, Store } from 'express-rate-limit';
import Redis from 'ioredis';

import { logger } from './logger';

import { config } from './index';

let redisClient: Redis | null = null;
let isRedisAvailable = false;

/**
 * Returns the singleton Redis client instance.
 */
export function getRedisClient(): Redis | null {
  if (process.env.NODE_ENV === 'test' && !process.env.USE_REAL_REDIS) {
    return null;
  }

  if (!redisClient && config.redis.url) {
    try {
      redisClient = new Redis(config.redis.url, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableOfflineQueue: false,
        retryStrategy: (times) => {
          if (times > 3) {
            logger.warn('Redis connection retry limit reached. Falling back to memory store.');
            return null;
          }
          return Math.min(times * 100, 2000);
        },
      });

      redisClient.on('connect', () => {
        isRedisAvailable = true;
        logger.info('Connected to Redis for rate limiting');
      });

      redisClient.on('error', (err) => {
        isRedisAvailable = false;
        logger.warn('Redis rate limit error, using in-memory fallback', { error: err.message });
      });

      redisClient.connect().catch((err) => {
        isRedisAvailable = false;
        logger.warn('Failed initial Redis connection, using in-memory fallback', {
          error: err.message,
        });
      });
    } catch (err) {
      isRedisAvailable = false;
      logger.warn('Could not initialize Redis client', { error: (err as Error).message });
    }
  }

  return redisClient;
}

/**
 * Gracefully disconnects the Redis client if active.
 */
export async function closeRedis(): Promise<void> {
  if (redisClient) {
    try {
      await redisClient.quit();
      logger.info('Redis connection closed');
    } catch (error) {
      logger.warn('Error closing Redis connection', { error: (error as Error).message });
    } finally {
      redisClient = null;
      isRedisAvailable = false;
    }
  }
}

/**
 * Custom Redis Store implementing express-rate-limit Store interface.
 * Implements SRS §6.3 key format: `rl:ip:{ipAddress}` with 60-second window counter.
 */
export class RedisRateLimitStore implements Store {
  client: Redis | null;
  prefix: string;
  windowSeconds: number;
  memoryStore: Map<string, { count: number; resetTime: number }> = new Map();

  constructor(prefix = 'rl:ip:', windowMs = 60000, client?: Redis | null) {
    this.prefix = prefix;
    this.windowSeconds = Math.max(1, Math.ceil(windowMs / 1000));
    this.client = client !== undefined ? client : getRedisClient();
  }

  init(_options: Options): void {
    // Required by Store interface
  }

  private isClientAvailable(): boolean {
    if (!this.client) return false;
    return isRedisAvailable || this.client.status === 'ready' || this.client.status === 'connect';
  }

  async increment(key: string): Promise<{ totalHits: number; resetTime: Date }> {
    const redisKey = `${this.prefix}${key}`;

    if (this.isClientAvailable() && this.client) {
      try {
        const results = await this.client.multi().incr(redisKey).ttl(redisKey).exec();

        if (results && results[0] && results[1]) {
          const totalHits = Number(results[0][1]);
          let ttl = Number(results[1][1]);

          // Set expiration on first hit or if key has no TTL (-1)
          if (totalHits === 1 || ttl === -1) {
            await this.client.expire(redisKey, this.windowSeconds);
            ttl = this.windowSeconds;
          }

          const resetTime = new Date(Date.now() + (ttl > 0 ? ttl : this.windowSeconds) * 1000);
          return { totalHits, resetTime };
        }
      } catch (err) {
        logger.warn('Redis rate limit increment failed, falling back to in-memory', {
          error: (err as Error).message,
        });
      }
    }

    // In-memory fallback
    const now = Date.now();
    const entry = this.memoryStore.get(key);

    if (!entry || now > entry.resetTime) {
      const resetTime = now + this.windowSeconds * 1000;
      this.memoryStore.set(key, { count: 1, resetTime });
      return { totalHits: 1, resetTime: new Date(resetTime) };
    }

    entry.count += 1;
    return { totalHits: entry.count, resetTime: new Date(entry.resetTime) };
  }

  async decrement(key: string): Promise<void> {
    const redisKey = `${this.prefix}${key}`;
    if (this.isClientAvailable() && this.client) {
      try {
        await this.client.decr(redisKey);
        return;
      } catch {
        // ignore decrement error
      }
    }

    const entry = this.memoryStore.get(key);
    if (entry && entry.count > 0) {
      entry.count -= 1;
    }
  }

  async resetKey(key: string): Promise<void> {
    const redisKey = `${this.prefix}${key}`;
    if (this.isClientAvailable() && this.client) {
      try {
        await this.client.del(redisKey);
        return;
      } catch {
        // ignore reset error
      }
    }
    this.memoryStore.delete(key);
  }
}

/**
 * Checks readiness of Redis for rate limiting and cache storage.
 */
export function isGatewayRedisReady(): boolean {
  if (process.env.NODE_ENV === 'test' && !process.env.USE_REAL_REDIS) {
    return true;
  }
  const client = getRedisClient();
  return Boolean(
    client && (isRedisAvailable || client.status === 'ready' || client.status === 'connect'),
  );
}
