import type { FastifyInstance } from 'fastify';

import { env } from '../config/env.js';
import { isRoutesConfigLoaded } from '../config/loader.js';
import { checkRateLimiterHealth } from '../rateLimit/slidingWindow.js';

type HealthStatus = 'healthy' | 'unhealthy';

export const registerHealthCheck = (app: FastifyInstance): void => {
  app.get('/health', async (_request, reply) => {
    const redisHealthy = await checkRateLimiterHealth();
    const configLoaded = isRoutesConfigLoaded();
    const healthy = redisHealthy && configLoaded;
    const status: HealthStatus = healthy ? 'healthy' : 'unhealthy';

    return reply.status(healthy ? 200 : 503).send({
      status,
      service: 'api-gateway',
      version: env.gatewayVersion,
      uptime: process.uptime(),
      timestamp: new Date().toISOString(),
      checks: {
        application: 'healthy',
        redis: redisHealthy ? 'healthy' : 'unhealthy',
        routesConfig: configLoaded ? 'healthy' : 'unhealthy'
      }
    });
  });
};
