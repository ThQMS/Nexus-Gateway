import Fastify from 'fastify';

import { env } from './config/env.js';
import {
  closeRoutesConfigWatcher,
  initializeRoutesConfig,
  watchRoutesConfig
} from './config/loader.js';
import { registerDashboard } from './frontend/dashboard.js';
import { registerIpAllowlistMiddleware } from './middleware/ipAllowlist.js';
import { registerRequestIdMiddleware } from './middleware/requestId.js';
import { registerHealthCheck } from './observability/healthCheck.js';
import { createLoggerOptions } from './observability/logger.js';
import { registerMetrics } from './observability/metrics.js';
import { registerProxyRouter } from './proxy/router.js';
import { closeRateLimiter, connectRateLimiter } from './rateLimit/slidingWindow.js';

const server = Fastify(createLoggerOptions(env.nodeEnv));

registerRequestIdMiddleware(server);
registerMetrics(server);
registerIpAllowlistMiddleware(server);

registerHealthCheck(server);
registerDashboard(server);

registerProxyRouter(server);

const start = async (): Promise<void> => {
  try {
    const routesConfig = initializeRoutesConfig();

    server.log.info(
      { routes: routesConfig.routes.length },
      'Routes configuration loaded'
    );

    await connectRateLimiter();
    server.log.info('Redis rate limiter connected');

    watchRoutesConfig(server.log);

    await server.listen({ host: env.host, port: env.port });
  } catch (error) {
    server.log.error(error, 'Failed to start server');
    process.exit(1);
  }
};

const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
  server.log.info({ signal }, 'Shutting down server');
  await closeRoutesConfigWatcher();
  await closeRateLimiter();
  await server.close();
  process.exit(0);
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

void start();
