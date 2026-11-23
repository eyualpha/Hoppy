import { initTracing, shutdownTracing } from '@hoppy/shared';

initTracing({ serviceName: 'api-gateway' });

export { shutdownTracing };
