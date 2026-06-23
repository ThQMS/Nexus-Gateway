# Node API Gateway

[![CI](https://github.com/ThQMS/Nexus-Gateway/actions/workflows/ci.yml/badge.svg)](https://github.com/ThQMS/Nexus-Gateway/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org/)

A production-oriented API Gateway built with Node.js, Fastify, TypeScript, Redis, Prometheus and Grafana.

This project is designed as an open source backend/infra portfolio project. It demonstrates reverse proxy routing, dynamic YAML configuration, JWT authentication, distributed rate limiting, observability and containerized local infrastructure.

## Architecture

```text
Client
  |
  v
Node API Gateway :3000
  |
  |-- / dashboard
  |-- /health
  |-- /metrics
  |
  |-- Route matching from config/routes.yaml
  |-- Optional JWT authentication
  |-- Redis-backed rate limiting
  |-- Request/response header transformation
  |
  +--> users-service :4001
  +--> public-service :4002

Prometheus :9090 ---> scrapes Node API Gateway /metrics
Grafana    :3001 ---> reads Prometheus datasource and loads provisioned dashboard
Redis      :6379 ---> sliding window rate limit state
```

The gateway loads route definitions from `config/routes.yaml`, validates them with Zod, and watches the file for valid runtime reloads. Prometheus scrapes gateway metrics from `/metrics`, while Grafana is provisioned with the Prometheus datasource and an API Gateway dashboard at startup.

## Stack

- Node.js 22+
- TypeScript
- Fastify
- Redis
- Prometheus
- Grafana
- Docker Compose
- Zod
- YAML
- Pino
- Vitest
- ESLint

## Features

- Reverse proxy routing by path prefix.
- Longest-prefix route matching with path boundary checks.
- Optional `strip_prefix` behavior per route.
- YAML-based route configuration with schema validation.
- Hot reload for valid `routes.yaml` changes.
- JWT RS256 authentication for protected routes.
- CIDR-based IP allowlist middleware.
- Redis sliding window rate limiting.
- Rate limit strategies: `per_ip`, `per_token`, `per_route`.
- Request ID propagation with `X-Request-ID`.
- Gateway version propagation with `X-Gateway-Version`.
- Hop-by-hop and sensitive header filtering.
- Upstream timeout handling.
- Simple local dashboard at `/`.
- Health check endpoint.
- Prometheus metrics endpoint.
- Provisioned Grafana datasource and dashboard.
- Automated tests with Vitest.

## Running with Docker Compose

Start the full local stack:

```bash
docker compose up --build
```

Services:

| Service               | URL                            |
| --------------------- | ------------------------------ |
| API Gateway dashboard | `http://localhost:3000`        |
| API Gateway health    | `http://localhost:3000/health` |
| Prometheus            | `http://localhost:9090`        |
| Grafana               | `http://localhost:3001`        |
| Redis                 | `localhost:6379`               |
| Users mock service    | `http://localhost:4001`        |
| Public mock service   | `http://localhost:4002`        |

Grafana credentials:

```text
Username: admin
Password: admin
```

Example requests:

```bash
curl http://localhost:3000
curl http://localhost:3000/public
curl http://localhost:3000/health
curl http://localhost:3000/metrics
```

Stop the stack:

```bash
docker compose down
```

Remove persisted local volumes:

```bash
docker compose down -v
```

## Configuring routes.yaml

Routes are configured in `config/routes.yaml`.

```yaml
routes:
  - prefix: /users
    upstream: http://users-service:4001
    strip_prefix: true
    auth: required
    rate_limit:
      requests: 100
      window_seconds: 60
      strategy: per_token

  - prefix: /public
    upstream: http://public-service:4002
    strip_prefix: true
    auth: none
    rate_limit:
      requests: 300
      window_seconds: 60
      strategy: per_ip
```

Route fields:

| Field                       | Description                                                      |
| --------------------------- | ---------------------------------------------------------------- |
| `prefix`                    | Public path prefix matched by the gateway. Must start with `/`.  |
| `upstream`                  | Target upstream service URL. Must be a valid URL.                |
| `strip_prefix`              | When `true`, removes `prefix` before forwarding to the upstream. |
| `auth`                      | `required` validates a Bearer JWT; `none` skips authentication.  |
| `rate_limit.requests`       | Maximum requests allowed during the window.                      |
| `rate_limit.window_seconds` | Sliding window duration in seconds.                              |
| `rate_limit.strategy`       | One of `per_ip`, `per_token`, or `per_route`.                    |

Invalid configuration stops startup with a detailed validation error. After startup, invalid hot reload changes are logged and the last valid in-memory configuration remains active.

## Example 429 Response

When a request exceeds its route limit, the gateway returns `429 Too Many Requests`:

```json
{
  "error": "rate_limit_exceeded",
  "limit": 100,
  "remaining": 0,
  "reset_at": "2026-06-01T12:01:00.000Z",
  "retry_after": 42
}
```

Response headers:

```text
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 0
X-RateLimit-Reset: 2026-06-01T12:01:00.000Z
Retry-After: 42
```

## Prometheus Metrics

Prometheus scrapes the gateway at:

```text
http://api-gateway:3000/metrics
```

Custom gateway metrics:

| Metric                             | Type      | Labels                           | Description                                        |
| ---------------------------------- | --------- | -------------------------------- | -------------------------------------------------- |
| `gateway_requests_total`           | Counter   | `method`, `route`, `status_code` | Total HTTP requests handled by the gateway.        |
| `gateway_request_duration_seconds` | Histogram | `method`, `route`                | Request latency distribution.                      |
| `gateway_rate_limited_total`       | Counter   | `strategy`                       | Requests blocked by rate limiting.                 |
| `gateway_upstream_errors_total`    | Counter   | `upstream`, `error_type`         | Upstream request failures observed by the gateway. |
| `gateway_active_connections`       | Gauge     | none                             | Current active HTTP requests in the gateway.       |

The application also exports default Node.js process metrics from `prom-client`.

## Local Development

Install dependencies:

```bash
npm install
```

Run in development mode:

```bash
npm run dev
```

Run checks:

```bash
npm run check
```

Or run each check independently:

```bash
npm test
npm run lint
npm run build
```

## Technical Decisions

- **Fastify as the HTTP runtime:** low overhead, strong plugin ecosystem and good TypeScript ergonomics.
- **YAML for route configuration:** human-readable configuration suitable for infrastructure-style workflows.
- **Zod validation:** route configuration is validated before it can affect runtime behavior.
- **Longest-prefix routing:** avoids ambiguous routing when broad and specific prefixes coexist.
- **Redis sliding window rate limiting:** provides distributed rate limit state across gateway replicas.
- **Lua script for rate limiting:** keeps window cleanup, counting and insertion atomic inside Redis.
- **Prometheus pull model:** keeps metrics simple and compatible with common infrastructure tooling.
- **Grafana provisioning:** dashboards and datasources are version-controlled and reproducible.
- **Vitest unit tests with mocks:** core behavior is tested without requiring Redis, Prometheus or Grafana.

## Known Limitations

- JWT validation currently supports RS256 with a configured public key.
- Route configuration is file-based; there is no admin API or dynamic control plane.
- Rate limiting requires Redis in production deployments.
- The gateway does not implement service discovery.
- The gateway does not terminate TLS by itself; place it behind a TLS-capable reverse proxy or load balancer.
- `X-Forwarded-For` is trusted for local/demo deployments; production deployments should only accept it from trusted proxies.
- No persistent request tracing is implemented yet.

## Roadmap

- Add OpenAPI documentation for gateway behavior and management endpoints.
- Add optional distributed tracing with OpenTelemetry.
- Add admin API for route inspection and controlled reloads.
- Add circuit breaker support for unhealthy upstreams.
- Add retry policies with bounded backoff for idempotent requests.
- Add mTLS or API key authentication modes.
- Add Docker healthchecks for all services.
- Add k6 or autocannon load test scenarios.

## Contributing

Contributions are welcome! Please read the [Contributing Guide](./CONTRIBUTING.md) and
the [Code of Conduct](./CODE_OF_CONDUCT.md) before opening an issue or pull request.
Security issues should be reported privately as described in [SECURITY.md](./SECURITY.md).

## License

This project is licensed under the [MIT License](./LICENSE).
