import { initTracing, shutdownTracing } from '@hoppy/shared';

initTracing({ serviceName: 'review-service' });

export { shutdownTracing };
