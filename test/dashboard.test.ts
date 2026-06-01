import Fastify from 'fastify';
import { describe, expect, test } from 'vitest';

import { registerDashboard } from '../src/frontend/dashboard.js';

describe('dashboard', () => {
  test('serves a simple HTML dashboard at the root path', async () => {
    const app = Fastify();
    registerDashboard(app);

    const response = await app.inject({
      method: 'GET',
      url: '/'
    });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('text/html');
    expect(response.body).toContain('Node API Gateway');
    expect(response.body).toContain('/health');
    expect(response.body).toContain('/metrics');

    await app.close();
  });
});
