import { Injectable, Logger } from '@nestjs/common';
import { AutograderRunStatus } from '@koh/common';
import { AutograderRunModel } from './autograder-run.entity';
import { AutograderAttemptModel } from './autograder-attempt.entity';
import { EmbeddableQuestionFeedbackModel } from '../embeddable-question/embeddable-question-feedback.entity';
import { UserModel } from '../../profile/user.entity';
import { UserLtiIdentityModel } from '../user_lti_identity.entity';
import { OrganizationCourseModel } from '../../organization/organization-course.entity';
import { OrganizationUserModel } from '../../organization/organization-user.entity';

/**
 * Arbitrary but stable key for the PostgreSQL advisory lock namespace. The
 * second lock key is the run id, so locks are scoped to one autograder run.
 * Keep this value stable across deploys; changing it would let an old worker
 * and a new worker process the same run at the same time.
 */
const RUN_LOCK_NAMESPACE = 1789763948;

/**
 * The only persistence the autograder needs. It is a thin, concrete data access
 * helper over the two autograder tables. It owns the one place a real database
 * guarantee matters: claiming the single active run for a course + quiz.
 */
@Injectable()
export class AutograderStore {
  private readonly logger = new Logger(AutograderStore.name);

  /**
   * A BullMQ job can be redelivered while its original worker is still alive.
   * The advisory lock is held by the original worker's database connection, so
   * the duplicate job exits without doing anything. That is intentional: the
   * original worker continues processing, and the duplicate must not interleave
   * its Canvas writes.
   */
  async withRunLock(runId: number, work: () => Promise<void>): Promise<void> {
    // One database connection is held for the duration of an active run.
    const connection =
      AutograderRunModel.getRepository().manager.connection.createQueryRunner();
    let locked = false;
    try {
      const rows: { locked: boolean }[] = await connection.query(
        'SELECT pg_try_advisory_lock($1::int, $2::int) AS locked',
        [RUN_LOCK_NAMESPACE, runId],
      );
      locked = rows[0].locked;
      if (locked) {
        await work();
      } else {
        this.logger.warn(
          `Autograder run ${runId} is already being processed by another worker; skipping the duplicate job.`,
        );
      }
    } finally {
      try {
        if (locked) {
          await connection.query(
            'SELECT pg_advisory_unlock($1::int, $2::int)',
            [RUN_LOCK_NAMESPACE, runId],
          );
        }
      } finally {
        await connection.release();
      }
    }
  }

  async findActiveRun(
    courseId: number,
    canvasQuizId: number,
  ): Promise<AutograderRunModel | null> {
    return AutograderRunModel.findOne({
      where: { courseId, canvasQuizId, status: AutograderRunStatus.Running },
    });
  }

  /**
   * Claims the single running run for a course + quiz.
   *
   * The partial unique index is the real guard. The pre-check keeps the common
   * case cheap; a unique violation from a concurrent starter is resolved to the
   * winner in a fresh query. Any other database error is re-thrown.
   */
  async createActiveRun(
    data: Partial<AutograderRunModel>,
  ): Promise<AutograderRunModel> {
    if (data.courseId === undefined || data.canvasQuizId === undefined) {
      throw new Error('A run needs a courseId and canvasQuizId.');
    }
    const existing = await this.findActiveRun(data.courseId, data.canvasQuizId);
    if (existing) {
      this.logger.log(
        `Resuming active autograder run ${existing.id} for course ${data.courseId}, Canvas quiz ${data.canvasQuizId}.`,
      );
      return existing;
    }
    try {
      const repository = AutograderRunModel.getRepository();
      const run = repository.create(data);
      await repository.save(run);
      this.logger.log(
        `Created autograder run ${run.id} for course ${data.courseId}, Canvas quiz ${data.canvasQuizId}.`,
      );
      return run;
    } catch (error) {
      if (!isUniqueViolation(error)) {
        throw error;
      }
      const winner = await this.findActiveRun(data.courseId, data.canvasQuizId);
      if (!winner) {
        throw error;
      }
      this.logger.log(
        `Another worker created autograder run ${winner.id}; resuming it.`,
      );
      return winner;
    }
  }

  async findRun(runId: number): Promise<AutograderRunModel | null> {
    return AutograderRunModel.findOne({ where: { id: runId } });
  }

  async listRuns(courseId: number): Promise<AutograderRunModel[]> {
    return AutograderRunModel.find({
      where: { courseId },
      order: { id: 'DESC' },
    });
  }

  async saveRun(run: AutograderRunModel): Promise<AutograderRunModel> {
    return run.save();
  }

  /** True once staff have cancelled the run. */
  async isRunCancelled(runId: number): Promise<boolean> {
    return (
      (await AutograderRunModel.countBy({
        id: runId,
        status: AutograderRunStatus.Cancelled,
      })) > 0
    );
  }

  /**
   * Mark a running run cancelled. Returns false when it was no longer running,
   * so a completed/failed run is never relabelled by a late cancel request.
   */
  async cancelRun(runId: number): Promise<boolean> {
    const result = await AutograderRunModel.getRepository().update(
      { id: runId, status: AutograderRunStatus.Running },
      { status: AutograderRunStatus.Cancelled, completedAt: new Date() },
    );
    return (result.affected ?? 0) > 0;
  }

  /**
   * Mark a running run completed. Returns false when it was cancelled or
   * otherwise finished while the worker was between attempts.
   */
  async completeRun(runId: number): Promise<boolean> {
    const result = await AutograderRunModel.getRepository().update(
      { id: runId, status: AutograderRunStatus.Running },
      { status: AutograderRunStatus.Completed, completedAt: new Date() },
    );
    return (result.affected ?? 0) > 0;
  }

  async listAttempts(runId: number): Promise<AutograderAttemptModel[]> {
    return AutograderAttemptModel.find({
      where: { runId },
      order: { id: 'ASC' },
    });
  }

  async findAttempt(
    runId: number,
    quizSubmissionId: number,
    attemptNumber: number,
  ): Promise<AutograderAttemptModel | null> {
    return AutograderAttemptModel.findOne({
      where: { runId, quizSubmissionId, attemptNumber },
    });
  }

  async createAttempt(
    data: Partial<AutograderAttemptModel>,
  ): Promise<AutograderAttemptModel> {
    const repository = AutograderAttemptModel.getRepository();
    const attempt = repository.create(data);
    await repository.save(attempt);
    return attempt;
  }

  async saveAttempt(
    attempt: AutograderAttemptModel,
  ): Promise<AutograderAttemptModel> {
    return attempt.save();
  }

  /**
   * The most recent embeddable-question feedback for every student/question in
   * a course. Postgres `DISTINCT ON` keeps this to one row per pair, so a
   * report poll does not load every historical attempt.
   */
  async listLatestFeedbackForCourseQuestions(
    courseId: number,
    questionIds: number[],
  ): Promise<EmbeddableQuestionFeedbackModel[]> {
    if (questionIds.length === 0) {
      return [];
    }
    return EmbeddableQuestionFeedbackModel.createQueryBuilder('feedback')
      .distinctOn(['feedback.userId', 'feedback.questionId'])
      .where('feedback.courseId = :courseId', { courseId })
      .andWhere('feedback.questionId IN (:...questionIds)', { questionIds })
      .orderBy('feedback.userId', 'ASC')
      .addOrderBy('feedback.questionId', 'ASC')
      .addOrderBy('feedback.createdAt', 'DESC')
      .addOrderBy('feedback.id', 'DESC')
      .getMany();
  }

  /**
   * Total feedback uses and the first feedback timestamp per student/question.
   * The report uses the count for the practice-vs-score chart and the first
   * timestamp to tell whether feedback existed before the Canvas submission.
   */
  async listFeedbackUsageSummariesForCourseQuestions(
    courseId: number,
    questionIds: number[],
  ): Promise<
    {
      userId: number;
      questionId: number;
      uses: number;
      firstFeedbackAt: Date;
    }[]
  > {
    if (questionIds.length === 0) {
      return [];
    }
    const rows = await EmbeddableQuestionFeedbackModel.createQueryBuilder(
      'feedback',
    )
      .select('feedback.userId', 'userId')
      .addSelect('feedback.questionId', 'questionId')
      .addSelect('COUNT(*)', 'uses')
      .addSelect('MIN(feedback.createdAt)', 'firstFeedbackAt')
      .where('feedback.courseId = :courseId', { courseId })
      .andWhere('feedback.questionId IN (:...questionIds)', { questionIds })
      .groupBy('feedback.userId')
      .addGroupBy('feedback.questionId')
      .orderBy('feedback.userId', 'ASC')
      .addOrderBy('feedback.questionId', 'ASC')
      .getRawMany<{
        userId: number;
        questionId: number;
        uses: string;
        firstFeedbackAt: Date;
      }>();
    return rows.map((row) => ({
      userId: row.userId,
      questionId: row.questionId,
      uses: Number(row.uses),
      firstFeedbackAt: row.firstFeedbackAt,
    }));
  }

  /** The course's organization, used to keep email matching inside one tenant. */
  async findOrganizationIdForCourse(
    courseId: number,
  ): Promise<number | undefined> {
    const link = await OrganizationCourseModel.findOne({
      where: { courseId },
      select: { organizationId: true },
    });
    return link?.organizationId ?? undefined;
  }

  /**
   * Resolve Canvas emails to HelpMe users. Both the account email and the LTI
   * launch email are considered because a student can register with a
   * different HelpMe email than the one Canvas sends with an LTI launch.
   * Contains matching is case-insensitive.
   *
   * Matches are scoped to the course's organization. Emails are not guaranteed
   * to be globally unique across HelpMe's tenants, and comparing against a user
   * from another tenant could show that student's feedback to this course's
   * staff.
   */
  async findHelpMeUserIdsByEmails(
    emails: string[],
    organizationId: number | undefined,
  ): Promise<Map<string, number>> {
    const normalized = [
      ...new Set(
        emails.map((email) => email.trim().toLowerCase()).filter(Boolean),
      ),
    ];
    const result = new Map<string, number>();
    if (normalized.length === 0 || organizationId == undefined) {
      if (normalized.length > 0) {
        this.logger.warn(
          'Cannot match Canvas students to HelpMe users because this course ' +
            'has no organization.',
        );
      }
      return result;
    }

    const users = await UserModel.createQueryBuilder('user_model')
      .innerJoin(
        OrganizationUserModel,
        'organization_user',
        'organization_user."userId" = user_model.id AND organization_user."organizationId" = :organizationId',
        { organizationId },
      )
      .where('LOWER(user_model.email) IN (:...emails)', { emails: normalized })
      .orderBy('user_model.id', 'ASC')
      .getMany();
    for (const user of users) {
      const email = user.email.trim().toLowerCase();
      if (!result.has(email)) {
        result.set(email, user.id);
      }
    }

    const identities = await UserLtiIdentityModel.createQueryBuilder('identity')
      .innerJoin(
        OrganizationUserModel,
        'organization_user',
        'organization_user."userId" = identity."userId" AND organization_user."organizationId" = :organizationId',
        { organizationId },
      )
      .where('LOWER(identity.ltiEmail) IN (:...emails)', {
        emails: normalized,
      })
      .orderBy('identity.userId', 'ASC')
      .getMany();
    for (const identity of identities) {
      if (!identity.ltiEmail) {
        continue;
      }
      const email = identity.ltiEmail.trim().toLowerCase();
      if (!result.has(email)) {
        result.set(email, identity.userId);
      }
    }

    return result;
  }
}

/** Postgres unique-violation code (23505). */
function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) {
    return false;
  }
  const candidate = error as {
    code?: unknown;
    driverError?: { code?: unknown };
  };
  return candidate.code === '23505' || candidate.driverError?.code === '23505';
}
