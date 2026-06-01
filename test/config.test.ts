import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { describe, expect, test } from 'vitest';

import { loadRoutesConfig } from '../src/config/loader.js';
import { routesConfigSchema } from '../src/config/schema.js';

const validRoute = {
  prefix: '/users',
  upstream: 'http://users-service:4001',
  strip_prefix: true,
  auth: 'required',
  rate_limit: {
    requests: 10,
    window_seconds: 60,
    strategy: 'per_ip'
  }
} as const;

describe('routes.yaml validation', () => {
  test('accepts a valid routes configuration object', () => {
    expect(
      routesConfigSchema.parse({
        routes: [validRoute]
      })
    ).toEqual({
      routes: [validRoute]
    });
  });

  test('rejects invalid route fields', () => {
    expect(() =>
      routesConfigSchema.parse({
        routes: [
          {
            ...validRoute,
            prefix: 'users',
            upstream: 'users-service',
            auth: 'optional',
            rate_limit: {
              requests: 0,
              window_seconds: 0,
              strategy: 'global'
            }
          }
        ]
      })
    ).toThrow();
  });

  test('loads and validates a routes.yaml file', () => {
    const directory = mkdtempSync(join(tmpdir(), 'nexus-routes-'));
    const configPath = join(directory, 'routes.yaml');

    writeFileSync(
      configPath,
      [
        'routes:',
        '  - prefix: /public',
        '    upstream: http://public-service:4002',
        '    strip_prefix: false',
        '    auth: none',
        '    rate_limit:',
        '      requests: 20',
        '      window_seconds: 30',
        '      strategy: per_route'
      ].join('\n')
    );

    try {
      expect(loadRoutesConfig(configPath)).toEqual({
        routes: [
          {
            prefix: '/public',
            upstream: 'http://public-service:4002',
            strip_prefix: false,
            auth: 'none',
            rate_limit: {
              requests: 20,
              window_seconds: 30,
              strategy: 'per_route'
            }
          }
        ]
      });
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
