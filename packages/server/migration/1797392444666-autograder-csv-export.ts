import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AutograderCsvExport1797392444666 implements MigrationInterface {
  name = 'AutograderCsvExport1797392444666';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Existing runs wrote to Canvas, so the default keeps their behaviour.
    await queryRunner.query(
      `ALTER TABLE "autograder_run_model" ADD "writeToCanvas" boolean NOT NULL DEFAULT true`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "autograder_run_model" DROP COLUMN "writeToCanvas"`,
    );
  }
}
