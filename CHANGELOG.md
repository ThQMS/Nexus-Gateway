# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.1.0] - 2026-06-23

First public release.

### Added

- Reverse proxy routing by path prefix with longest-prefix matching and optional
  `strip_prefix` behavior.
- YAML-based route configuration validated with Zod, with hot reload for valid
  changes.
- JWT RS256 authentication for protected routes.
- CIDR-based IP allowlist middleware.
- Redis sliding window rate limiting with `per_ip`, `per_token` and `per_route`
  strategies, backed by an atomic Lua script.
- Request ID propagation (`X-Request-ID`) and gateway version propagation
  (`X-Gateway-Version`).
- Hop-by-hop and sensitive header filtering, and upstream timeout handling.
- Prometheus metrics endpoint with custom gateway metrics and a provisioned
  Grafana dashboard.
- Health check endpoint and a simple local dashboard.
- Docker Compose stack with Redis, Prometheus, Grafana and mock upstream
  services.
- Vitest unit test suite.

### Project

- Open source project metadata: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`,
  `SECURITY.md`, `CHANGELOG.md` and `.editorconfig`.
- GitHub configuration: CI workflow, issue and pull request templates, and
  Dependabot configuration.
- `format:check` npm script, README badges and Mermaid architecture, request
  lifecycle and rate-limiting diagrams.

[Unreleased]: https://github.com/ThQMS/Nexus-Gateway/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/ThQMS/Nexus-Gateway/releases/tag/v0.1.0
