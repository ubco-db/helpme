import { Test } from '@nestjs/testing';
import { DataSource, IsNull } from 'typeorm';
import { UserModel } from '../src/profile/user.entity';
import { TestTypeOrmModule } from './util/testUtils';

describe('TypeORM 1 where-condition behavior', () => {
  let dataSource: DataSource;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [TestTypeOrmModule],
    }).compile();
    dataSource = moduleRef.get(DataSource);
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.destroy();
    }
  });

  it('throws for undefined values by default', async () => {
    await expect(
      dataSource.getRepository(UserModel).find({
        where: { email: undefined },
      }),
    ).rejects.toThrow(/Undefined value encountered/);
  });

  it('throws for null values by default', async () => {
    await expect(
      dataSource.getRepository(UserModel).find({
        where: { namePronunciation: null },
      }),
    ).rejects.toThrow(/Null value encountered/);
  });

  it('supports IsNull() for deliberate NULL filters', async () => {
    const rows = await dataSource.getRepository(UserModel).find({
      where: { namePronunciation: IsNull() },
      take: 1,
    });
    expect(rows).toBeInstanceOf(Array);
  });
});
