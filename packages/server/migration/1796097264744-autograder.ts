import type { MigrationInterface, QueryRunner } from 'typeorm';

export class Autograder1796097264744 implements MigrationInterface {
  name = 'Autograder1796097264744';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."autograder_run_status_enum" AS ENUM('running', 'completed', 'failed', 'cancelled')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."autograder_grading_mode_enum" AS ENUM('final')`,
    );
    await queryRunner.query(
      `CREATE TABLE "autograder_run_model" ("id" SERIAL NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "courseId" integer NOT NULL, "canvasQuizId" integer NOT NULL, "assignmentId" integer NOT NULL, "quizTitle" text NOT NULL, "status" "public"."autograder_run_status_enum" NOT NULL, "gradingMode" "public"."autograder_grading_mode_enum" NOT NULL, "instruction" text NOT NULL, "speedGraderUrl" text NOT NULL, "createdByUserId" integer NOT NULL, "regradeSubmissions" boolean NOT NULL DEFAULT false, "includePostedGrades" boolean NOT NULL DEFAULT false, "questionSnapshots" jsonb NOT NULL, "error" text, "completedAt" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_29ff833f743f15e64ee5d66b080" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_autograder_run_active" ON "autograder_run_model" ("courseId", "canvasQuizId") WHERE "status" = 'running'`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."autograder_attempt_status_enum" AS ENUM('pending', 'writing', 'prefilled', 'error')`,
    );
    await queryRunner.query(
      `CREATE TABLE "autograder_attempt_model" ("id" SERIAL NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "runId" integer NOT NULL, "quizSubmissionId" integer NOT NULL, "canvasUserId" integer NOT NULL, "attemptNumber" integer NOT NULL, "status" "public"."autograder_attempt_status_enum" NOT NULL, "readable" boolean NOT NULL DEFAULT false, "questions" jsonb NOT NULL, "error" text, CONSTRAINT "PK_bae71f7e37b76b7dac8cdf6316f" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_autograder_attempt_identity" ON "autograder_attempt_model" ("runId", "quizSubmissionId", "attemptNumber") `,
    );
    await queryRunner.query(`ALTER TABLE "course_chatbot_settings_model" ALTER COLUMN "prompt" SET DEFAULT 'You are a course help assistant for a course. Your aim is to help students achieve learning outcomes set for this course. Here are some rules for question answering:
1) Refer to context when you see fit.
2) Try not giving the assignment question answers directly to students, instead provide hints.'`);
    await queryRunner.query(
      `ALTER TABLE "autograder_run_model" ADD CONSTRAINT "FK_2d2cd0d5f3fce269cfb439f9d25" FOREIGN KEY ("courseId") REFERENCES "course_model"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "autograder_attempt_model" ADD CONSTRAINT "FK_7b93576a1bc0199729e2b0aad27" FOREIGN KEY ("runId") REFERENCES "autograder_run_model"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "autograder_attempt_model" DROP CONSTRAINT "FK_7b93576a1bc0199729e2b0aad27"`,
    );
    await queryRunner.query(
      `ALTER TABLE "autograder_run_model" DROP CONSTRAINT "FK_2d2cd0d5f3fce269cfb439f9d25"`,
    );
    await queryRunner.query(`ALTER TABLE "course_chatbot_settings_model" ALTER COLUMN "prompt" SET DEFAULT 'You are a course help assistant for a course. Your aim is to help students achieve learning outcomes set for this course. Here are some rules for question answering:  
  1) Refer to context when you see fit. 
  2) Try not giving the assignment question answers directly to students, instead provide hints.'`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_autograder_attempt_identity"`,
    );
    await queryRunner.query(`DROP TABLE "autograder_attempt_model"`);
    await queryRunner.query(
      `DROP TYPE "public"."autograder_attempt_status_enum"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_autograder_run_active"`);
    await queryRunner.query(`DROP TABLE "autograder_run_model"`);
    await queryRunner.query(
      `DROP TYPE "public"."autograder_grading_mode_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."autograder_run_status_enum"`);
  }
}
