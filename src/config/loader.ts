import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import chokidar, { type FSWatcher } from 'chokidar';
import type { FastifyBaseLogger } from 'fastify';
import { parse } from 'yaml';
import { ZodError } from 'zod';

import { routesConfigSchema, type RoutesConfig } from './schema.js';

const DEFAULT_ROUTES_CONFIG_PATH = 'config/routes.yaml';

let routesConfig: RoutesConfig | null = null;
let routesConfigPath = resolve(process.cwd(), DEFAULT_ROUTES_CONFIG_PATH);
let routesConfigWatcher: FSWatcher | null = null;

const formatZodError = (error: ZodError): string =>
  error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? issue.path.join('.') : 'root';

      return `${path}: ${issue.message}`;
    })
    .join('; ');

const readRoutesConfig = (absolutePath: string): RoutesConfig => {
  try {
    const fileContent = readFileSync(absolutePath, 'utf8');
    const parsedConfig: unknown = parse(fileContent);

    return routesConfigSchema.parse(parsedConfig);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new Error(
        `Invalid routes configuration at ${absolutePath}: ${formatZodError(error)}`
      );
    }

    if (error instanceof Error) {
      throw new Error(
        `Failed to load routes configuration at ${absolutePath}: ${error.message}`
      );
    }

    throw new Error(`Failed to load routes configuration at ${absolutePath}`);
  }
};

export const loadRoutesConfig = (
  configPath = DEFAULT_ROUTES_CONFIG_PATH
): RoutesConfig => {
  const absolutePath = resolve(process.cwd(), configPath);

  return readRoutesConfig(absolutePath);
};

export const initializeRoutesConfig = (
  configPath = DEFAULT_ROUTES_CONFIG_PATH
): RoutesConfig => {
  routesConfigPath = resolve(process.cwd(), configPath);
  routesConfig = readRoutesConfig(routesConfigPath);

  return routesConfig;
};

export const getRoutesConfig = (): RoutesConfig => {
  if (!routesConfig) {
    throw new Error('Routes configuration has not been initialized');
  }

  return routesConfig;
};

export const isRoutesConfigLoaded = (): boolean => routesConfig !== null;

export const watchRoutesConfig = (logger: FastifyBaseLogger): FSWatcher => {
  if (routesConfigWatcher) {
    return routesConfigWatcher;
  }

  routesConfigWatcher = chokidar.watch(routesConfigPath, {
    ignoreInitial: true,
    awaitWriteFinish: {
      stabilityThreshold: 250,
      pollInterval: 50
    }
  });

  routesConfigWatcher.on('change', () => {
    try {
      const nextConfig = readRoutesConfig(routesConfigPath);
      routesConfig = nextConfig;

      logger.info(
        { path: routesConfigPath, routes: nextConfig.routes.length },
        'Routes configuration reloaded'
      );
    } catch (error) {
      logger.error(
        {
          err: error,
          errorMessage: error instanceof Error ? error.message : String(error),
          path: routesConfigPath
        },
        'Routes configuration reload failed; keeping previous configuration'
      );
    }
  });

  routesConfigWatcher.on('error', (error) => {
    logger.error(
      {
        err: error,
        errorMessage: error instanceof Error ? error.message : String(error),
        path: routesConfigPath
      },
      'Routes configuration watcher failed'
    );
  });

  logger.info({ path: routesConfigPath }, 'Routes configuration watcher started');

  return routesConfigWatcher;
};

export const closeRoutesConfigWatcher = async (): Promise<void> => {
  if (!routesConfigWatcher) {
    return;
  }

  await routesConfigWatcher.close();
  routesConfigWatcher = null;
};
