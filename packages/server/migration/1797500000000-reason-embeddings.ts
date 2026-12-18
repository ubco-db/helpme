import type { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Lazily filled sentence embeddings for semantic reason grouping.
 *
 * Existing rows stay null; the usage service backfills them the first time the
 * grouping report is opened.
 */
export class ReasonEmbeddings1797500000000 implements MigrationInterface {
  name = 'ReasonEmbeddings1797500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "embeddable_question_feedback_model" ADD "reasonEmbeddings" jsonb`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "embeddable_question_feedback_model" DROP COLUMN "reasonEmbeddings"`,
    );
  }
}
