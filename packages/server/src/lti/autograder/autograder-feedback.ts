import {
  AutograderQuestionStatus,
  type AutograderFeedbackComparison,
  type AutograderFeedbackCoverage,
  type AutograderFeedbackOutcomeComparison,
  type AutograderFeedbackOutcomePoint,
} from '@koh/common';
import type { AutograderAttemptModel } from './autograder-attempt.entity';
import type { EmbeddableQuestionFeedbackModel } from '../embeddable-question/embeddable-question-feedback.entity';

/**
 * Pure feedback-comparison logic for the autograder report.
 *
 * Keeping this side-effect free means the matching rules can be tested without
 * a database, Canvas, or a live model.
 */

/** Feedback row shape needed for comparison (one row per user + question). */
export type LatestFeedbackRow = Pick<
  EmbeddableQuestionFeedbackModel,
  | 'questionId'
  | 'userId'
  | 'submission'
  | 'aiFeedback'
  | 'aiGrade'
  | 'appliedRequirements'
  | 'maxScore'
  | 'createdAt'
  | 'aiModel'
>;

const SCORE_TOLERANCE = 1e-6;

function feedbackKey(userId: number, questionId: number): string {
  return `${userId}:${questionId}`;
}

function isComparableQuestion(
  question: AutograderAttemptModel['questions'][number],
): question is AutograderAttemptModel['questions'][number] & {
  score: number;
} {
  return (
    question.score !== null &&
    question.status !== AutograderQuestionStatus.Pending &&
    question.status !== AutograderQuestionStatus.Skipped &&
    question.status !== AutograderQuestionStatus.Error
  );
}

export interface FeedbackComparisonContext {
  attempts: AutograderAttemptModel[];
  /** Latest feedback row for every (HelpMe user, embeddable question) pair. */
  latestFeedback: LatestFeedbackRow[];
  /** Canvas user id -> HelpMe user id, resolved from the student's email. */
  helpMeUserIdByCanvasUserId: Map<number, number>;
  /** Canvas user id -> display name. */
  studentNameByCanvasUserId: Map<number, string>;
  /** Total feedback uses for a HelpMe user + embeddable question. */
  feedbackUsesByUserQuestion: Map<string, number>;
  /** First feedback timestamp for a HelpMe user + embeddable question. */
  firstFeedbackAtByUserQuestion: Map<string, Date>;
}

export interface FeedbackComparisonResult {
  comparisons: AutograderFeedbackComparison[];
  coverage: AutograderFeedbackCoverage;
  outcomePoints: AutograderFeedbackOutcomePoint[];
  outcomeComparison: AutograderFeedbackOutcomeComparison;
}

/**
 * Compare every scored autograder question with the student's most recent
 * embeddable-question feedback.
 *
 * Only differences are returned as comparisons; the coverage object records
 * how many questions matched, had no feedback, or could not be matched to a
 * HelpMe account.
 */
export function buildFeedbackComparisons({
  attempts,
  latestFeedback,
  helpMeUserIdByCanvasUserId,
  studentNameByCanvasUserId,
  feedbackUsesByUserQuestion,
  firstFeedbackAtByUserQuestion,
}: FeedbackComparisonContext): FeedbackComparisonResult {
  const feedbackByUserQuestion = new Map<string, LatestFeedbackRow>();
  for (const feedback of latestFeedback) {
    feedbackByUserQuestion.set(
      feedbackKey(feedback.userId, feedback.questionId),
      feedback,
    );
  }

  const canvasUserIds = new Set(
    attempts.map((attempt) => attempt.canvasUserId),
  );
  const matchedCanvasUserIds = new Set<number>();
  const canvasUserIdsWithFeedback = new Set<number>();

  for (const attempt of attempts) {
    const helpMeUserId = helpMeUserIdByCanvasUserId.get(attempt.canvasUserId);
    if (helpMeUserId === undefined) {
      continue;
    }
    matchedCanvasUserIds.add(attempt.canvasUserId);
    for (const question of attempt.questions) {
      if (
        feedbackByUserQuestion.has(
          feedbackKey(helpMeUserId, question.embeddableQuestionId),
        )
      ) {
        canvasUserIdsWithFeedback.add(attempt.canvasUserId);
        break;
      }
    }
  }

  const comparisons: AutograderFeedbackComparison[] = [];
  let compared = 0;
  let matches = 0;
  let mismatches = 0;
  let missingFeedback = 0;
  let unmatchedQuestions = 0;
  const studentsUsedFeedbackBeforeSubmission = new Set<number>();

  // One comparison per student and question, using their latest scored attempt.
  // The feedback we compare against is also the latest feedback row, so old
  // attempts (which may have been graded fairly against a different answer) are
  // not flagged as mismatches.
  const latestScoredByStudentQuestion = new Map<
    string,
    {
      attempt: AutograderAttemptModel;
      question: AutograderAttemptModel['questions'][number] & { score: number };
    }
  >();

  for (const attempt of attempts) {
    const helpMeUserId = helpMeUserIdByCanvasUserId.get(attempt.canvasUserId);
    for (const question of attempt.questions) {
      // Feedback-before-submission is about whether the student used feedback,
      // not whether this particular question could be graded, so check it even
      // for skipped/errored questions.
      if (helpMeUserId !== undefined) {
        const firstFeedbackAt = firstFeedbackAtByUserQuestion.get(
          feedbackKey(helpMeUserId, question.embeddableQuestionId),
        );
        if (
          attempt.canvasSubmittedAt &&
          firstFeedbackAt &&
          firstFeedbackAt.getTime() < attempt.canvasSubmittedAt.getTime()
        ) {
          studentsUsedFeedbackBeforeSubmission.add(attempt.canvasUserId);
        }
      }

      if (!isComparableQuestion(question)) {
        continue;
      }
      const latestKey = `${attempt.canvasUserId}:${question.embeddableQuestionId}`;
      const latest = latestScoredByStudentQuestion.get(latestKey);
      if (!latest || attempt.attemptNumber >= latest.attempt.attemptNumber) {
        latestScoredByStudentQuestion.set(latestKey, { attempt, question });
      }
    }
  }

  // Latest scored question per student, used for the practice-vs-score chart.
  // One student contributes one point across the run's questions.
  const pointsByStudent = new Map<
    number,
    { scores: number[]; feedbackUses: number }
  >();

  for (const { attempt, question } of latestScoredByStudentQuestion.values()) {
    const helpMeUserId = helpMeUserIdByCanvasUserId.get(attempt.canvasUserId);
    const studentName =
      studentNameByCanvasUserId.get(attempt.canvasUserId) ??
      attempt.canvasUserName ??
      attempt.canvasUserEmail ??
      `Canvas user ${attempt.canvasUserId}`;

    if (helpMeUserId === undefined) {
      unmatchedQuestions += 1;
      continue;
    }

    const key = feedbackKey(helpMeUserId, question.embeddableQuestionId);
    const point = pointsByStudent.get(attempt.canvasUserId) ?? {
      scores: [],
      feedbackUses: 0,
    };
    point.scores.push(
      question.maxScore > 0 ? (question.score / question.maxScore) * 100 : 0,
    );
    point.feedbackUses += feedbackUsesByUserQuestion.get(key) ?? 0;
    pointsByStudent.set(attempt.canvasUserId, point);

    const feedback = feedbackByUserQuestion.get(key);
    if (!feedback) {
      missingFeedback += 1;
      continue;
    }

    compared += 1;
    const scoreMatches =
      Math.abs(question.score - feedback.aiGrade) <= SCORE_TOLERANCE;
    const maxScoreMatches =
      Math.abs(question.maxScore - feedback.maxScore) <= SCORE_TOLERANCE;
    if (scoreMatches && maxScoreMatches) {
      matches += 1;
      continue;
    }

    mismatches += 1;
    comparisons.push({
      quizSubmissionId: attempt.quizSubmissionId,
      attemptNumber: attempt.attemptNumber,
      position: question.position,
      canvasQuestionId: question.canvasQuestionId,
      embeddableQuestionId: question.embeddableQuestionId,
      studentName,
      studentEmail: attempt.canvasUserEmail,
      autograderScore: question.score,
      autograderMaxScore: question.maxScore,
      autograderComment: question.comment,
      studentAnswer: question.answer,
      feedbackScore: feedback.aiGrade,
      feedbackMaxScore: feedback.maxScore,
      feedbackComment: [feedback.aiFeedback, ...feedback.appliedRequirements]
        .filter(Boolean)
        .join('\n\n'),
      feedbackSubmission: feedback.submission,
      feedbackAppliedRequirements: feedback.appliedRequirements,
      feedbackCreatedAt: feedback.createdAt.toISOString(),
      feedbackModel: feedback.aiModel,
    });
  }

  const outcomePoints: AutograderFeedbackOutcomePoint[] = [
    ...pointsByStudent.entries(),
  ].map(([canvasUserId, point]) => ({
    studentName:
      studentNameByCanvasUserId.get(canvasUserId) ??
      `Canvas user ${canvasUserId}`,
    feedbackUses: point.feedbackUses,
    questionCount: point.scores.length,
    scorePercent:
      point.scores.reduce((total, score) => total + score, 0) /
      point.scores.length,
  }));

  return {
    comparisons,
    outcomePoints,
    outcomeComparison: compareOutcomeGroups(outcomePoints),
    coverage: {
      compared,
      matches,
      mismatches,
      missingFeedback,
      unmatchedQuestions,
      studentsInRun: canvasUserIds.size,
      matchedStudents: matchedCanvasUserIds.size,
      studentsWithFeedback: canvasUserIdsWithFeedback.size,
      studentsWithoutFeedback:
        canvasUserIds.size - canvasUserIdsWithFeedback.size,
      studentsUsedFeedbackBeforeSubmission:
        studentsUsedFeedbackBeforeSubmission.size,
    },
  };
}

/**
 * Split the per-student outcome points by whether they ever used feedback.
 * The result is observational, not an estimate of a causal effect.
 */
function compareOutcomeGroups(
  points: AutograderFeedbackOutcomePoint[],
): AutograderFeedbackOutcomeComparison {
  const groups = {
    usedFeedback: points.filter((point) => point.feedbackUses > 0),
    noFeedback: points.filter((point) => point.feedbackUses === 0),
  };
  const average = (items: AutograderFeedbackOutcomePoint[]): number | null =>
    items.length === 0
      ? null
      : items.reduce((total, point) => total + point.scorePercent, 0) /
        items.length;
  return {
    usedFeedback: {
      students: groups.usedFeedback.length,
      averageScorePercent: average(groups.usedFeedback),
    },
    noFeedback: {
      students: groups.noFeedback.length,
      averageScorePercent: average(groups.noFeedback),
    },
  };
}
