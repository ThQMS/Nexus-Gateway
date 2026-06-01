import { randomUUID } from 'node:crypto';

import type { FastifyBaseLogger, FastifyServerOptions } from 'fastify';

export const REQUEST_ID_HEADER = 'X-Request-ID';

export const createRequestId = (): string => randomUUID();

export const createLoggerOptions = (
  nodeEnv: string
): Pick<
  FastifyServerOptions,
  | 'logger'
  | 'disableRequestLogging'
  | 'requestIdHeader'
  | 'requestIdLogLabel'
  | 'genReqId'
> => ({
  logger: {
    level: nodeEnv === 'production' ? 'info' : 'debug'
  },
  disableRequestLogging: true,
  requestIdHeader: REQUEST_ID_HEADER.toLowerCase(),
  requestIdLogLabel: 'requestId',
  genReqId: createRequestId
});

export type AppLogger = FastifyBaseLogger;
