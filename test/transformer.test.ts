import type { FastifyRequest } from 'fastify';
import { describe, expect, test } from 'vitest';

import type { RouteConfig } from '../src/config/schema.js';
import {
  buildProxyRequestHeaders,
  buildUpstreamUrl,
  findMatchingRoute,
  shouldForwardResponseHeader
} from '../src/proxy/transformer.js';

const createRoute = (overrides: Partial<RouteConfig>): RouteConfig => ({
  prefix: '/api',
  upstream: 'http://upstream-service:4000',
  strip_prefix: true,
  auth: 'none',
  rate_limit: {
    requests: 10,
    window_seconds: 60,
    strategy: 'per_route'
  },
  ...overrides
});

describe('router prefix matching', () => {
  test('matches the longest route prefix with a path boundary', () => {
    const apiRoute = createRoute({ prefix: '/api' });
    const usersRoute = createRoute({ prefix: '/api/users' });

    expect(findMatchingRoute([apiRoute, usersRoute], '/api/users/123')).toBe(usersRoute);
    expect(findMatchingRoute([apiRoute, usersRoute], '/api/status')).toBe(apiRoute);
  });

  test('does not match partial prefix names', () => {
    const route = createRoute({ prefix: '/api/users' });

    expect(findMatchingRoute([route], '/api/users')).toBe(route);
    expect(findMatchingRoute([route], '/api/users/123')).toBe(route);
    expect(findMatchingRoute([route], '/api/users-admin')).toBeNull();
  });
});

describe('strip_prefix upstream URL transformation', () => {
  test('strips the route prefix and preserves query strings', () => {
    const route = createRoute({
      prefix: '/users',
      upstream: 'http://users-service:4001/api',
      strip_prefix: true
    });

    expect(buildUpstreamUrl(route, '/users/42?active=true')).toBe(
      'http://users-service:4001/api/42?active=true'
    );
  });

  test('keeps the incoming path when strip_prefix is false', () => {
    const route = createRoute({
      prefix: '/public',
      upstream: 'http://public-service:4002/base',
      strip_prefix: false
    });

    expect(buildUpstreamUrl(route, '/public/assets/logo.png')).toBe(
      'http://public-service:4002/base/public/assets/logo.png'
    );
  });
});

describe('header transformer', () => {
  test('forwards allowed request headers and injects gateway headers', () => {
    const request = {
      id: 'request-1',
      ip: '10.0.0.5',
      headers: {
        host: 'gateway.local',
        connection: 'keep-alive',
        'content-length': '123',
        'x-internal-secret': 'secret',
        accept: 'application/json',
        authorization: 'Bearer token',
        'x-custom': ['a', 'b'],
        'x-forwarded-for': '203.0.113.10'
      }
    } as unknown as FastifyRequest;

    const headers = buildProxyRequestHeaders(request, '0.1.0');

    expect(headers.get('host')).toBeNull();
    expect(headers.get('connection')).toBeNull();
    expect(headers.get('content-length')).toBeNull();
    expect(headers.get('x-internal-secret')).toBeNull();
    expect(headers.get('accept')).toBe('application/json');
    expect(headers.get('authorization')).toBe('Bearer token');
    expect(headers.get('x-custom')).toBe('a, b');
    expect(headers.get('X-Gateway-Version')).toBe('0.1.0');
    expect(headers.get('X-Request-ID')).toBe('request-1');
    expect(headers.get('X-Forwarded-For')).toBe('203.0.113.10, 10.0.0.5');
  });

  test('filters hop-by-hop and sensitive response headers', () => {
    expect(shouldForwardResponseHeader('content-type')).toBe(true);
    expect(shouldForwardResponseHeader('transfer-encoding')).toBe(false);
    expect(shouldForwardResponseHeader('authorization')).toBe(false);
    expect(shouldForwardResponseHeader('x-internal-secret')).toBe(false);
  });
});
