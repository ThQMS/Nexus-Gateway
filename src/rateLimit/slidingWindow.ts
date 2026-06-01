import type { FastifyReply, FastifyRequest } from 'fastify';
import { createClient, type RedisClientType } from 'redis';

import { env } from '../config/env.js';
import type { RouteConfig } from '../config/schema.js';
import { incrementRateLimitedTotal } from '../observability/metrics.js';
import { buildRateLimitKey } from './strategies.js';

const SLIDING_WINDOW_SCRIPT = `
local key = KEYS[1]
local now_ms = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
local expires_in_seconds = tonumber(ARGV[5])

local window_start = now_ms - window_ms

redis.call('ZREMRANGEBYSCORE', key, 0, window_start)

local current_count = redis.call('ZCARD', key)

if current_count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local oldest_score = tonumber(oldest[2] or now_ms)
  local reset_at_ms = oldest_score + window_ms
  local retry_after = math.max(1, math.ceil((reset_at_ms - now_ms) / 1000))

  return {0, limit, 0, reset_at_ms, retry_after}
end

redis.call('ZADD', key, now_ms, member)
redis.call('EXPIRE', key, expires_in_seconds)

local updated_count = current_count + 1
local remaining = math.max(0, limit - updated_count)
local reset_at_ms = now_ms + window_ms

if updated_count > 0 then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local oldest_score = tonumber(oldest[2] or now_ms)
  reset_at_ms = oldest_score + window_ms
end

local retry_after = math.max(0, math.ceil((reset_at_ms - now_ms) / 1000))

return {1, limit, remaining, reset_at_ms, retry_after}
`;

export type RateLimitResult = {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAt: Date;
  retryAfter: number;
};

let redisClient: RedisClientType | null = null;

const getRedisClient = (): RedisClientType => {
  redisClient ??= createClient({
    url: env.redisUrl,
    socket: {
      connectTimeout: 3000,
      reconnectStrategy: false
    }
  });

  redisClient.on('error', (error) => {
    console.error('Redis rate limiter client error', error);
  });

  return redisClient;
};

const parseScriptResult = (result: unknown): RateLimitResult => {
  if (!Array.isArray(result) || result.length !== 5) {
    throw new Error('Unexpected Redis rate limit script response');
  }

  const values = result.map((value) => Number(value)) as [
    number,
    number,
    number,
    number,
    number
  ];
  const [allowed, limit, remaining, resetAtMs, retryAfter] = values;

  if (
    [allowed, limit, remaining, resetAtMs, retryAfter].some(
      (value) => !Number.isFinite(value)
    )
  ) {
    throw new Error('Invalid Redis rate limit script response');
  }

  return {
    allowed: allowed === 1,
    limit,
    remaining,
    resetAt: new Date(resetAtMs),
    retryAfter
  };
};

export const connectRateLimiter = async (): Promise<void> => {
  const client = getRedisClient();

  if (!client.isOpen) {
    await client.connect();
  }
};

export const closeRateLimiter = async (): Promise<void> => {
  if (!redisClient?.isOpen) {
    return;
  }

  await redisClient.quit();
  redisClient = null;
};

export const checkRateLimiterHealth = async (): Promise<boolean> => {
  if (!redisClient?.isOpen) {
    return false;
  }

  try {
    return (await redisClient.ping()) === 'PONG';
  } catch {
    return false;
  }
};

export const checkSlidingWindowRateLimit = async (
  request: FastifyRequest,
  route: RouteConfig
): Promise<RateLimitResult> => {
  const client = getRedisClient();

  if (!client.isOpen) {
    await client.connect();
  }

  const nowMs = Date.now();
  const windowMs = route.rate_limit.window_seconds * 1000;
  const key = buildRateLimitKey(request, route);
  const member = `${nowMs}:${request.id}`;
  const result = await client.eval(SLIDING_WINDOW_SCRIPT, {
    keys: [key],
    arguments: [
      String(nowMs),
      String(windowMs),
      String(route.rate_limit.requests),
      member,
      String(route.rate_limit.window_seconds)
    ]
  });

  return parseScriptResult(result);
};

export const setRateLimitHeaders = (
  reply: FastifyReply,
  result: RateLimitResult
): void => {
  reply.header('X-RateLimit-Limit', String(result.limit));
  reply.header('X-RateLimit-Remaining', String(result.remaining));
  reply.header('X-RateLimit-Reset', result.resetAt.toISOString());

  if (!result.allowed) {
    reply.header('Retry-After', String(result.retryAfter));
  }
};

export const enforceRateLimit = async (
  request: FastifyRequest,
  reply: FastifyReply,
  route: RouteConfig
): Promise<boolean> => {
  const result = await checkSlidingWindowRateLimit(request, route);

  setRateLimitHeaders(reply, result);

  if (result.allowed) {
    return true;
  }

  incrementRateLimitedTotal(route.rate_limit.strategy);

  await reply.status(429).send({
    error: 'rate_limit_exceeded',
    limit: result.limit,
    remaining: result.remaining,
    reset_at: result.resetAt.toISOString(),
    retry_after: result.retryAfter
  });

  return false;
};
