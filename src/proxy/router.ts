import type { FastifyInstance } from 'fastify';

import { getRoutesConfig } from '../config/loader.js';
import { env } from '../config/env.js';
import { authenticateRequest } from '../middleware/auth.js';
import { REQUEST_ID_HEADER } from '../observability/logger.js';
import {
  incrementUpstreamErrorsTotal,
  setMetricsRoute
} from '../observability/metrics.js';
import { enforceRateLimit } from '../rateLimit/slidingWindow.js';
import { findMatchingRoute } from './transformer.js';
import { forwardToUpstream, getForwardableResponseHeaders } from './upstream.js';

export const registerProxyRouter = (app: FastifyInstance): void => {
  app.all('/*', async (request, reply) => {
    const requestUrl = new URL(request.url, 'http://gateway.local');
    const routesConfig = getRoutesConfig();
    const route = findMatchingRoute(routesConfig.routes, requestUrl.pathname);

    if (!route) {
      setMetricsRoute(request, 'unmatched');

      return reply.status(404).send({
        error: 'Not Found',
        message: 'No route matched the requested path',
        requestId: request.id
      });
    }

    setMetricsRoute(request, route.prefix);

    const isAuthenticated = await authenticateRequest(request, reply, route);

    if (!isAuthenticated) {
      return reply;
    }

    const isWithinRateLimit = await enforceRateLimit(request, reply, route);

    if (!isWithinRateLimit) {
      return reply;
    }

    const upstreamResult = await forwardToUpstream(request, route, {
      gatewayVersion: env.gatewayVersion,
      timeoutMs: env.upstreamTimeoutMs
    });

    if (!upstreamResult.ok) {
      incrementUpstreamErrorsTotal(route.upstream, upstreamResult.error.name || 'Error');

      request.log.error(
        {
          err: upstreamResult.error,
          upstream: route.upstream,
          upstreamUrl: upstreamResult.url
        },
        'Upstream request failed'
      );

      return reply.status(502).send({
        error: 'Bad Gateway',
        message: 'Upstream request failed',
        requestId: request.id
      });
    }

    const responseHeaders = getForwardableResponseHeaders(upstreamResult.response);

    responseHeaders.forEach((value, name) => {
      reply.header(name, value);
    });

    reply.header('X-Gateway-Version', env.gatewayVersion);
    reply.header(REQUEST_ID_HEADER, request.id);

    const responseBody = Buffer.from(await upstreamResult.response.arrayBuffer());

    return reply.status(upstreamResult.response.status).send(responseBody);
  });
};
