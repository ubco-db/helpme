import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { In } from 'typeorm';
import {
  AUTOGRADER_GRADING_MODE,
  AutograderAttemptStatus,
  AutograderErrorRecord,
  AutograderFlagRecord,
  AutograderGradeExportRow,
  AutograderQuestionSnapshot,
  AutograderQuestionStatus,
  AutograderQuestionWork,
  AutograderQuizOption,
  AutograderRunCounts,
  AutograderRunPreview,
  AutograderRunReport,
  AutograderRunStatus,
  AutograderRunSummary,
  ERROR_MESSAGES,
  FINAL_GRADING_INSTRUCTION,
  LMSApiResponseStatus,
  StartAutograderRunParams,
  StartAutograderRunResponse,
  questionGradingSettingsSchema,
  AUTOGRADER_QUEUE_NAME,
} from '@koh/common';
import { LMSIntegrationService } from '../../lmsIntegration/lmsIntegration.service';
import { EmbeddableQuestionModel } from '../embeddable-question/embeddable-question.entity';
import { AutograderRunModel } from './autograder-run.entity';
import { AutograderAttemptModel } from './autograder-attempt.entity';
import { AutograderStore } from './autograder.store';
import {
  buildFeedbackComparisons,
  type FeedbackComparisonResult,
} from './autograder-feedback';
import { MANUAL_POSTING_REQUIRED_MESSAGE } from './autograder.messages';
import type {
  AbstractLMSAdapter,
  LMSClassicQuestionMapping,
  LMSClassicQuiz,
  LMSClassicQuizQuestion,
} from '../../lmsIntegration/lmsIntegration.adapter';

type ResolvedQuestions =
  | { status: 'ready'; questions: AutograderQuestionSnapshot[] }
  | { status: 'error'; detectedQuestions: number; error: string };

type DetectedQuestion = LMSClassicQuizQuestion & {
  mapping: Extract<LMSClassicQuestionMapping, { status: 'detected' }>;
};

/**
 * Staff-facing operations for the autograder: listing quizzes, starting (or
 * resuming) a run, and reading run state and reports. Starting a run is the
 * only staff action; it owns discovery, grading, and the SpeedGrader prefill,
 * and never posts or releases grades.
 */
@Injectable()
export class AutograderService {
  constructor(
    private readonly lmsIntegrationService: LMSIntegrationService,
    private readonly store: AutograderStore,
    @InjectQueue(AUTOGRADER_QUEUE_NAME)
    private readonly queue: Queue,
  ) {}

  /**
   * Classic quizzes with mappings detected from their embedded LTI links.
   *
   * This reads Canvas (quizzes, questions, resource links), so it is only called
   * when the page loads and when a run starts. The report endpoint polls the
   * database only ('cause a call to this would be expensive compute wise).
   */
  async listQuizzes(courseId: number): Promise<AutograderQuizOption[]> {
    const adapter = await this.getAdapter(courseId);
    const result = await adapter.getClassicQuizCatalog();
    if (result.status !== LMSApiResponseStatus.Success) {
      throw new BadRequestException(result.message ?? result.status);
    }
    return Promise.all(
      result.quizzes.map(async (quiz) => {
        const resolved = quiz.blockingReason
          ? null
          : await this.resolveQuestions(courseId, quiz);
        const detectedQuestions = resolved
          ? resolved.status === 'ready'
            ? resolved.questions.length
            : resolved.detectedQuestions
          : 0;
        const blockingReason =
          quiz.blockingReason ??
          (resolved?.status === 'error' ? resolved.error : null);
        return {
          canvasQuizId: quiz.quizId,
          assignmentId: quiz.assignmentId,
          title: quiz.title,
          postManually: quiz.postManually,
          speedGraderUrl: quiz.speedGraderUrl,
          detectedQuestions,
          blockingReason,
          essayQuestions: quiz.essayQuestions.map((question) => ({
            canvasQuestionId: question.id,
            position: question.position,
            text: question.text,
            points: question.points,
          })),
        };
      }),
    );
  }

  async listRuns(courseId: number): Promise<AutograderRunSummary[]> {
    const runs = await this.store.listRuns(courseId);
    // Each summary needs the run's attempts. Fetching them in parallel keeps
    // the run list from doing one query per run in sequence.
    return Promise.all(runs.map((run) => this.buildSummary(run)));
  }

  /**
   * Starts a run, or resumes the running one for the same course + quiz.
   *
   * When no run is active, a new run is created. Its options are frozen for the
   * life of the run, including the regrade flags, so a resume can never change
   * what the worker writes.
   */
  async startRun(
    courseId: number,
    userId: number,
    params: StartAutograderRunParams,
  ): Promise<StartAutograderRunResponse> {
    // Resuming uses the options frozen on the existing run, so the request's
    // option values are not validated or applied.
    if (params.resumeRunId !== undefined) {
      const run = await this.store.findRun(params.resumeRunId);
      if (
        !run ||
        run.courseId !== courseId ||
        run.canvasQuizId !== params.canvasQuizId ||
        run.status !== AutograderRunStatus.Running
      ) {
        throw new BadRequestException(
          'This grading run is no longer running. Refresh the page and start a new run.',
        );
      }
      await this.enqueue(run.id);
      return { ...(await this.buildSummary(run)), resumed: true };
    }

    const regradeSubmissions = params.regradeSubmissions ?? false;
    const includePostedGrades = params.includePostedGrades ?? false;
    const writeToCanvas = params.writeToCanvas ?? false;
    if (includePostedGrades && !regradeSubmissions) {
      throw new BadRequestException(
        'Include submissions with posted grades requires Regrade submissions to be checked.',
      );
    }

    const existing = await this.store.findActiveRun(
      courseId,
      params.canvasQuizId,
    );
    if (existing) {
      await this.enqueue(existing.id);
      return { ...(await this.buildSummary(existing)), resumed: true };
    }

    const adapter = await this.getAdapter(courseId);
    const result = await adapter.getClassicQuizCatalog(params.canvasQuizId);
    if (result.status !== LMSApiResponseStatus.Success) {
      throw new BadRequestException(result.message ?? result.status);
    }
    const quiz = result.quizzes.find(
      (candidate) => candidate.quizId === params.canvasQuizId,
    );
    if (!quiz) {
      throw new BadRequestException(
        result.message ??
          'The selected Canvas quiz was not found in this course, or it is not a Classic quiz.',
      );
    }
    if (quiz.blockingReason) {
      throw new BadRequestException(quiz.blockingReason);
    }
    // CSV-only runs never touch Canvas, so manual posting is irrelevant.
    if (writeToCanvas && !quiz.postManually) {
      throw new BadRequestException(MANUAL_POSTING_REQUIRED_MESSAGE);
    }
    if (quiz.assignmentId === null || quiz.speedGraderUrl === null) {
      throw new BadRequestException(
        'This Canvas quiz has no graded assignment, so it cannot be autograded.',
      );
    }

    const resolved = await this.resolveQuestions(courseId, quiz);
    if (resolved.status === 'error') {
      throw new BadRequestException(resolved.error);
    }

    const run = await this.store.createActiveRun({
      courseId,
      canvasQuizId: quiz.quizId,
      assignmentId: quiz.assignmentId,
      quizTitle: quiz.title,
      status: AutograderRunStatus.Running,
      gradingMode: AUTOGRADER_GRADING_MODE,
      instruction: FINAL_GRADING_INSTRUCTION,
      speedGraderUrl: quiz.speedGraderUrl,
      createdByUserId: userId,
      regradeSubmissions,
      includePostedGrades,
      writeToCanvas,
      questionSnapshots: resolved.questions,
      completedAt: null,
    });
    await this.enqueue(run.id);
    return { ...(await this.buildSummary(run)), resumed: false };
  }

  /**
   * Read-only Canvas inspection used by the confirmation dialog. It mirrors the
   * runner's eligibility and skip rules so the counts match what will happen.
   */
  async previewRun(
    courseId: number,
    params: StartAutograderRunParams,
  ): Promise<AutograderRunPreview> {
    const adapter = await this.getAdapter(courseId);
    const result = await adapter.getClassicQuizCatalog(params.canvasQuizId);
    if (result.status !== LMSApiResponseStatus.Success) {
      throw new BadRequestException(result.message ?? result.status);
    }
    const quiz = result.quizzes.find(
      (candidate) => candidate.quizId === params.canvasQuizId,
    );
    if (!quiz) {
      throw new BadRequestException(
        'The selected Canvas quiz was not found in this course, or it is not a Classic quiz.',
      );
    }
    if (quiz.blockingReason) {
      throw new BadRequestException(quiz.blockingReason);
    }
    if (quiz.assignmentId === null) {
      throw new BadRequestException(
        'This Canvas quiz has no graded assignment, so it cannot be autograded.',
      );
    }
    const resolved = await this.resolveQuestions(courseId, quiz);
    if (resolved.status === 'error') {
      throw new BadRequestException(resolved.error);
    }
    const snapshots = await adapter.getClassicAttemptSnapshots({
      quizId: quiz.quizId,
      assignmentId: quiz.assignmentId,
    });
    if (
      snapshots.status !== LMSApiResponseStatus.Success ||
      !snapshots.snapshot
    ) {
      throw new BadRequestException(snapshots.message ?? snapshots.status);
    }

    const regradeSubmissions = params.regradeSubmissions ?? false;
    const includePostedGrades = params.includePostedGrades ?? false;
    const canvasUserIds = new Set<number>();
    let attempts = 0;
    let existingGrades = 0;
    let existingComments = 0;
    let gradesToWrite = 0;
    let unreadableAttempts = 0;
    for (const attempt of snapshots.snapshot.attempts) {
      if (attempt.excused) continue;
      // Match the runner: posted attempts are excluded unless explicitly allowed.
      if (attempt.postedAt != null && !includePostedGrades) continue;
      attempts += 1;
      canvasUserIds.add(attempt.userId);
      if (!attempt.readable) {
        unreadableAttempts += 1;
        continue;
      }
      for (const question of resolved.questions) {
        const answer = attempt.answers.find(
          (candidate) => candidate.questionId === question.canvasQuestionId,
        );
        if (!answer) continue;
        const hasExisting =
          answer.points != null || (answer.comment ?? '').trim() !== '';
        if (answer.points != null) existingGrades += 1;
        if ((answer.comment ?? '').trim() !== '') existingComments += 1;
        if (hasExisting && !regradeSubmissions) continue;
        gradesToWrite += 1;
      }
    }

    return {
      quizTitle: quiz.title,
      writeToCanvas: params.writeToCanvas ?? true,
      attempts,
      students: canvasUserIds.size,
      questionsPerAttempt: resolved.questions.length,
      existingGrades,
      existingComments,
      gradesToWrite,
      unreadableAttempts,
    };
  }

  /** Every grade/comment this run produced, for the downloadable CSV. */
  async getGradeExport(
    courseId: number,
    runId: number,
  ): Promise<AutograderGradeExportRow[]> {
    const run = await this.findRunForCourse(courseId, runId);
    const attempts = await this.store.listAttempts(run.id);
    const latestAttemptByUser = new Map<number, number>();
    for (const attempt of attempts) {
      latestAttemptByUser.set(
        attempt.canvasUserId,
        Math.max(
          latestAttemptByUser.get(attempt.canvasUserId) ?? 0,
          attempt.attemptNumber,
        ),
      );
    }

    const rows = attempts.flatMap((attempt) =>
      attempt.questions
        .filter(
          (
            question,
          ): question is AutograderQuestionWork & {
            score: number;
            comment: string;
          } =>
            (question.status === AutograderQuestionStatus.Graded ||
              question.status === AutograderQuestionStatus.Written) &&
            question.score !== null &&
            question.comment !== null,
        )
        .map((question) => ({
          studentName: attempt.canvasUserName,
          studentEmail: attempt.canvasUserEmail,
          canvasUserId: attempt.canvasUserId,
          quizSubmissionId: attempt.quizSubmissionId,
          attemptNumber: attempt.attemptNumber,
          isLatestAttempt:
            latestAttemptByUser.get(attempt.canvasUserId) ===
            attempt.attemptNumber,
          position: question.position,
          canvasQuestionId: question.canvasQuestionId,
          embeddableQuestionId: question.embeddableQuestionId,
          score: question.score,
          maxScore: question.maxScore,
          comment: question.comment,
          answer: question.answer,
          humanReviewReason: question.humanReviewReason,
        })),
    );

    return rows.sort(
      (left, right) =>
        left.canvasUserId - right.canvasUserId ||
        left.attemptNumber - right.attemptNumber ||
        left.position - right.position,
    );
  }

  private async getAdapter(courseId: number): Promise<AbstractLMSAdapter> {
    const adapter = await this.lmsIntegrationService.getAdapter(courseId);
    if (!adapter) {
      throw new BadRequestException(
        ERROR_MESSAGES.lmsController.noLMSIntegration,
      );
    }
    return adapter;
  }

  private async resolveQuestions(
    courseId: number,
    quiz: LMSClassicQuiz,
  ): Promise<ResolvedQuestions> {
    if (quiz.essayQuestions.length === 0) {
      return {
        status: 'error',
        detectedQuestions: 0,
        error:
          'This Canvas quiz has no essay questions, so there is nothing for the autograder to grade.',
      };
    }
    const detected = quiz.essayQuestions.filter(
      (question): question is DetectedQuestion =>
        question.mapping.status === 'detected',
    );
    const mappingError = quiz.essayQuestions.find(
      (question) => question.mapping.status === 'error',
    );
    if (mappingError?.mapping.status === 'error') {
      return {
        status: 'error',
        detectedQuestions: detected.length,
        error: mappingError.mapping.message,
      };
    }

    const ids = detected.map(
      (question) => question.mapping.embeddableQuestionId,
    );
    if (new Set(ids).size !== ids.length) {
      return {
        status: 'error',
        detectedQuestions: detected.length,
        error:
          'The same HelpMe embeddable question is inserted into this Canvas quiz more than once. Each Canvas question needs its own HelpMe question so the grades map correctly.',
      };
    }
    const helpMeQuestions = await EmbeddableQuestionModel.find({
      where: { courseId, id: In(ids) },
    });
    const helpMeById = new Map(
      helpMeQuestions.map((question) => [question.id, question]),
    );
    const questions: AutograderQuestionSnapshot[] = [];
    for (const canvasQuestion of detected) {
      const mapping = canvasQuestion.mapping;
      const helpMeQuestion = helpMeById.get(mapping.embeddableQuestionId);
      if (!helpMeQuestion) {
        return {
          status: 'error',
          detectedQuestions: detected.length,
          error: `Question ${canvasQuestion.position} embeds a HelpMe question that is not available in this course. It may have been deleted, or the HelpMe course may not be connected to this Canvas course.`,
        };
      }
      const settings = questionGradingSettingsSchema.safeParse(
        helpMeQuestion.gradingSettings,
      );
      if (!settings.success) {
        return {
          status: 'error',
          detectedQuestions: detected.length,
          error: `Question ${canvasQuestion.position} has invalid grading settings. Edit and save the HelpMe embeddable question before starting a new run.`,
        };
      }
      const helpMeMax = settings.data.scoreScale.max;
      if (canvasQuestion.points !== helpMeMax) {
        return {
          status: 'error',
          detectedQuestions: detected.length,
          error: `Question ${canvasQuestion.position}: Canvas awards ${canvasQuestion.points} points but the HelpMe embeddable question has a maximum of ${helpMeMax}. These must match. Edit one of them so the maximum scores are equal.`,
        };
      }
      questions.push({
        canvasQuestionId: canvasQuestion.id,
        lookupUuid: mapping.lookupUuid,
        position: canvasQuestion.position,
        text: canvasQuestion.text,
        embeddableQuestionId: mapping.embeddableQuestionId,
        canvasPoints: canvasQuestion.points,
        helpMeMax,
        questionText: helpMeQuestion.questionText,
        gradingSettings: settings.data,
      });
    }
    return { status: 'ready', questions };
  }

  /**
   * Stops a running run before its next attempt. Attempts that were already
   * prefilled keep their grades. Safe to call for a run that already finished:
   * it simply returns the current summary.
   */
  async cancelRun(
    courseId: number,
    runId: number,
  ): Promise<AutograderRunSummary> {
    const run = await this.findRunForCourse(courseId, runId);
    if (run.status === AutograderRunStatus.Running) {
      await this.store.cancelRun(run.id);
    }
    const updated = await this.store.findRun(run.id);
    return this.buildSummary(updated ?? run);
  }

  async getReport(
    courseId: number,
    runId: number,
  ): Promise<AutograderRunReport> {
    const run = await this.findRunForCourse(courseId, runId);
    const attempts = await this.store.listAttempts(run.id);
    const errors = this.errorRecords(attempts, run.status);
    const studentNames = this.studentNames(attempts);
    // Feedback matching reads historical feedback and identities. The UI hides
    // the comparison until the run stops, so polling an active run should not
    // pay for that work every couple of seconds.
    const feedback =
      run.status === AutograderRunStatus.Running
        ? this.emptyFeedbackComparison(attempts)
        : await this.feedbackComparison(run.courseId, attempts, studentNames);
    return {
      run: this.toSummary(run, attempts, errors),
      errors,
      flags: this.flagRecords(attempts, studentNames),
      feedbackComparisons: feedback.comparisons,
      feedbackCoverage: feedback.coverage,
      feedbackOutcomePoints: feedback.outcomePoints,
      feedbackOutcomeComparison: feedback.outcomeComparison,
    };
  }

  private studentNames(
    attempts: AutograderAttemptModel[],
  ): Map<number, string> {
    const names = new Map<number, string>();
    for (const attempt of attempts) {
      const name =
        attempt.canvasUserName?.trim() || attempt.canvasUserEmail?.trim();
      if (name && !names.has(attempt.canvasUserId)) {
        names.set(attempt.canvasUserId, name);
      }
    }
    return names;
  }

  private emptyFeedbackComparison(
    attempts: AutograderAttemptModel[],
  ): FeedbackComparisonResult {
    return {
      comparisons: [],
      outcomePoints: [],
      outcomeComparison: {
        usedFeedback: { students: 0, averageScorePercent: null },
        noFeedback: { students: 0, averageScorePercent: null },
      },
      coverage: {
        compared: 0,
        matches: 0,
        mismatches: 0,
        missingFeedback: 0,
        unmatchedQuestions: 0,
        studentsInRun: new Set(attempts.map((attempt) => attempt.canvasUserId))
          .size,
        matchedStudents: 0,
        studentsWithFeedback: 0,
        studentsWithoutFeedback: 0,
        studentsUsedFeedbackBeforeSubmission: 0,
      },
    };
  }

  private async feedbackComparison(
    courseId: number,
    attempts: AutograderAttemptModel[],
    studentNames: Map<number, string>,
  ): Promise<FeedbackComparisonResult> {
    const questionIds = [
      ...new Set(
        attempts.flatMap((attempt) =>
          attempt.questions.map((question) => question.embeddableQuestionId),
        ),
      ),
    ];
    const emails = [
      ...new Set(
        attempts.flatMap((attempt) =>
          attempt.canvasUserEmail ? [attempt.canvasUserEmail] : [],
        ),
      ),
    ];
    const [latestFeedback, feedbackSummaries, organizationId] =
      await Promise.all([
        this.store.listLatestFeedbackForCourseQuestions(courseId, questionIds),
        this.store.listFeedbackUsageSummariesForCourseQuestions(
          courseId,
          questionIds,
        ),
        this.store.findOrganizationIdForCourse(courseId),
      ]);
    const helpMeUserIdByEmail = await this.store.findHelpMeUserIdsByEmails(
      emails,
      organizationId,
    );
    const helpMeUserIdByCanvasUserId = new Map<number, number>();
    for (const attempt of attempts) {
      const email = attempt.canvasUserEmail?.trim().toLowerCase();
      const helpMeUserId = email ? helpMeUserIdByEmail.get(email) : undefined;
      if (helpMeUserId !== undefined) {
        helpMeUserIdByCanvasUserId.set(attempt.canvasUserId, helpMeUserId);
      }
    }
    const feedbackUsesByUserQuestion = new Map<string, number>();
    const firstFeedbackAtByUserQuestion = new Map<string, Date>();
    for (const summary of feedbackSummaries) {
      const key = `${summary.userId}:${summary.questionId}`;
      feedbackUsesByUserQuestion.set(key, summary.uses);
      firstFeedbackAtByUserQuestion.set(key, summary.firstFeedbackAt);
    }

    return buildFeedbackComparisons({
      attempts,
      latestFeedback,
      helpMeUserIdByCanvasUserId,
      studentNameByCanvasUserId: studentNames,
      feedbackUsesByUserQuestion,
      firstFeedbackAtByUserQuestion,
    });
  }

  private flagRecords(
    attempts: AutograderAttemptModel[],
    studentNames: Map<number, string>,
  ): AutograderFlagRecord[] {
    return attempts.flatMap((attempt) =>
      attempt.questions.flatMap((question) =>
        question.humanReviewReason
          ? [
              {
                quizSubmissionId: attempt.quizSubmissionId,
                attemptNumber: attempt.attemptNumber,
                position: question.position,
                canvasQuestionId: question.canvasQuestionId,
                reason: question.humanReviewReason,
                studentName:
                  studentNames.get(attempt.canvasUserId) ??
                  attempt.canvasUserName,
              },
            ]
          : [],
      ),
    );
  }

  private async findRunForCourse(
    courseId: number,
    runId: number,
  ): Promise<AutograderRunModel> {
    const run = await this.store.findRun(runId);
    if (!run || run.courseId !== courseId) {
      throw new NotFoundException(ERROR_MESSAGES.embeddableModule.notFound);
    }
    return run;
  }

  /**
   * Enqueues the single run job with a deterministic id and removal options, so
   * repeated starts of the same run never duplicate work.
   */
  private async enqueue(runId: number): Promise<void> {
    await this.queue.add(
      'autograde-run',
      { runId },
      {
        // A deterministic job id makes repeated starts of the same run a no-op
        // rather than a second queue entry.
        jobId: `autograder-run-${runId}`,
        removeOnComplete: true,
        removeOnFail: true,
      },
    );
  }

  private async buildSummary(
    run: AutograderRunModel,
  ): Promise<AutograderRunSummary> {
    const attempts = await this.store.listAttempts(run.id);
    return this.toSummary(
      run,
      attempts,
      this.errorRecords(attempts, run.status),
    );
  }

  private toSummary(
    run: AutograderRunModel,
    attempts: AutograderAttemptModel[],
    errors: AutograderErrorRecord[],
  ): AutograderRunSummary {
    return {
      id: run.id,
      courseId: run.courseId,
      canvasQuizId: run.canvasQuizId,
      assignmentId: run.assignmentId,
      quizTitle: run.quizTitle,
      status: run.status,
      error: run.error ?? null,
      gradingMode: run.gradingMode,
      instruction: run.instruction,
      speedGraderUrl: run.speedGraderUrl,
      regradeSubmissions: run.regradeSubmissions,
      includePostedGrades: run.includePostedGrades,
      writeToCanvas: run.writeToCanvas,
      createdAt: run.createdAt.toISOString(),
      completedAt: run.completedAt ? run.completedAt.toISOString() : null,
      counts: this.counts(attempts, errors),
    };
  }

  private counts(
    attempts: AutograderAttemptModel[],
    errors: AutograderErrorRecord[],
  ): AutograderRunCounts {
    const questions = attempts.flatMap((attempt) => attempt.questions);
    const byStatus = (status: AutograderQuestionStatus) =>
      questions.filter((question) => question.status === status).length;
    return {
      attempts: attempts.length,
      questions: questions.length,
      pending: byStatus(AutograderQuestionStatus.Pending),
      graded:
        byStatus(AutograderQuestionStatus.Graded) +
        byStatus(AutograderQuestionStatus.Written),
      written: byStatus(AutograderQuestionStatus.Written),
      skipped: byStatus(AutograderQuestionStatus.Skipped),
      errors: errors.filter(
        (error) => error.status === AutograderQuestionStatus.Error,
      ).length,
      flagged: questions.filter(
        (question) => question.humanReviewReason !== null,
      ).length,
    };
  }

  private errorRecords(
    attempts: AutograderAttemptModel[],
    runStatus: AutograderRunStatus,
  ): AutograderErrorRecord[] {
    const records: AutograderErrorRecord[] = [];
    for (const attempt of attempts) {
      // The recovery marker is not a failure while a write is still in progress.
      if (
        runStatus === AutograderRunStatus.Running &&
        attempt.status === AutograderAttemptStatus.Writing
      ) {
        continue;
      }
      const questionErrors = new Set<string | null>();
      for (const question of attempt.questions) {
        if (question.status !== AutograderQuestionStatus.Error) {
          continue;
        }
        questionErrors.add(question.error);
        records.push({
          source: 'question',
          quizSubmissionId: attempt.quizSubmissionId,
          attemptNumber: attempt.attemptNumber,
          studentName:
            attempt.canvasUserName ?? attempt.canvasUserEmail ?? null,
          position: question.position,
          canvasQuestionId: question.canvasQuestionId,
          status: question.status,
          error: question.error,
        });
      }
      if (attempt.error && !questionErrors.has(attempt.error)) {
        records.push({
          source: 'attempt',
          quizSubmissionId: attempt.quizSubmissionId,
          attemptNumber: attempt.attemptNumber,
          studentName:
            attempt.canvasUserName ?? attempt.canvasUserEmail ?? null,
          position: null,
          canvasQuestionId: null,
          status: AutograderQuestionStatus.Error,
          error: attempt.error,
        });
      }
    }
    return records;
  }
}
