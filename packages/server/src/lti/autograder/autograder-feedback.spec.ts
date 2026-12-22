import {
  AutograderQuestionStatus,
  type AutograderQuestionWork,
} from '@koh/common';
import { AutograderAttemptModel } from './autograder-attempt.entity';
import {
  buildFeedbackComparisons,
  type LatestFeedbackRow,
} from './autograder-feedback';

function question(
  embeddableQuestionId: number,
  score: number | null,
  overrides: Partial<AutograderQuestionWork> = {},
): AutograderQuestionWork {
  return {
    canvasQuestionId: embeddableQuestionId + 1000,
    position: 1,
    embeddableQuestionId,
    maxScore: 5,
    answer: 'The student answer.',
    gradingSnapshot: {
      questionText: 'Question text',
      gradingSettings: {
        rubric: 'A rubric.',
        feedbackInstructions: '',
        scoreScale: { max: 5, step: 1 },
        checks: [],
      },
    },
    status:
      score === null
        ? AutograderQuestionStatus.Pending
        : AutograderQuestionStatus.Written,
    score,
    comment: score === null ? null : `Autograder comment ${score}`,
    model: 'test-model',
    reasons: [],
    humanReviewReason: null,
    error: null,
    ...overrides,
  };
}

function attempt(
  quizSubmissionId: number,
  canvasUserId: number,
  questions: AutograderQuestionWork[],
): AutograderAttemptModel {
  return Object.assign(new AutograderAttemptModel(), {
    id: quizSubmissionId,
    runId: 1,
    quizSubmissionId,
    canvasUserId,
    canvasUserName: `Student ${canvasUserId}`,
    canvasUserEmail: `student${canvasUserId}@example.com`,
    attemptNumber: 1,
    canvasSubmittedAt: new Date('2026-01-03T00:00:00.000Z'),
    status: 'prefilled',
    readable: true,
    questions,
    error: null,
  });
}

function feedback(
  userId: number,
  questionId: number,
  aiGrade: number,
  created: string,
  overrides: Partial<LatestFeedbackRow> = {},
): LatestFeedbackRow {
  return {
    questionId,
    userId,
    submission: 'The feedback submission.',
    aiFeedback: 'Feedback comment.',
    aiGrade,
    appliedRequirements: [],
    maxScore: 5,
    createdAt: new Date(created),
    aiModel: 'test-model',
    ...overrides,
  };
}

describe('buildFeedbackComparisons', () => {
  it('matches, mismatches, missing feedback, and unmatched students in one pass', () => {
    const result = buildFeedbackComparisons({
      attempts: [
        attempt(500, 1, [question(101, 4), question(102, 3)]),
        attempt(501, 2, [question(101, 1)]),
        attempt(502, 3, [question(101, 2)]),
      ],
      latestFeedback: [
        feedback(10, 101, 4, '2026-01-01T00:00:00.000Z'),
        feedback(10, 102, 2, '2026-01-02T00:00:00.000Z'),
      ],
      helpMeUserIdByCanvasUserId: new Map([
        [1, 10],
        [3, 11],
      ]),
      studentNameByCanvasUserId: new Map([
        [1, 'Student One'],
        [2, 'Student Two'],
        [3, 'Student Three'],
      ]),
      feedbackUsesByUserQuestion: new Map([
        ['10:101', 1],
        ['10:102', 1],
      ]),
      firstFeedbackAtByUserQuestion: new Map([
        ['10:101', new Date('2026-01-01T00:00:00.000Z')],
        ['10:102', new Date('2026-01-02T00:00:00.000Z')],
      ]),
    });

    expect(result.coverage).toEqual({
      compared: 2,
      matches: 1,
      mismatches: 1,
      missingFeedback: 1,
      unmatchedQuestions: 1,
      studentsInRun: 3,
      matchedStudents: 2,
      studentsWithFeedback: 1,
      studentsWithoutFeedback: 2,
      studentsUsedFeedbackBeforeSubmission: 1,
    });
    expect(result.outcomePoints).toEqual(
      expect.arrayContaining([
        {
          studentName: 'Student One',
          feedbackUses: 2,
          questionCount: 2,
          scorePercent: 70,
        },
        {
          studentName: 'Student Three',
          feedbackUses: 0,
          questionCount: 1,
          scorePercent: 40,
        },
      ]),
    );
    expect(result.outcomeComparison).toEqual({
      usedFeedback: { students: 1, averageScorePercent: 70 },
      noFeedback: { students: 1, averageScorePercent: 40 },
    });

    expect(result.comparisons).toHaveLength(1);
    expect(result.comparisons[0]).toMatchObject({
      quizSubmissionId: 500,
      studentName: 'Student One',
      studentEmail: 'student1@example.com',
      position: 1,
      embeddableQuestionId: 102,
      autograderScore: 3,
      feedbackScore: 2,
      feedbackMaxScore: 5,
      autograderComment: 'Autograder comment 3',
      feedbackComment: 'Feedback comment.',
      studentAnswer: 'The student answer.',
      feedbackSubmission: 'The feedback submission.',
    });
  });

  it('compares only the latest scored attempt against the latest feedback', () => {
    const firstAttempt = attempt(500, 1, [question(101, 5)]);
    firstAttempt.attemptNumber = 1;
    const latestAttempt = attempt(501, 1, [question(101, 2)]);
    latestAttempt.attemptNumber = 2;

    const result = buildFeedbackComparisons({
      attempts: [firstAttempt, latestAttempt],
      latestFeedback: [feedback(10, 101, 2, '2026-01-01T00:00:00.000Z')],
      helpMeUserIdByCanvasUserId: new Map([[1, 10]]),
      studentNameByCanvasUserId: new Map([[1, 'Student One']]),
      feedbackUsesByUserQuestion: new Map([['10:101', 1]]),
      firstFeedbackAtByUserQuestion: new Map(),
    });

    // An older attempt graded against a different answer must not be flagged.
    expect(result.coverage).toMatchObject({
      compared: 1,
      matches: 1,
      mismatches: 0,
    });
    expect(result.comparisons).toEqual([]);
    expect(result.outcomePoints).toEqual([
      {
        studentName: 'Student One',
        feedbackUses: 1,
        questionCount: 1,
        scorePercent: 40,
      },
    ]);
  });

  it('treats a different maximum score as a mismatch even when the score is equal', () => {
    const result = buildFeedbackComparisons({
      attempts: [attempt(500, 1, [question(101, 4)])],
      latestFeedback: [
        feedback(10, 101, 4, '2026-01-01T00:00:00.000Z', { maxScore: 10 }),
      ],
      helpMeUserIdByCanvasUserId: new Map([[1, 10]]),
      studentNameByCanvasUserId: new Map([[1, 'Student One']]),
      feedbackUsesByUserQuestion: new Map(),
      firstFeedbackAtByUserQuestion: new Map(),
    });

    expect(result.coverage.mismatches).toBe(1);
    expect(result.coverage.matches).toBe(0);
    expect(result.comparisons[0]).toMatchObject({
      autograderMaxScore: 5,
      feedbackMaxScore: 10,
      autograderScore: 4,
      feedbackScore: 4,
    });
  });

  it('counts feedback used before submission even when no question could be graded', () => {
    const result = buildFeedbackComparisons({
      attempts: [
        attempt(500, 1, [
          question(101, null, {
            status: AutograderQuestionStatus.Error,
            error: 'The AI request timed out.',
          }),
        ]),
      ],
      latestFeedback: [],
      helpMeUserIdByCanvasUserId: new Map([[1, 10]]),
      studentNameByCanvasUserId: new Map([[1, 'Student One']]),
      feedbackUsesByUserQuestion: new Map([['10:101', 2]]),
      firstFeedbackAtByUserQuestion: new Map([
        ['10:101', new Date('2026-01-01T00:00:00.000Z')],
      ]),
    });

    expect(result.coverage.studentsUsedFeedbackBeforeSubmission).toBe(1);
    expect(result.coverage.compared).toBe(0);
    expect(result.coverage.missingFeedback).toBe(0);
  });

  it('does not compare questions without an autograder score', () => {
    const result = buildFeedbackComparisons({
      attempts: [
        attempt(500, 1, [
          question(101, null),
          question(102, 2, {
            status: AutograderQuestionStatus.Skipped,
          }),
          question(103, 2, {
            status: AutograderQuestionStatus.Error,
            error: 'failed',
          }),
        ]),
      ],
      latestFeedback: [feedback(10, 101, 5, '2026-01-01T00:00:00.000Z')],
      helpMeUserIdByCanvasUserId: new Map([[1, 10]]),
      studentNameByCanvasUserId: new Map([[1, 'Student One']]),
      feedbackUsesByUserQuestion: new Map(),
      firstFeedbackAtByUserQuestion: new Map(),
    });

    expect(result.coverage).toMatchObject({
      compared: 0,
      mismatches: 0,
      missingFeedback: 0,
      unmatchedQuestions: 0,
      studentsUsedFeedbackBeforeSubmission: 0,
    });
    expect(result.comparisons).toEqual([]);
  });
});
