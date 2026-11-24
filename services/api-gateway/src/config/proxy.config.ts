import { config } from './index';

export interface ProxyRoute {
  path: string;
  target: string;
  auth: boolean;
  pathRewrite?: Record<string, string>;
}

export const proxyRoutes: ProxyRoute[] = [
  {
    path: '/api/users',
    target: config.services.userService,
    auth: false, // Handled per-route in user-service
  },
  {
    path: '/api-docs',
    target: config.services.userService,
    auth: false,
  },
  {
    path: '/api-docs.json',
    target: config.services.userService,
    auth: false,
  },
  {
    path: '/api/hobbies',
    target: config.services.hobbyService,
    auth: false,
  },
  {
    path: '/api/categories',
    target: config.services.hobbyService,
    auth: false,
  },
  {
    path: '/api/events',
    target: config.services.eventService,
    auth: false,
  },
  {
    path: '/api/notifications',
    target: config.services.notificationService,
    auth: true,
  },
  {
    path: '/api/recommendations',
    target: config.services.matchingService,
    auth: true,
  },
  {
    path: '/api/reviews',
    target: config.services.reviewService,
    auth: false,
  },
];

/**
 * Resolves the destination target URL dynamically, honoring environment variable overrides.
 */
export function getProxyTarget(path: string, defaultTarget: string): string {
  if (path === '/api/users' || path.startsWith('/api-docs')) {
    return process.env.USER_SERVICE_URL || defaultTarget;
  }
  if (path === '/api/hobbies' || path === '/api/categories') {
    return process.env.HOBBY_SERVICE_URL || defaultTarget;
  }
  if (path === '/api/events') {
    return process.env.EVENT_SERVICE_URL || defaultTarget;
  }
  if (path === '/api/notifications') {
    return process.env.NOTIFICATION_SERVICE_URL || defaultTarget;
  }
  if (path === '/api/recommendations') {
    return process.env.MATCHING_SERVICE_URL || defaultTarget;
  }
  if (path === '/api/reviews') {
    return process.env.REVIEW_SERVICE_URL || defaultTarget;
  }
  return defaultTarget;
}
