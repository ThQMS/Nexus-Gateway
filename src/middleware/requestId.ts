import type { FastifyInstance, FastifyRequest } from 'fastify';

import { REQUEST_ID_HEADER } from '../observability/logger.js';

const requestStartedAt = new WeakMap<FastifyRequest, bigint>();

const getDurationMs = (request: FastifyRequest): number => {
  const startedAt = requestStartedAt.get(request);

  if (!startedAt) {
    return 0;
  }

  const durationNs = process.hrtime.bigint() - startedAt;

  return Number((Number(durationNs) / 1_000_000).toFixed(3));
};

export const registerRequestIdMiddleware = (app: FastifyInstance): void => {
  app.addHook('onRequest', (request, reply, done) => {
    requestStartedAt.set(request, process.hrtime.bigint());
    reply.header(REQUEST_ID_HEADER, request.id);
    done();
  });

  app.addHook('onResponse', (request, reply, done) => {
    const durationMs = getDurationMs(request);

    request.log.info(
      {
        method: request.method,
        url: request.url,
        statusCode: reply.statusCode,
        durationMs
      },
      'Request completed'
    );

    done();
  });
};
