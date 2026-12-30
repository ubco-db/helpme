import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AutograderImprovements1798602992345 implements MigrationInterface {
  name = 'AutograderImprovements1798602992345';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "embeddable_question_feedback_model" ADD "reasonEmbeddings" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "autograder_run_model" ADD "writeToCanvas" boolean NOT NULL DEFAULT true`,
    );
    await queryRunner.query(
      `ALTER TABLE "autograder_attempt_model" ADD "canvasUserName" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "autograder_attempt_model" ADD "canvasUserEmail" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "autograder_attempt_model" ADD "canvasSubmittedAt" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_embeddable_feedback_course_created" ON "embeddable_question_feedback_model" ("courseId", "createdAt") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_embeddable_feedback_course_question_user_created" ON "embeddable_question_feedback_model" ("courseId", "questionId", "userId", "createdAt") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_embeddable_feedback_course_question_user_created"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_embeddable_feedback_course_created"`,
    );
    await queryRunner.query(
      `ALTER TABLE "autograder_attempt_model" DROP COLUMN "canvasSubmittedAt"`,
    );
    await queryRunner.query(
      `ALTER TABLE "autograder_attempt_model" DROP COLUMN "canvasUserEmail"`,
    );
    await queryRunner.query(
      `ALTER TABLE "autograder_attempt_model" DROP COLUMN "canvasUserName"`,
    );
    await queryRunner.query(
      `ALTER TABLE "autograder_run_model" DROP COLUMN "writeToCanvas"`,
    );
    await queryRunner.query(
      `ALTER TABLE "embeddable_question_feedback_model" DROP COLUMN "reasonEmbeddings"`,
    );
  }
}
