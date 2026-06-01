import type { FastifyRequest } from 'fastify';

import type { RouteConfig } from '../config/schema.js';
import { REQUEST_ID_HEADER } from '../observability/logger.js';

const HOP_BY_HOP_HEADERS = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade'
]);

const SENSITIVE_REQUEST_HEADERS = new Set(['x-internal-secret']);
const SENSITIVE_RESPONSE_HEADERS = new Set(['x-internal-secret', 'authorization']);

const METHODS_WITHOUT_BODY = new Set(['GET', 'HEAD']);

const trimTrailingSlash = (value: string): string =>
  value.length > 1 && value.endsWith('/') ? value.slice(0, -1) : value;

const ensureLeadingSlash = (value: string): string =>
  value.startsWith('/') ? value : `/${value}`;

const matchesPrefixBoundary = (pathname: string, prefix: string): boolean =>
  pathname === prefix || pathname.startsWith(`${trimTrailingSlash(prefix)}/`);

const stripRoutePrefix = (pathname: string, prefix: string): string => {
  const normalizedPrefix = trimTrailingSlash(prefix);
  const strippedPath = pathname.slice(normalizedPrefix.length);

  return strippedPath.length > 0 ? ensureLeadingSlash(strippedPath) : '/';
};

const joinPaths = (left: string, right: string): string => {
  const normalizedLeft = left.endsWith('/') ? left.slice(0, -1) : left;
  const normalizedRight = ensureLeadingSlash(right);

  if (!normalizedLeft) {
    return normalizedRight;
  }

  if (normalizedRight === '/') {
    return normalizedLeft;
  }

  return `${normalizedLeft}${normalizedRight}`;
};

export const findMatchingRoute = (
  routes: RouteConfig[],
  pathname: string
): RouteConfig | null =>
  routes
    .filter((route) => matchesPrefixBoundary(pathname, route.prefix))
    .sort((left, right) => right.prefix.length - left.prefix.length)[0] ?? null;

export const buildUpstreamUrl = (route: RouteConfig, requestUrl: string): string => {
  const incomingUrl = new URL(requestUrl, 'http://gateway.local');
  const upstreamUrl = new URL(route.upstream);
  const targetPath = route.strip_prefix
    ? stripRoutePrefix(incomingUrl.pathname, route.prefix)
    : incomingUrl.pathname;

  upstreamUrl.pathname = joinPaths(upstreamUrl.pathname, targetPath);
  upstreamUrl.search = incomingUrl.search;

  return upstreamUrl.toString();
};

export const buildForwardedFor = (request: FastifyRequest): string => {
  const existingForwardedFor = request.headers['x-forwarded-for'];
  const currentAddress = request.ip;

  if (typeof existingForwardedFor === 'string' && existingForwardedFor.length > 0) {
    return `${existingForwardedFor}, ${currentAddress}`;
  }

  if (Array.isArray(existingForwardedFor) && existingForwardedFor.length > 0) {
    return `${existingForwardedFor.join(', ')}, ${currentAddress}`;
  }

  return currentAddress;
};

export const buildProxyRequestHeaders = (
  request: FastifyRequest,
  gatewayVersion: string
): Headers => {
  const headers = new Headers();

  for (const [name, value] of Object.entries(request.headers)) {
    const normalizedName = name.toLowerCase();

    if (
      HOP_BY_HOP_HEADERS.has(normalizedName) ||
      SENSITIVE_REQUEST_HEADERS.has(normalizedName) ||
      normalizedName === 'host' ||
      normalizedName === 'content-length'
    ) {
      continue;
    }

    if (typeof value === 'string') {
      headers.set(name, value);
    } else if (Array.isArray(value)) {
      headers.set(name, value.join(', '));
    }
  }

  headers.set('X-Gateway-Version', gatewayVersion);
  headers.set(REQUEST_ID_HEADER, request.id);
  headers.set('X-Forwarded-For', buildForwardedFor(request));

  return headers;
};

export const buildProxyRequestBody = (
  request: FastifyRequest
): string | Buffer | ArrayBuffer | undefined => {
  if (METHODS_WITHOUT_BODY.has(request.method)) {
    return undefined;
  }

  if (request.body === undefined || request.body === null) {
    return undefined;
  }

  if (
    typeof request.body === 'string' ||
    request.body instanceof Buffer ||
    request.body instanceof ArrayBuffer
  ) {
    return request.body;
  }

  return JSON.stringify(request.body);
};

export const shouldForwardResponseHeader = (headerName: string): boolean => {
  const normalizedName = headerName.toLowerCase();

  return (
    !HOP_BY_HOP_HEADERS.has(normalizedName) &&
    !SENSITIVE_RESPONSE_HEADERS.has(normalizedName)
  );
};
