import type { FastifyReply, FastifyRequest } from 'fastify';
import { importSPKI, jwtVerify, type CryptoKey } from 'jose';

import type { RouteConfig } from '../config/schema.js';
import { env } from '../config/env.js';

declare module 'fastify' {
  interface FastifyRequest {
    userId?: string;
    tokenSub?: string;
  }
}

const BEARER_PREFIX = 'Bearer ';
let publicKeyPromise: Promise<CryptoKey> | null = null;

const getBearerToken = (authorizationHeader: string | undefined): string | null => {
  if (!authorizationHeader?.startsWith(BEARER_PREFIX)) {
    return null;
  }

  const token = authorizationHeader.slice(BEARER_PREFIX.length).trim();

  return token.length > 0 ? token : null;
};

const getPublicKey = async (): Promise<CryptoKey> => {
  if (!env.jwtPublicKey) {
    throw new Error('JWT_PUBLIC_KEY is required for routes with auth: required');
  }

  publicKeyPromise ??= importSPKI(env.jwtPublicKey, 'RS256');

  return publicKeyPromise;
};

export const authenticateRequest = async (
  request: FastifyRequest,
  reply: FastifyReply,
  route: RouteConfig
): Promise<boolean> => {
  if (route.auth === 'none') {
    return true;
  }

  const token = getBearerToken(request.headers.authorization);

  if (!token) {
    await reply.status(401).send({
      error: 'Unauthorized',
      message: 'Bearer token is required',
      requestId: request.id
    });

    return false;
  }

  try {
    const publicKey = await getPublicKey();
    const { payload } = await jwtVerify(token, publicKey, {
      algorithms: ['RS256']
    });

    if (!payload.sub) {
      throw new Error('JWT payload must contain sub');
    }

    request.tokenSub = payload.sub;
    request.userId =
      typeof payload.userId === 'string' && payload.userId.length > 0
        ? payload.userId
        : payload.sub;

    return true;
  } catch (error) {
    request.log.warn(
      {
        err: error,
        errorMessage: error instanceof Error ? error.message : String(error)
      },
      'JWT authentication failed'
    );

    await reply.status(403).send({
      error: 'Forbidden',
      message: 'Bearer token is invalid',
      requestId: request.id
    });

    return false;
  }
};
