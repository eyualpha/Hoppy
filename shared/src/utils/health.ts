import amqp from 'amqplib';
import { Request, Response, Router } from 'express';

export type CheckStatus = 'UP' | 'DOWN';

export type DependencyCheckFn =
  (() => Promise<CheckStatus | boolean | string>) | (() => CheckStatus | boolean | string);

export interface HealthRouterOptions {
  serviceName: string;
  checks?: Record<string, DependencyCheckFn>;
  timeoutMs?: number; // Defaults to 150ms to strictly comply with SRS NFR-OBS-002 200ms limit
  livenessExtra?: Record<string, unknown> | (() => Record<string, unknown>);
}

/**
 * Execute an individual dependency check with a strict timeout limit.
 */
async function runWithTimeout<T>(
  promiseOrFn: Promise<T> | (() => Promise<T> | T),
  timeoutMs: number,
  fallbackVal: T,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallbackVal), timeoutMs);
  });

  try {
    const fnPromise =
      typeof promiseOrFn === 'function' ? Promise.resolve(promiseOrFn()) : promiseOrFn;
    return await Promise.race([fnPromise, timeoutPromise]);
  } catch {
    return fallbackVal;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/**
 * Creates standardized /health (liveness) and /health/ready (readiness) probe router.
 * Also exposes /ready as an exact alias to resolve the PROJECT.md discrepancy.
 */
export function createHealthRouter(options: HealthRouterOptions): Router {
  const router = Router();
  const timeoutMs = options.timeoutMs ?? 150;

  // Liveness Probe (K8s: livenessProbe)
  // Reports process health and uptime
  const livenessHandler = (_req: Request, res: Response) => {
    const extra =
      typeof options.livenessExtra === 'function' ? options.livenessExtra() : options.livenessExtra;

    res.status(200).json({
      status: 'healthy',
      service: options.serviceName,
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      ...(extra || {}),
    });
  };

  router.get('/health', livenessHandler);

  // Readiness Probe (K8s: readinessProbe)
  // Deep health check covering required databases, broker/cache or downstream dependencies
  const readinessHandler = async (_req: Request, res: Response) => {
    const checksRecord: Record<string, string> = {};
    let isReady = true;

    if (options.checks && Object.keys(options.checks).length > 0) {
      const checkEntries = Object.entries(options.checks);
      const results = await Promise.all(
        checkEntries.map(async ([depName, checkFn]) => {
          try {
            const rawResult = await runWithTimeout(
              async () => {
                const resVal = await checkFn();
                if (typeof resVal === 'boolean') {
                  return resVal ? 'UP' : 'DOWN';
                }
                if (typeof resVal === 'string') {
                  const upper = resVal.toUpperCase();
                  return upper === 'UP' || upper === 'CONNECTED' || upper === 'READY'
                    ? 'UP'
                    : 'DOWN';
                }
                return 'UP';
              },
              timeoutMs,
              'DOWN',
            );
            return [depName, rawResult];
          } catch {
            return [depName, 'DOWN'];
          }
        }),
      );

      for (const [depName, status] of results) {
        checksRecord[depName] = status;
        if (status !== 'UP') {
          isReady = false;
        }
      }
    }

    const statusCode = isReady ? 200 : 503;
    res.status(statusCode).json({
      status: isReady ? 'ready' : 'not_ready',
      service: options.serviceName,
      checks: checksRecord,
      timestamp: new Date().toISOString(),
    });
  };

  router.get('/health/ready', readinessHandler);
  // Alias /ready to /health/ready per PROJECT.md / SRS reconciliation
  router.get('/ready', readinessHandler);

  return router;
}

/**
 * Built-in dependency check helper for Prisma clients (PostgreSQL).
 */
export function checkPrisma(prisma: {
  $queryRaw: (query: TemplateStringsArray, ...values: unknown[]) => Promise<unknown>;
}): () => Promise<CheckStatus> {
  return async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return 'UP';
    } catch {
      return 'DOWN';
    }
  };
}

/**
 * Built-in dependency check helper for Mongoose (MongoDB).
 */
export function checkMongoose(mongooseInstance: {
  connection: { readyState: number };
}): () => CheckStatus {
  return () => {
    // 1 = connected
    return mongooseInstance.connection.readyState === 1 ? 'UP' : 'DOWN';
  };
}

/**
 * Built-in dependency check helper for RabbitMQ.
 */
export function checkRabbitMQ(
  clientOrUrl: { isConnected: () => boolean } | string,
  timeoutMs = 150,
): () => Promise<CheckStatus> {
  if (typeof clientOrUrl === 'object' && 'isConnected' in clientOrUrl) {
    return async () => (clientOrUrl.isConnected() ? 'UP' : 'DOWN');
  }

  const url = clientOrUrl;
  return async () => {
    return new Promise<CheckStatus>((resolve) => {
      let resolved = false;
      const timer = setTimeout(() => {
        if (!resolved) {
          resolved = true;
          resolve('DOWN');
        }
      }, timeoutMs);

      amqp
        .connect(url)
        .then((conn) => {
          conn.close().catch(() => {});
          if (!resolved) {
            resolved = true;
            clearTimeout(timer);
            resolve('UP');
          }
        })
        .catch(() => {
          if (!resolved) {
            resolved = true;
            clearTimeout(timer);
            resolve('DOWN');
          }
        });
    });
  };
}
