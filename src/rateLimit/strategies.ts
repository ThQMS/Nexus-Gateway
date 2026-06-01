import { createHash } from 'node:crypto';

import type { FastifyRequest } from 'fastify';

import type { RouteConfig } from '../config/schema.js';
import { getClientIp } from '../middleware/ipAllowlist.js';

const hashKeyPart = (value: string): string =>
  createHash('sha256').update(value).digest('hex');

const normalizeKeyPart = (value: string): string =>
  value.replaceAll(/[^a-zA-Z0-9:_-]/g, '_');

export const buildRateLimitKey = (
  request: FastifyRequest,
  route: RouteConfig
): string => {
  const routePart = normalizeKeyPart(route.prefix);

  switch (route.rate_limit.strategy) {
    case 'per_ip':
      return `rate_limit:${routePart}:ip:${hashKeyPart(getClientIp(request))}`;
    case 'per_token':
      return `rate_limit:${routePart}:token:${hashKeyPart(
        request.tokenSub ?? 'anonymous'
      )}`;
    case 'per_route':
      return `rate_limit:${routePart}:route`;
  }
};
