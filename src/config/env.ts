import 'dotenv/config';

const DEFAULT_PORT = 3000;
const DEFAULT_UPSTREAM_TIMEOUT_MS = 5000;

const parseCsv = (value: string | undefined): string[] => {
  if (!value) {
    return [];
  }

  return value
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
};

const parseInteger = (
  value: string | undefined,
  defaultValue: number,
  name: string,
  min: number,
  max: number
): number => {
  if (!value) {
    return defaultValue;
  }

  const parsedValue = Number(value);

  if (!Number.isInteger(parsedValue) || parsedValue < min || parsedValue > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}`);
  }

  return parsedValue;
};

export const env = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  host: process.env.HOST ?? '0.0.0.0',
  port: parseInteger(process.env.PORT, DEFAULT_PORT, 'PORT', 1, 65535),
  upstreamTimeoutMs: parseInteger(
    process.env.UPSTREAM_TIMEOUT_MS,
    DEFAULT_UPSTREAM_TIMEOUT_MS,
    'UPSTREAM_TIMEOUT_MS',
    1,
    300000
  ),
  gatewayVersion: process.env.GATEWAY_VERSION ?? '0.1.0',
  jwtPublicKey: process.env.JWT_PUBLIC_KEY?.replaceAll('\\n', '\n'),
  ipAllowlist: parseCsv(process.env.IP_ALLOWLIST),
  redisUrl: process.env.REDIS_URL ?? 'redis://localhost:6379'
} as const;
