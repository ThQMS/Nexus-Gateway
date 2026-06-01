import type { FastifyReply, FastifyRequest } from 'fastify';
import { afterEach, describe, expect, test, vi } from 'vitest';

import type { RouteConfig } from '../src/config/schema.js';

const redisMock = vi.hoisted(() => {
  const client = {
    isOpen: false,
    connect: vi.fn(() => {
      client.isOpen = true;
      return Promise.resolve();
    }),
    eval: vi.fn(),
    on: vi.fn(),
    ping: vi.fn(),
    quit: vi.fn(() => {
      client.isOpen = false;
      return Promise.resolve();
    })
  };

  return {
    client,
    createClient: vi.fn(() => client)
  };
});

vi.mock('redis', () => ({
  createClient: redisMock.createClient
}));

vi.mock('../src/observability/metrics.js', () => ({
  incrementRateLimitedTotal: vi.fn()
}));

const {
  checkSlidingWindowRateLimit,
  closeRateLimiter,
  enforceRateLimit,
  setRateLimitHeaders
} = await import('../src/rateLimit/slidingWindow.js');

const { incrementRateLimitedTotal } = await import('../src/observability/metrics.js');

const route: RouteConfig = {
  prefix: '/users',
  upstream: 'http://users-service:4001',
  strip_prefix: true,
  auth: 'none',
  rate_limit: {
    requests: 2,
    window_seconds: 60,
    strategy: 'per_route'
  }
};

const createRequest = (): FastifyRequest =>
  ({
    id: 'request-1',
    ip: '10.0.0.5',
    headers: {}
  }) as unknown as FastifyRequest;

const createReply = () => {
  const reply = {
    header: vi.fn(),
    status: vi.fn(),
    send: vi.fn()
  };

  reply.status.mockReturnValue(reply);
  reply.send.mockResolvedValue(reply);

  return reply as unknown as FastifyReply & {
    header: ReturnType<typeof vi.fn>;
    status: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
  };
};

describe('sliding window rate limit', () => {
  afterEach(async () => {
    vi.clearAllMocks();
    await closeRateLimiter();
  });

  test('uses a mocked Redis client and parses an allowed response', async () => {
    const resetAtMs = Date.now() + 60_000;
    redisMock.client.eval.mockResolvedValue([1, 2, 1, resetAtMs, 60]);

    const result = await checkSlidingWindowRateLimit(createRequest(), route);

    expect(redisMock.createClient).toHaveBeenCalledOnce();
    expect(redisMock.client.connect).toHaveBeenCalledOnce();
    expect(redisMock.client.eval).toHaveBeenCalledWith(expect.any(String), {
      keys: ['rate_limit:_users:route'],
      arguments: [
        expect.any(String),
        '60000',
        '2',
        expect.stringMatching(/^\d+:request-1$/),
        '60'
      ]
    });
    expect(result).toEqual({
      allowed: true,
      limit: 2,
      remaining: 1,
      resetAt: new Date(resetAtMs),
      retryAfter: 60
    });
  });

  test('sets standard rate limit headers', () => {
    const reply = createReply();
    const resetAt = new Date('2026-06-01T12:00:00.000Z');

    setRateLimitHeaders(reply, {
      allowed: false,
      limit: 2,
      remaining: 0,
      resetAt,
      retryAfter: 30
    });

    expect(reply.header).toHaveBeenCalledWith('X-RateLimit-Limit', '2');
    expect(reply.header).toHaveBeenCalledWith('X-RateLimit-Remaining', '0');
    expect(reply.header).toHaveBeenCalledWith(
      'X-RateLimit-Reset',
      '2026-06-01T12:00:00.000Z'
    );
    expect(reply.header).toHaveBeenCalledWith('Retry-After', '30');
  });

  test('returns 429 and increments metrics when Redis denies the request', async () => {
    const resetAtMs = Date.now() + 30_000;
    const reply = createReply();
    redisMock.client.eval.mockResolvedValue([0, 2, 0, resetAtMs, 30]);

    await expect(enforceRateLimit(createRequest(), reply, route)).resolves.toBe(false);

    expect(incrementRateLimitedTotal).toHaveBeenCalledWith('per_route');
    expect(reply.status).toHaveBeenCalledWith(429);
    expect(reply.send).toHaveBeenCalledWith({
      error: 'rate_limit_exceeded',
      limit: 2,
      remaining: 0,
      reset_at: new Date(resetAtMs).toISOString(),
      retry_after: 30
    });
  });
});
