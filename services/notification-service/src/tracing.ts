import { initTracing, shutdownTracing } from '@hoppy/shared';

initTracing({ serviceName: 'notification-service' });

export { shutdownTracing };
