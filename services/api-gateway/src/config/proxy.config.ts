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
