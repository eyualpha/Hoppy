import { initTracing, shutdownTracing } from '@hoppy/shared';

initTracing({ serviceName: 'hobby-service' });

export { shutdownTracing };
