import type { FastifyRequest } from 'fastify';

import type { RouteConfig } from '../config/schema.js';
import {
  buildProxyRequestBody,
  buildProxyRequestHeaders,
  buildUpstreamUrl,
  shouldForwardResponseHeader
} from './transformer.js';

export type UpstreamResult =
  | {
      ok: true;
      response: Response;
      url: string;
    }
  | {
      ok: false;
      error: Error;
      url: string;
    };

const normalizeError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error));

export const forwardToUpstream = async (
  request: FastifyRequest,
  route: RouteConfig,
  options: {
    gatewayVersion: string;
    timeoutMs: number;
  }
): Promise<UpstreamResult> => {
  const upstreamUrl = buildUpstreamUrl(route, request.url);
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), options.timeoutMs);

  try {
    const response = await fetch(upstreamUrl, {
      method: request.method,
      headers: buildProxyRequestHeaders(request, options.gatewayVersion),
      body: buildProxyRequestBody(request),
      signal: abortController.signal
    });

    return {
      ok: true,
      response,
      url: upstreamUrl
    };
  } catch (error) {
    return {
      ok: false,
      error: normalizeError(error),
      url: upstreamUrl
    };
  } finally {
    clearTimeout(timeout);
  }
};

export const getForwardableResponseHeaders = (response: Response): Headers => {
  const headers = new Headers();

  response.headers.forEach((value, name) => {
    if (shouldForwardResponseHeader(name)) {
      headers.set(name, value);
    }
  });

  return headers;
};
