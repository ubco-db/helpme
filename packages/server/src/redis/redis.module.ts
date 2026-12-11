import { DynamicModule, Global, Module } from '@nestjs/common';
import {
  REDIS_MODULE_OPTIONS,
  RedisModuleOptions,
  RedisService,
} from './redis.service';

/**
 * Global Redis module. Use `RedisModule.forRoot({ config: [...] })` once at the
 * application root (and in integration tests), then inject `RedisService`.
 */
@Global()
@Module({})
export class RedisModule {
  static forRoot(options: RedisModuleOptions): DynamicModule {
    return {
      module: RedisModule,
      global: true,
      providers: [
        {
          provide: REDIS_MODULE_OPTIONS,
          useValue: options,
        },
        RedisService,
      ],
      exports: [RedisService],
    };
  }
}
