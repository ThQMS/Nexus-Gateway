# Node API Gateway

[![CI](https://github.com/ThQMS/Nexus-Gateway/actions/workflows/ci.yml/badge.svg)](https://github.com/ThQMS/Nexus-Gateway/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22-brightgreen.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178c6.svg)](https://www.typescriptlang.org/)

A production-oriented API Gateway built with Node.js, Fastify, TypeScript, Redis, Prometheus and Grafana.

This project is designed as an open source backend/infra portfolio project. It demonstrates reverse proxy routing, dynamic YAML configuration, JWT authentication, distributed rate limiting, observability and containerized local infrastructure.

## Table of Contents

- [Architecture](#architecture)
- [Request Lifecycle](#request-lifecycle)
- [Stack](#stack)
- [Features](#features)
- [Running with Docker Compose](#running-with-docker-compose)
- [Configuring routes.yaml](#configuring-routesyaml)
- [Rate Limiting](#rate-limiting)
- [Prometheus Metrics](#prometheus-metrics)
- [Local Development](#local-development)
- [Technical Decisions](#technical-decisions)
- [Known Limitations](#known-limitations)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [License](#license)

## Architecture

The gateway sits in front of one or more upstream services. It matches each request
to a route, applies authentication and rate limiting, and proxies it upstream while
exporting metrics that Prometheus scrapes and Grafana visualizes.

```mermaid
flowchart LR
    client(["Client"])

    subgraph gw["Node API Gateway :3000"]
        direction TB
        endpoints["/ dashboard<br/>/health<br/>/metrics"]
        proxy["Reverse proxy<br/>route matching"]
    end

    subgraph up["Upstream services"]
        users["users-service :4001"]
        public["public-service :4002"]
    end

    redis[("Redis :6379<br/>sliding window state")]
    prom["Prometheus :9090"]
    graf["Grafana :3001"]

    client -->|HTTP| gw
    proxy -->|/users| users
    proxy -->|/public| public
    proxy <-->|rate limit| redis
    prom -.->|scrape /metrics| gw
    graf -.->|query| prom
```

The gateway loads route definitions from `config/routes.yaml`, validates them with Zod, and watches the file for valid runtime reloads. Prometheus scrapes gateway metrics from `/metrics`, while Grafana is provisioned with the Prometheus datasource and an API Gateway dashboard at startup.

## Request Lifecycle

Every request flows through a fixed middleware pipeline. Cross-cutting concerns run
first (request ID, IP allowlist), then route-specific decisions (authentication, rate
limiting) run only after a route is matched, because their behavior comes from
`config/routes.yaml`.

```mermaid
flowchart TD
    A["Incoming request"] --> B["Assign / reuse X-Request-ID"]
    B --> C{"Client IP allowed?"}
    C -->|No| C1["403 Forbidden"]
    C -->|Yes| D{"Route prefix matches?"}
    D -->|No| D1["404 Not Found"]
    D -->|Yes| E{"Auth required?"}
    E -->|No| G{"Within rate limit?"}
    E -->|Yes| F{"Valid Bearer JWT?"}
    F -->|Missing token| F1["401 Unauthorized"]
    F -->|Invalid token| F2["403 Forbidden"]
    F -->|Valid| G
    G -->|No| G1["429 Too Many Requests"]
    G -->|Yes| H["Transform request headers<br/>strip sensitive + hop-by-hop"]
    H --> I{"Upstream responds<br/>before timeout?"}
    I -->|"No / error"| I1["502 Bad Gateway"]
    I -->|Yes| J["Transform response headers"]
    J --> K["Return response to client"]
```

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

## Rate Limiting

Rate limiting is distributed and backed by Redis, so limits hold across multiple gateway replicas. Each route declares its own limit and one of three strategies:

| Strategy    | Key                                | Use case                       |
| ----------- | ---------------------------------- | ------------------------------ |
| `per_ip`    | route prefix + client IP           | Public, unauthenticated routes |
| `per_token` | route prefix + validated token sub | Authenticated, per-user limits |
| `per_route` | route prefix only                  | Global cap for a route         |

A single Redis sorted set per key holds request timestamps. A Lua script makes the window cleanup, counting and insertion atomic, which avoids race conditions under concurrent requests.

```mermaid
sequenceDiagram
    participant C as Client
    participant GW as Gateway
    participant R as Redis

    C->>GW: Request to a rate-limited route
    GW->>GW: Build key by strategy<br/>(per_ip / per_token / per_route)
    GW->>R: Atomic Lua script
    Note over R: 1. Drop timestamps older than the window<br/>2. Count remaining entries<br/>3. Insert current timestamp if allowed
    R-->>GW: count, limit, reset_at
    alt within limit
        GW-->>C: Proxied response + X-RateLimit-* headers
    else limit exceeded
        GW-->>C: 429 + Retry-After
    end
```

### Example 429 Response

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
