import type { FastifyInstance, FastifyRequest } from 'fastify';
import ipaddr from 'ipaddr.js';

import { env } from '../config/env.js';

type ParsedCidr = [ipaddr.IPv4 | ipaddr.IPv6, number];

const parseCidr = (cidr: string): ParsedCidr => {
  try {
    return ipaddr.parseCIDR(cidr);
  } catch (error) {
    throw new Error(
      `Invalid CIDR in IP_ALLOWLIST: ${cidr}. ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
};

const normalizeIp = (value: string): string => {
  const trimmedValue = value.trim();

  if (trimmedValue.startsWith('[') && trimmedValue.includes(']')) {
    return trimmedValue.slice(1, trimmedValue.indexOf(']'));
  }

  const lastColonIndex = trimmedValue.lastIndexOf(':');

  if (
    lastColonIndex > -1 &&
    trimmedValue.indexOf(':') === lastColonIndex &&
    trimmedValue.includes('.')
  ) {
    return trimmedValue.slice(0, lastColonIndex);
  }

  return trimmedValue;
};

export const getClientIp = (request: FastifyRequest): string => {
  const forwardedFor = request.headers['x-forwarded-for'];

  if (typeof forwardedFor === 'string' && forwardedFor.length > 0) {
    return normalizeIp(forwardedFor.split(',')[0] ?? request.ip);
  }

  if (Array.isArray(forwardedFor) && forwardedFor.length > 0) {
    return normalizeIp(forwardedFor[0] ?? request.ip);
  }

  return normalizeIp(request.ip);
};

export const isIpAllowed = (ip: string, cidrs: readonly string[]): boolean => {
  if (cidrs.length === 0) {
    return true;
  }

  if (!ipaddr.isValid(ip)) {
    return false;
  }

  const parsedIp = ipaddr.parse(ip);

  return cidrs.some((cidr) => {
    const parsedCidr = parseCidr(cidr);

    if (parsedIp.kind() !== parsedCidr[0].kind()) {
      return false;
    }

    return parsedIp.match(parsedCidr);
  });
};

export const registerIpAllowlistMiddleware = (app: FastifyInstance): void => {
  app.addHook('onRequest', async (request, reply) => {
    const clientIp = getClientIp(request);

    if (isIpAllowed(clientIp, env.ipAllowlist)) {
      return;
    }

    request.log.warn(
      {
        blockedIp: clientIp
      },
      'Request blocked by IP allowlist'
    );

    await reply.status(403).send({
      error: 'Forbidden',
      message: 'IP address is not allowed',
      requestId: request.id
    });
  });
};
