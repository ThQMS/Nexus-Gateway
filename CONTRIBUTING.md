# Contributing to Nexus Gateway

Thanks for your interest in contributing! This document explains how to set up the
project, the quality standards expected, and how to open a good pull request.

By participating in this project you agree to abide by the
[Code of Conduct](./CODE_OF_CONDUCT.md).

## Prerequisites

- Node.js 22+
- npm
- Docker and Docker Compose (only required to run the full local stack)

## Getting started

```bash
git clone https://github.com/ThQMS/Nexus-Gateway.git
cd Nexus-Gateway
npm install
cp .env.example .env
npm run dev
```

To run the full local infrastructure (gateway, Redis, Prometheus, Grafana and mock
services):

```bash
docker compose up --build
```

## Project layout

The source code is organized by infrastructure concern under `src/`:

- `config/` – environment and route configuration loading.
- `middleware/` – request lifecycle middleware.
- `rateLimit/` – Redis-backed distributed rate limiting.
- `proxy/` – reverse proxy routing, upstream calls and transformation.
- `frontend/` – local dashboard served by the gateway.
- `observability/` – logging, metrics and health checks.

See [`docs/architecture.md`](./docs/architecture.md) for a detailed walkthrough.

## Quality standards

All changes must pass the full check suite before being merged. The same suite runs in
CI on every pull request.

```bash
npm run check
```

This runs, in order:

1. `npm run format:check` – Prettier formatting check
2. `npm run lint` – ESLint static analysis
3. `npm test` – Vitest unit tests
4. `npm run build` – TypeScript compilation

You can fix formatting automatically with `npm run format` and lint issues with
`eslint . --fix`.

Please add or update tests for any behavior change.

## Commit messages

Use clear, descriptive commit messages written in the imperative mood, for example:

```
Add per-route rate limit strategy
Fix upstream timeout not aborting slow requests
```

Avoid vague messages like `fix`, `wip` or `update`.

## Pull requests

1. Fork the repository and create a feature branch from `main`.
2. Make your changes and ensure `npm run check` passes locally.
3. Open a pull request against `main` using the provided template.
4. Describe the motivation, the change, and how you tested it.

Small, focused pull requests are easier to review and merge faster.

## Reporting bugs and requesting features

Please use the GitHub issue templates:

- [Bug report](https://github.com/ThQMS/Nexus-Gateway/issues/new?template=bug_report.md)
- [Feature request](https://github.com/ThQMS/Nexus-Gateway/issues/new?template=feature_request.md)

For security vulnerabilities, do **not** open a public issue. Follow the process in
[SECURITY.md](./SECURITY.md).
