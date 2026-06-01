import type { FastifyReply, FastifyRequest } from 'fastify';
import { describe, expect, test, vi } from 'vitest';

import type { RouteConfig } from '../src/config/schema.js';
import { authenticateRequest } from '../src/middleware/auth.js';

const createRoute = (auth: RouteConfig['auth']): RouteConfig => ({
  prefix: '/secure',
  upstream: 'http://secure-service:4003',
  strip_prefix: true,
  auth,
  rate_limit: {
    requests: 10,
    window_seconds: 60,
    strategy: 'per_ip'
  }
});

const createReply = () => {
  const reply = {
    status: vi.fn(),
    send: vi.fn()
  };

  reply.status.mockReturnValue(reply);
  reply.send.mockResolvedValue(reply);

  return reply as unknown as FastifyReply & {
    status: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
  };
};

const createRequest = (authorization?: string): FastifyRequest =>
  ({
    id: 'request-1',
    headers: {
      authorization
    },
    log: {
      warn: vi.fn()
    }
  }) as unknown as FastifyRequest;

describe('auth middleware', () => {
  test('allows routes with auth none without reading credentials', async () => {
    const reply = createReply();
    const request = createRequest();

    await expect(authenticateRequest(request, reply, createRoute('none'))).resolves.toBe(
      true
    );
    expect(reply.status).not.toHaveBeenCalled();
    expect(reply.send).not.toHaveBeenCalled();
  });

  test('rejects required auth when bearer token is missing', async () => {
    const reply = createReply();
    const request = createRequest();

    await expect(
      authenticateRequest(request, reply, createRoute('required'))
    ).resolves.toBe(false);

    expect(reply.status).toHaveBeenCalledWith(401);
    expect(reply.send).toHaveBeenCalledWith({
      error: 'Unauthorized',
      message: 'Bearer token is required',
      requestId: 'request-1'
    });
  });
});
