import {
  Inject,
  Injectable,
  Logger,
  OnApplicationShutdown,
} from '@nestjs/common';
import { Redis } from 'ioredis';
import type { RedisOptions } from 'ioredis';

export const REDIS_MODULE_OPTIONS = Symbol('REDIS_MODULE_OPTIONS');

export interface RedisClientConfig {
  /** Namespace used by `getClient()`. Defaults to `db`. */
  namespace?: string;
  /** Optional connection string. Merged into the shared options. */
  url?: string;
  /** Per-namespace options, merged after `commonOptions`. */
  options?: RedisOptions;
}

export interface RedisModuleOptions {
  config?: RedisClientConfig[];
  commonOptions?: RedisOptions;
  readyLog?: boolean;
  errorLog?: boolean;
}

/**
 * Small replacement for `@liaoliaots/nestjs-redis`, which is not maintained for
 * Nest 11/12. It exposes the same `getClient(namespace)` shape the services use.
 */
@Injectable()
export class RedisService implements OnApplicationShutdown {
  private readonly logger = new Logger(RedisService.name);
  private readonly clients = new Map<string, Redis>();

  constructor(
    @Inject(REDIS_MODULE_OPTIONS)
    private readonly moduleOptions: RedisModuleOptions,
  ) {}

  getClient(namespace = 'db'): Redis {
    const existing = this.clients.get(namespace);
    if (existing) {
      return existing;
    }

    const config = this.moduleOptions.config?.find(
      (entry) => (entry.namespace ?? 'db') === namespace,
    );
    const options: RedisOptions = {
      ...this.moduleOptions.commonOptions,
      ...config?.options,
    };
    const client = config?.url
      ? new Redis(config.url, options)
      : new Redis(options);

    if (this.moduleOptions.readyLog) {
      client.on('ready', () => this.logger.log(`Redis (${namespace}) ready`));
    }
    if (this.moduleOptions.errorLog) {
      client.on('error', (error) =>
        this.logger.error(`Redis (${namespace}) error: ${error.message}`),
      );
    }

    this.clients.set(namespace, client);
    return client;
  }

  async onApplicationShutdown(): Promise<void> {
    await Promise.all(
      [...this.clients.entries()].map(async ([namespace, client]) => {
        if (client.status === 'end') {
          return;
        }
        try {
          await client.quit();
        } catch (error) {
          this.logger.warn(
            `Failed to quit Redis (${namespace}); disconnecting: ${error}`,
          );
          client.disconnect();
        }
      }),
    );
  }
}
