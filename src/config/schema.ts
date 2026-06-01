import { z } from 'zod';

const rateLimitSchema = z.object({
  requests: z
    .number()
    .int('rate_limit.requests must be an integer')
    .positive('rate_limit.requests must be greater than zero'),
  window_seconds: z
    .number()
    .int('rate_limit.window_seconds must be an integer')
    .positive('rate_limit.window_seconds must be greater than zero'),
  strategy: z.enum(['per_ip', 'per_token', 'per_route'])
});

const routeSchema = z.object({
  prefix: z
    .string()
    .min(1, 'prefix cannot be empty')
    .startsWith('/', 'prefix must start with /'),
  upstream: z.string().url('upstream must be a valid URL'),
  strip_prefix: z.boolean(),
  auth: z.enum(['required', 'none']),
  rate_limit: rateLimitSchema
});

export const routesConfigSchema = z.object({
  routes: z.array(routeSchema).min(1, 'routes must contain at least one route')
});

export type RoutesConfig = z.infer<typeof routesConfigSchema>;
export type RouteConfig = RoutesConfig['routes'][number];
