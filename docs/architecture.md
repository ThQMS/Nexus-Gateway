# Architecture

This document describes the current architecture of the API Gateway and tracks
the implementation phases already added to the project.

## Implementation Index

1. Runtime Stack
2. Project Structure
3. Docker Infrastructure
4. Route Configuration
5. Configuration Hot Reload
6. Request Observability
7. Reverse Proxy Routing
8. JWT Authentication
9. IP Allowlist
10. Redis Sliding Window Rate Limiting
11. Prometheus Metrics
12. Health Check
13. Grafana Dashboards
14. Local Dashboard
15. Not Implemented Yet

## 1. Runtime Stack

The gateway is built with Node.js, TypeScript and Fastify.

Current responsibilities:

- Start an HTTP server on port `3000`.
- Expose a basic `GET /health` endpoint.
- Load environment variables with `dotenv`.
- Use strict TypeScript compilation.
- Keep the codebase formatted and linted with Prettier and ESLint.

Main files:

- `src/server.ts`
- `src/config/env.ts`
- `tsconfig.json`
- `eslint.config.js`
- `.prettierrc`

## 2. Project Structure

The source code is organized by infrastructure concern:

- `src/config`: environment and route configuration loading.
- `src/middleware`: request lifecycle middleware.
- `src/rateLimit`: Redis-backed distributed rate limiting.
- `src/proxy`: reverse proxy routing, upstream calls and request/response
  transformation.
- `src/frontend`: simple local dashboard served by the gateway.
- `src/observability`: logging, metrics and health check concerns.

## 3. Docker Infrastructure

The project includes a Dockerfile and Docker Compose setup for local
infrastructure.

Services:

- `api-gateway`: main Fastify gateway, exposed on port `3000`.
- `redis`: rate-limit backend, exposed on port `6379`.
- `prometheus`: metrics scraping, exposed on port `9090`.
- `grafana`: dashboards, exposed on port `3001`.
- `users-service`: mock upstream service, exposed on port `4001`.
- `public-service`: mock upstream service, exposed on port `4002`.

The Compose network allows the gateway to reach future upstream targets using
internal DNS names:

- `http://users-service:4001`
- `http://public-service:4002`

Main files:

- `Dockerfile`
- `docker-compose.yml`
- `mocks/users-service/server.js`
- `mocks/public-service/server.js`
- `prometheus/prometheus.yml`
- `grafana/provisioning/datasources/datasource.yml`
- `grafana/provisioning/dashboards/dashboard.yml`
- `grafana/dashboards/api-gateway.json`

## 4. Route Configuration

Routes are declared in `config/routes.yaml` and validated with Zod.

Each route supports:

- `prefix`
- `upstream`
- `strip_prefix`
- `auth`: `required` or `none`
- `rate_limit.requests`
- `rate_limit.window_seconds`
- `rate_limit.strategy`: `per_ip`, `per_token` or `per_route`

Invalid configuration fails application startup with a clear error message.

Main files:

- `config/routes.yaml`
- `src/config/schema.ts`
- `src/config/loader.ts`

## 5. Configuration Hot Reload

The gateway watches `config/routes.yaml` with `chokidar`.

Reload behavior:

- When the file changes, the gateway reads and validates it again.
- If the new configuration is valid, it replaces the in-memory configuration.
- If the new configuration is invalid, the gateway keeps the previous valid
  configuration.
- Reload success and failure are logged clearly.

The rest of the application should read route configuration through:

- `getRoutesConfig()`

Main file:

- `src/config/loader.ts`

## 6. Request Observability

The gateway uses Fastify's Pino integration for structured logs.

Request ID behavior:

- Every request has an `X-Request-ID`.
- If the client sends `X-Request-ID`, the gateway reuses it.
- If the client does not send it, the gateway generates a UUID.
- The same `X-Request-ID` is returned in the response.
- The request ID is added to the Pino log context as `requestId`.

Each completed request logs:

- `method`
- `url`
- `statusCode`
- `durationMs`
- `requestId`

Main files:

- `src/observability/logger.ts`
- `src/middleware/requestId.ts`
- `src/server.ts`

Middleware order:

1. `requestId`: ensures every request has a request ID before other middleware
   logs anything.
2. `ipAllowlist`: blocks disallowed client IPs early.
3. Route handlers and proxy routing.
4. `auth`: runs inside proxy routing after a route is matched, because the
   `auth` decision comes from `config/routes.yaml`.
5. `rateLimit`: runs inside proxy routing after authentication, because
   `per_token` depends on the validated token subject.

## 7. Reverse Proxy Routing

The gateway implements reverse proxy routing based on `config/routes.yaml`.

Proxy behavior:

- Matches incoming requests by route prefix.
- Uses the longest matching prefix when more than one route could match.
- Forwards the original HTTP method.
- Forwards JSON body payloads.
- Preserves query parameters.
- Supports `strip_prefix: true` and `strip_prefix: false`.
- Returns `404` when no configured route matches the incoming path.
- Returns `502` when the upstream request fails.
- Uses `UPSTREAM_TIMEOUT_MS` to abort slow upstream requests.

Forwarded request headers:

- `X-Gateway-Version`
- `X-Request-ID`
- `X-Forwarded-For`

Sensitive headers are removed:

- Incoming `X-Internal-Secret` is not forwarded upstream.
- Upstream response `X-Internal-Secret` is not returned to the client.
- Upstream response `Authorization` is not returned to the client.

Main files:

- `src/proxy/router.ts`
- `src/proxy/upstream.ts`
- `src/proxy/transformer.ts`

## 8. JWT Authentication

Routes can require JWT authentication through `auth: required` in
`config/routes.yaml`.

Authentication behavior:

- Routes with `auth: none` do not require a token.
- Routes with `auth: required` require an `Authorization: Bearer <token>` header.
- Missing tokens return `401`.
- Invalid tokens return `403`.
- JWTs are validated with the RSA public key from `JWT_PUBLIC_KEY`.
- Only the `RS256` algorithm is accepted.
- After validation, the request receives `userId` and `tokenSub`.

The gateway does not implement login or token issuing. It only validates tokens
before proxying protected routes.

Main file:

- `src/middleware/auth.ts`
- `src/proxy/router.ts`

## 9. IP Allowlist

The gateway can restrict access by client IP using CIDR ranges from
`IP_ALLOWLIST`.

Allowlist behavior:

- Empty `IP_ALLOWLIST` allows every request.
- Non-empty `IP_ALLOWLIST` allows only IPs inside the configured CIDRs.
- CIDRs are comma-separated.
- `X-Forwarded-For` is considered by using its first IP as the client IP.
- Blocked requests return `403`.
- Blocked requests are logged with `blockedIp` and the Pino request context
  includes `requestId`.

Main file:

- `src/middleware/ipAllowlist.ts`
- `src/server.ts`

## 10. Redis Sliding Window Rate Limiting

The gateway applies distributed rate limiting with Redis before proxying
requests upstream.

Rate limit behavior:

- Uses route limits from `config/routes.yaml`.
- Uses Redis sorted sets to store request timestamps.
- Uses a Lua script to make cleanup, counting and insertion atomic.
- Supports `per_ip`, `per_token` and `per_route` strategies.
- Calculates `limit`, `remaining`, `reset_at` and `retry_after`.
- Returns `429` with a stable JSON response when the limit is exceeded.
- Adds rate limit headers to responses.

Response body when blocked:

```json
{
  "error": "rate_limit_exceeded",
  "limit": 100,
  "remaining": 0,
  "reset_at": "2026-01-15T14:32:00.000Z",
  "retry_after": 23
}
```

Headers:

- `X-RateLimit-Limit`
- `X-RateLimit-Remaining`
- `X-RateLimit-Reset`
- `Retry-After` on blocked requests

Strategy keys:

- `per_ip`: route prefix plus client IP.
- `per_token`: route prefix plus validated token subject.
- `per_route`: route prefix only.

Main files:

- `src/rateLimit/slidingWindow.ts`
- `src/rateLimit/strategies.ts`
- `src/proxy/router.ts`

## 11. Prometheus Metrics

The gateway exposes Prometheus metrics at `GET /metrics` using `prom-client`.

Metrics:

- `gateway_requests_total{method, route, status_code}`
- `gateway_request_duration_seconds{method, route}`
- `gateway_rate_limited_total{strategy}`
- `gateway_upstream_errors_total{upstream, error_type}`
- `gateway_active_connections`

The gateway also collects default Node.js metrics from `prom-client`.

Cardinality control:

- Request metrics use route labels.
- Proxied requests use the configured route prefix from `config/routes.yaml`.
- Full request URLs are not used as labels.

Main file:

- `src/observability/metrics.ts`

## 12. Health Check

The gateway exposes `GET /health` for readiness checks.

Health check behavior:

- Reports application status.
- Checks Redis connectivity.
- Checks whether `config/routes.yaml` is loaded in memory.
- Reports process uptime.
- Reports gateway version.
- Returns `200` when Redis and route configuration are healthy.
- Returns `503` when Redis or route configuration is unavailable.

Main file:

- `src/observability/healthCheck.ts`

## 13. Grafana Dashboards

Grafana is provisioned on startup with:

- Prometheus as the default datasource.
- An API Gateway dashboard loaded from the repository.

Dashboard panels:

- Total requests.
- Requests by status code.
- p95/p99 request latency.
- Rate limited requests.
- Upstream errors.
- Active connections.

Main files:

- `grafana/provisioning/datasources/datasource.yml`
- `grafana/provisioning/dashboards/dashboard.yml`
- `grafana/dashboards/api-gateway.json`

## 14. Local Dashboard

The gateway serves a lightweight HTML dashboard at `GET /`.

Dashboard behavior:

- Fetches `/health` and displays current readiness details.
- Fetches `/metrics` and shows a compact Prometheus metric snapshot.
- Links to Prometheus and Grafana in the local Docker Compose environment.
- Uses no frontend build step or external frontend service.

Main file:

- `src/frontend/dashboard.ts`

## 15. Not Implemented Yet

The following items are intentionally not implemented yet:

- Distributed tracing.
- Production TLS termination.
- Service discovery.

These will be added in later phases.
