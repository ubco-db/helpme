import type { TestingModule } from '@nestjs/testing';
import { Test } from '@nestjs/testing';
import { Redis } from 'ioredis';
import { RedisModule } from './redis.module';
import { RedisService } from './redis.service';

jest.mock('ioredis', () => ({
  Redis: jest.fn().mockImplementation(() => ({
    status: 'ready',
    on: jest.fn(),
    quit: jest.fn().mockResolvedValue('OK'),
    disconnect: jest.fn(),
  })),
}));

describe('RedisModule', () => {
  let module: TestingModule;
  let service: RedisService;

  beforeEach(async () => {
    jest.clearAllMocks();
    module = await Test.createTestingModule({
      imports: [
        RedisModule.forRoot({
          readyLog: false,
          errorLog: false,
          commonOptions: { host: 'localhost', port: 6379 },
          config: [
            { namespace: 'db' },
            { namespace: 'pub' },
            { namespace: 'sub' },
          ],
        }),
      ],
    }).compile();
    service = module.get(RedisService);
  });

  it('creates one client per namespace and reuses the same instance', () => {
    const db = service.getClient('db');
    expect(service.getClient('db')).toBe(db);

    const pub = service.getClient('pub');
    const sub = service.getClient('sub');

    expect(pub).not.toBe(db);
    expect(sub).not.toBe(pub);
    expect(Redis).toHaveBeenCalledTimes(3);
  });

  it('quits every client on shutdown', async () => {
    const db = service.getClient('db');
    const pub = service.getClient('pub');

    await service.onApplicationShutdown();

    expect(db.quit).toHaveBeenCalledTimes(1);
    expect(pub.quit).toHaveBeenCalledTimes(1);
  });

  it('skips quitting clients that already ended', async () => {
    const db = service.getClient('db');
    (db as unknown as { status: string }).status = 'end';

    await service.onApplicationShutdown();

    expect(db.quit).not.toHaveBeenCalled();
  });
});
