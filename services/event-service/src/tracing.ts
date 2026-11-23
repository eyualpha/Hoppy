import { initTracing, shutdownTracing } from '@hoppy/shared';

initTracing({ serviceName: 'event-service' });

export { shutdownTracing };
