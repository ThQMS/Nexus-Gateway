import type { FastifyInstance, FastifyRequest } from 'fastify';
import { collectDefaultMetrics, Counter, Gauge, Histogram, register } from 'prom-client';

const requestStartedAt = new WeakMap<FastifyRequest, bigint>();
const requestRouteLabels = new WeakMap<FastifyRequest, string>();

collectDefaultMetrics();

const requestsTotal = new Counter({
  name: 'gateway_requests_total',
  help: 'Total HTTP requests handled by the gateway.',
  labelNames: ['method', 'route', 'status_code'] as const
});

const requestDurationSeconds = new Histogram({
  name: 'gateway_request_duration_seconds',
  help: 'HTTP request duration in seconds.',
  labelNames: ['method', 'route'] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10]
});

const rateLimitedTotal = new Counter({
  name: 'gateway_rate_limited_total',
  help: 'Total requests blocked by the gateway rate limiter.',
  labelNames: ['strategy'] as const
});

const upstreamErrorsTotal = new Counter({
  name: 'gateway_upstream_errors_total',
  help: 'Total upstream errors observed by the gateway.',
  labelNames: ['upstream', 'error_type'] as const
});

const activeConnections = new Gauge({
  name: 'gateway_active_connections',
  help: 'Current active HTTP requests in the gateway.'
});

const getDurationSeconds = (request: FastifyRequest): number => {
  const startedAt = requestStartedAt.get(request);

  if (!startedAt) {
    return 0;
  }

  const durationNs = process.hrtime.bigint() - startedAt;

  return Number(durationNs) / 1_000_000_000;
};

const getRouteLabel = (request: FastifyRequest): string => {
  const configuredRoute = requestRouteLabels.get(request);

  if (configuredRoute) {
    return configuredRoute;
  }

  if (typeof request.routeOptions.url === 'string') {
    return request.routeOptions.url;
  }

  return 'unknown';
};

export const setMetricsRoute = (request: FastifyRequest, route: string): void => {
  requestRouteLabels.set(request, route);
};

export const incrementRateLimitedTotal = (strategy: string): void => {
  rateLimitedTotal.inc({ strategy });
};

export const incrementUpstreamErrorsTotal = (
  upstream: string,
  errorType: string
): void => {
  upstreamErrorsTotal.inc({ upstream, error_type: errorType });
};

export const registerMetrics = (app: FastifyInstance): void => {
  app.addHook('onRequest', (request, _reply, done) => {
    requestStartedAt.set(request, process.hrtime.bigint());
    activeConnections.inc();
    done();
  });

  app.addHook('onResponse', (request, reply, done) => {
    const method = request.method;
    const route = getRouteLabel(request);
    const statusCode = String(reply.statusCode);
    const durationSeconds = getDurationSeconds(request);

    requestsTotal.inc({ method, route, status_code: statusCode });
    requestDurationSeconds.observe({ method, route }, durationSeconds);
    activeConnections.dec();

    done();
  });

  app.get('/metrics', async (_request, reply) => {
    reply.header('Content-Type', register.contentType);

    return register.metrics();
  });
};
