import { initTracing, shutdownTracing } from '@hoppy/shared';

initTracing({ serviceName: 'user-service' });

export { shutdownTracing };
