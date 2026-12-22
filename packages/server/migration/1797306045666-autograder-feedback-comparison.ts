import type { MigrationInterface, QueryRunner } from 'typeorm';

export class AutograderFeedbackComparison1797306045666 implements MigrationInterface {
  name = 'AutograderFeedbackComparison1797306045666';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "autograder_attempt_model" ADD "canvasUserName" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "autograder_attempt_model" ADD "canvasUserEmail" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "autograder_attempt_model" ADD "canvasSubmittedAt" TIMESTAMP WITH TIME ZONE`,
    );
    // The report resolves one latest feedback row per student and question.
    await queryRunner.query(
      `CREATE INDEX "IDX_embeddable_feedback_course_question_user_created" ON "embeddable_question_feedback_model" ("courseId", "questionId", "userId", "createdAt")`,
    );
    // Usage insights and CSV export read every feedback row for a course.
    await queryRunner.query(
      `CREATE INDEX "IDX_embeddable_feedback_course_created" ON "embeddable_question_feedback_model" ("courseId", "createdAt")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_embeddable_feedback_course_created"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_embeddable_feedback_course_question_user_created"`,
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
  }
}
