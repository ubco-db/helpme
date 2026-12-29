import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import {
  AUTOGRADER_GRADING_MODE,
  AutograderAttemptStatus,
  AutograderQuestionStatus,
  AutograderRunStatus,
  FINAL_GRADING_INSTRUCTION,
  LMSApiResponseStatus,
  Role,
  type QuestionGradingSettings,
  AUTOGRADER_QUEUE_NAME,
} from '@koh/common';
import { LtiModule } from '../src/lti/lti.module';
import { setupIntegrationTest } from './util/testUtils';
import {
  CourseFactory,
  OrganizationCourseFactory,
  OrganizationFactory,
  OrganizationUserFactory,
  UserCourseFactory,
  UserFactory,
  UserLtiIdentityFactory,
} from './util/factories';
import { EmbeddableQuestionModel } from '../src/lti/embeddable-question/embeddable-question.entity';
import { EmbeddableQuestionFeedbackModel } from '../src/lti/embeddable-question/embeddable-question-feedback.entity';
import { AutograderRunModel } from '../src/lti/autograder/autograder-run.entity';
import { AutograderAttemptModel } from '../src/lti/autograder/autograder-attempt.entity';
import { LMSIntegrationService } from '../src/lmsIntegration/lmsIntegration.service';
import type {
  LMSClassicQuiz,
  LMSClassicQuizCatalogResult,
} from '../src/lmsIntegration/lmsIntegration.adapter';

const gradingSettings: QuestionGradingSettings = {
  rubric: 'Award points for an accurate answer.',
  feedbackInstructions: 'Be concise.',
  scoreScale: { max: 5, step: 1 },
  checks: [],
};

function quiz(
  embeddableQuestionId: number,
  overrides: Partial<LMSClassicQuiz> = {},
): LMSClassicQuiz {
  return {
    quizId: 55,
    title: 'Essay Quiz',
    assignmentId: 900,
    postManually: true,
    speedGraderUrl: 'https://canvas.test/speed_grader?assignment_id=900',
    blockingReason: null,
    essayQuestions: [
      {
        id: 101,
        position: 1,
        text: 'Explain the idea.',
        points: 5,
        mapping: {
          status: 'detected',
          lookupUuid: '11111111-1111-4111-8111-111111111111',
          embeddableQuestionId,
        },
      },
    ],
    ...overrides,
  };
}

function runData(
  courseId: number,
  userId: number,
  overrides: Partial<AutograderRunModel> = {},
): Partial<AutograderRunModel> {
  return {
    courseId,
    canvasQuizId: 55,
    assignmentId: 900,
    quizTitle: 'Essay Quiz',
    status: AutograderRunStatus.Running,
    gradingMode: AUTOGRADER_GRADING_MODE,
    instruction: FINAL_GRADING_INSTRUCTION,
    speedGraderUrl: 'https://canvas.test/speed_grader?assignment_id=900',
    createdByUserId: userId,
    regradeSubmissions: false,
    includePostedGrades: false,
    writeToCanvas: true,
    questionSnapshots: [],
    error: null,
    completedAt: null,
    ...overrides,
  };
}

function createRun(
  courseId: number,
  userId: number,
  overrides: Partial<AutograderRunModel> = {},
): Promise<AutograderRunModel> {
  const repository = AutograderRunModel.getRepository();
  return repository.save(
    repository.create(runData(courseId, userId, overrides)),
  );
}

describe('Autograder endpoints', () => {
  const getClassicQuizCatalog = jest.fn<
    Promise<LMSClassicQuizCatalogResult>,
    [number?]
  >();
  const getClassicAttemptSnapshots = jest.fn();
  const { supertest, getTestModule } = setupIntegrationTest(
    LtiModule,
    (builder) =>
      builder.overrideProvider(LMSIntegrationService).useValue({
        getAdapter: jest.fn().mockResolvedValue({
          getClassicQuizCatalog,
          getClassicAttemptSnapshots,
        }),
      }),
  );
  let queue: Queue;

  beforeAll(() => {
    queue = getTestModule().get<Queue>(getQueueToken(AUTOGRADER_QUEUE_NAME));
    jest.spyOn(queue, 'add').mockResolvedValue({} as never);
  });

  beforeEach(() => {
    jest.mocked(queue.add).mockClear();
    getClassicQuizCatalog.mockReset();
    getClassicAttemptSnapshots.mockReset();
  });

  const setupCourseMember = async (role: Role) => {
    const user = await UserFactory.create();
    const course = await CourseFactory.create();
    await UserCourseFactory.create({ user, course, role });
    // Feedback comparison resolves Canvas emails inside the course's
    // organization, so every course member needs both links.
    const organization = await OrganizationFactory.create();
    await OrganizationCourseFactory.create({ organization, course });
    await OrganizationUserFactory.create({
      organization,
      organizationUser: user,
    });
    return { user, course, organization };
  };

  it('does not expose the autograder to students', async () => {
    const { user, course } = await setupCourseMember(Role.STUDENT);

    await supertest({ userId: user.id })
      .get(`/lti/embeddable/autograder/${course.id}/quizzes`)
      .expect(403);
    expect(getClassicQuizCatalog).not.toHaveBeenCalled();
  });

  it('lists a practice quiz with a blocking reason', async () => {
    const { user, course } = await setupCourseMember(Role.PROFESSOR);
    const reason =
      'This is a practice quiz (a Classic quiz with no graded assignment), so it does not produce a graded submission and cannot be autograded.';
    getClassicQuizCatalog.mockResolvedValue({
      status: LMSApiResponseStatus.Success,
      quizzes: [
        quiz(0, {
          assignmentId: null,
          speedGraderUrl: null,
          postManually: false,
          blockingReason: reason,
          essayQuestions: [],
        }),
      ],
    });

    const response = await supertest({ userId: user.id })
      .get(`/lti/embeddable/autograder/${course.id}/quizzes`)
      .expect(200);

    expect(response.body).toEqual([
      expect.objectContaining({
        canvasQuizId: 55,
        assignmentId: null,
        blockingReason: reason,
      }),
    ]);
  });

  it('starts, lists, and reports an autograder run', async () => {
    const { user, course } = await setupCourseMember(Role.PROFESSOR);
    const question = await EmbeddableQuestionModel.create({
      courseId: course.id,
      title: 'Essay question',
      questionText: 'Explain the idea.',
      gradingSettings,
    }).save();
    getClassicQuizCatalog.mockResolvedValue({
      status: LMSApiResponseStatus.Success,
      quizzes: [quiz(question.id)],
    });

    const started = await supertest({ userId: user.id })
      .post(`/lti/embeddable/autograder/${course.id}/runs`)
      .send({ canvasQuizId: 55, regradeSubmissions: true, writeToCanvas: true })
      .expect(201);

    expect(started.body).toMatchObject({
      canvasQuizId: 55,
      regradeSubmissions: true,
      includePostedGrades: false,
      resumed: false,
      status: AutograderRunStatus.Running,
    });
    expect(queue.add).toHaveBeenCalledTimes(1);

    const runs = await supertest({ userId: user.id })
      .get(`/lti/embeddable/autograder/${course.id}/runs`)
      .expect(200);
    expect(runs.body).toHaveLength(1);
    // The polled summary must stay small; frozen question snapshots are internal.
    expect(runs.body[0]).not.toHaveProperty('questions');

    const report = await supertest({ userId: user.id })
      .get(
        `/lti/embeddable/autograder/${course.id}/runs/${started.body.id}/report`,
      )
      .expect(200);
    expect(report.body.run.id).toBe(started.body.id);
    expect(report.body.run).not.toHaveProperty('questions');
    expect(report.body.errors).toEqual([]);
    expect(report.body.flags).toEqual([]);
  });

  it('cancels a running run and is idempotent', async () => {
    const { user, course } = await setupCourseMember(Role.PROFESSOR);
    const run = await createRun(course.id, user.id);

    const cancelled = await supertest({ userId: user.id })
      .post(`/lti/embeddable/autograder/${course.id}/runs/${run.id}/cancel`)
      .expect(201);
    expect(cancelled.body).toMatchObject({
      id: run.id,
      status: AutograderRunStatus.Cancelled,
      completedAt: expect.any(String),
    });

    const again = await supertest({ userId: user.id })
      .post(`/lti/embeddable/autograder/${course.id}/runs/${run.id}/cancel`)
      .expect(201);
    expect(again.body.status).toBe(AutograderRunStatus.Cancelled);

    const runs = await supertest({ userId: user.id })
      .get(`/lti/embeddable/autograder/${course.id}/runs`)
      .expect(200);
    expect(runs.body[0]).toMatchObject({
      id: run.id,
      status: AutograderRunStatus.Cancelled,
    });
  });

  it('does not let a student cancel a run', async () => {
    const { user, course } = await setupCourseMember(Role.STUDENT);
    const run = await createRun(course.id, 1);

    await supertest({ userId: user.id })
      .post(`/lti/embeddable/autograder/${course.id}/runs/${run.id}/cancel`)
      .expect(403);
    expect((await AutograderRunModel.findOneBy({ id: run.id }))?.status).toBe(
      AutograderRunStatus.Running,
    );
  });

  it('rejects includePostedGrades without regradeSubmissions', async () => {
    const { user, course } = await setupCourseMember(Role.PROFESSOR);

    await supertest({ userId: user.id })
      .post(`/lti/embeddable/autograder/${course.id}/runs`)
      .send({
        canvasQuizId: 55,
        includePostedGrades: true,
        writeToCanvas: true,
      })
      .expect(400);
    expect(queue.add).not.toHaveBeenCalled();
  });

  it('reports per-question errors and human-review flags', async () => {
    const { user, course } = await setupCourseMember(Role.PROFESSOR);
    const run = await AutograderRunModel.create({
      courseId: course.id,
      canvasQuizId: 55,
      assignmentId: 900,
      quizTitle: 'Essay Quiz',
      status: AutograderRunStatus.Completed,
      gradingMode: AUTOGRADER_GRADING_MODE,
      instruction: FINAL_GRADING_INSTRUCTION,
      speedGraderUrl: 'https://canvas.test/speed_grader?assignment_id=900',
      createdByUserId: user.id,
      regradeSubmissions: false,
      includePostedGrades: false,
      questionSnapshots: [],
      error: null,
      completedAt: new Date(),
    }).save();
    await AutograderAttemptModel.create({
      runId: run.id,
      quizSubmissionId: 500,
      canvasUserId: 42,
      canvasUserName: 'Canvas Student',
      canvasUserEmail: 'canvas.student@example.com',
      attemptNumber: 1,
      status: AutograderAttemptStatus.Error,
      readable: true,
      error: null,
      questions: [
        {
          canvasQuestionId: 101,
          position: 1,
          embeddableQuestionId: 11,
          maxScore: 5,
          answer: 'An answer.',
          gradingSnapshot: {
            questionText: 'Explain the idea.',
            gradingSettings,
            gradingMode: 'final',
            instruction: FINAL_GRADING_INSTRUCTION,
          },
          status: AutograderQuestionStatus.Error,
          score: null,
          comment: null,
          model: null,
          reasons: [],
          humanReviewReason: null,
          error: 'Grading failed for this question.',
        },
        {
          canvasQuestionId: 102,
          position: 2,
          embeddableQuestionId: 12,
          maxScore: 5,
          answer: 'Another answer.',
          gradingSnapshot: {
            questionText: 'Explain the second idea.',
            gradingSettings,
            gradingMode: 'final',
            instruction: FINAL_GRADING_INSTRUCTION,
          },
          status: AutograderQuestionStatus.Written,
          score: 4,
          comment: 'Good answer.',
          model: 'test-model',
          reasons: ['accurate'],
          humanReviewReason: 'Needs a human check.',
          error: null,
        },
      ],
    }).save();

    const response = await supertest({ userId: user.id })
      .get(`/lti/embeddable/autograder/${course.id}/runs/${run.id}/report`)
      .expect(200);

    expect(response.body.errors).toEqual([
      expect.objectContaining({
        source: 'question',
        position: 1,
        error: 'Grading failed for this question.',
      }),
    ]);
    expect(response.body.flags).toEqual([
      expect.objectContaining({
        position: 2,
        reason: 'Needs a human check.',
        studentName: 'Canvas Student',
      }),
    ]);
    expect(response.body.run.counts).toMatchObject({
      attempts: 1,
      questions: 2,
      written: 1,
      errors: 1,
      flagged: 1,
    });
  });

  it('uses the latest feedback and matches students by their Canvas LTI email', async () => {
    const { user, course, organization } = await setupCourseMember(
      Role.PROFESSOR,
    );
    const student = await UserFactory.create({
      email: 'helpme.student@example.com',
    });
    await OrganizationUserFactory.create({
      organization,
      organizationUser: student,
    });
    await UserLtiIdentityFactory.create({
      user: student,
      issuer: 'https://canvas.example.edu',
      ltiUserId: 'canvas-sub-1',
      ltiEmail: 'canvas.student@example.com',
    });
    const question = await EmbeddableQuestionModel.create({
      courseId: course.id,
      title: 'Essay question',
      questionText: 'Explain the idea.',
      gradingSettings,
    }).save();
    const run = await createRun(course.id, user.id, {
      status: AutograderRunStatus.Completed,
      completedAt: new Date(),
    });
    await AutograderAttemptModel.create({
      runId: run.id,
      quizSubmissionId: 701,
      canvasUserId: 43,
      canvasUserName: 'Canvas Student',
      canvasUserEmail: 'canvas.student@example.com',
      attemptNumber: 1,
      canvasSubmittedAt: new Date('2026-01-03T12:00:00.000Z'),
      status: AutograderAttemptStatus.Prefilled,
      readable: true,
      error: null,
      questions: [
        {
          canvasQuestionId: 102,
          position: 1,
          embeddableQuestionId: question.id,
          maxScore: 5,
          answer: 'The Canvas answer.',
          gradingSnapshot: {
            questionText: question.questionText,
            gradingSettings,
            gradingMode: 'final',
            instruction: FINAL_GRADING_INSTRUCTION,
          },
          status: AutograderQuestionStatus.Written,
          score: 3,
          comment: 'The autograder comment.',
          model: 'test-model',
          reasons: ['accurate'],
          humanReviewReason: null,
          error: null,
        },
      ],
    }).save();
    await EmbeddableQuestionFeedbackModel.create({
      courseId: course.id,
      questionId: question.id,
      userId: student.id,
      submission: 'Older feedback answer.',
      aiFeedback: 'Older feedback comment.',
      aiGrade: 3,
      appliedRequirements: [],
      aiModel: 'test-model',
      maxScore: 5,
      gradingSnapshot: {
        questionText: question.questionText,
        gradingSettings,
      },
      reasons: ['older'],
      humanReviewReason: null,
      createdAt: new Date('2026-01-01T12:00:00.000Z'),
    }).save();
    await EmbeddableQuestionFeedbackModel.create({
      courseId: course.id,
      questionId: question.id,
      userId: student.id,
      submission: 'Latest feedback answer.',
      aiFeedback: 'Latest feedback comment.',
      aiGrade: 1,
      appliedRequirements: [],
      aiModel: 'test-model',
      maxScore: 5,
      gradingSnapshot: {
        questionText: question.questionText,
        gradingSettings,
      },
      reasons: ['latest'],
      humanReviewReason: null,
      createdAt: new Date('2026-01-02T12:00:00.000Z'),
    }).save();

    const response = await supertest({ userId: user.id })
      .get(`/lti/embeddable/autograder/${course.id}/runs/${run.id}/report`)
      .expect(200);

    expect(response.body.feedbackCoverage).toMatchObject({
      compared: 1,
      matches: 0,
      mismatches: 1,
      matchedStudents: 1,
      studentsWithFeedback: 1,
      studentsUsedFeedbackBeforeSubmission: 1,
    });
    expect(response.body.feedbackOutcomePoints).toEqual([
      expect.objectContaining({
        studentName: 'Canvas Student',
        feedbackUses: 2,
        questionCount: 1,
        scorePercent: 60,
      }),
    ]);
    expect(response.body.feedbackOutcomeComparison).toEqual({
      usedFeedback: { students: 1, averageScorePercent: 60 },
      noFeedback: { students: 0, averageScorePercent: null },
    });
    expect(response.body.feedbackComparisons).toEqual([
      expect.objectContaining({
        feedbackScore: 1,
        feedbackSubmission: 'Latest feedback answer.',
        feedbackComment: 'Latest feedback comment.',
      }),
    ]);
  });

  it('compares grades with the latest feedback from the course organization', async () => {
    const { user, course, organization } = await setupCourseMember(
      Role.PROFESSOR,
    );
    // Another tenant can have an account with the same email because emails are
    // not globally unique. It must never be used for this course's comparison.
    const otherOrganization = await OrganizationFactory.create();
    const otherTenantStudent = await UserFactory.create({
      email: 'canvas.student@example.com',
    });
    await OrganizationUserFactory.create({
      organization: otherOrganization,
      organizationUser: otherTenantStudent,
    });
    const student = await UserFactory.create({
      email: 'canvas.student@example.com',
    });
    await OrganizationUserFactory.create({
      organization,
      organizationUser: student,
    });
    const question = await EmbeddableQuestionModel.create({
      courseId: course.id,
      title: 'Essay question',
      questionText: 'Explain the idea.',
      gradingSettings,
    }).save();
    const run = await createRun(course.id, user.id, {
      status: AutograderRunStatus.Completed,
      completedAt: new Date(),
    });
    await AutograderAttemptModel.create({
      runId: run.id,
      quizSubmissionId: 700,
      canvasUserId: 42,
      canvasUserName: 'Canvas Student',
      canvasUserEmail: 'canvas.student@example.com',
      attemptNumber: 1,
      canvasSubmittedAt: new Date('2026-01-03T12:00:00.000Z'),
      status: AutograderAttemptStatus.Prefilled,
      readable: true,
      error: null,
      questions: [
        {
          canvasQuestionId: 101,
          position: 1,
          embeddableQuestionId: question.id,
          maxScore: 5,
          answer: 'The Canvas answer.',
          gradingSnapshot: {
            questionText: question.questionText,
            gradingSettings,
            gradingMode: 'final',
            instruction: FINAL_GRADING_INSTRUCTION,
          },
          status: AutograderQuestionStatus.Written,
          score: 3,
          comment: 'The autograder comment.',
          model: 'test-model',
          reasons: ['accurate'],
          humanReviewReason: null,
          error: null,
        },
      ],
    }).save();
    await EmbeddableQuestionFeedbackModel.create({
      courseId: course.id,
      questionId: question.id,
      userId: student.id,
      submission: 'The embeddable answer.',
      aiFeedback: 'The feedback comment.',
      aiGrade: 2,
      appliedRequirements: ['Cited a source.'],
      aiModel: 'test-model',
      maxScore: 5,
      gradingSnapshot: {
        questionText: question.questionText,
        gradingSettings,
      },
      reasons: ['specific'],
      humanReviewReason: null,
      createdAt: new Date('2026-01-02T12:00:00.000Z'),
    }).save();
    // If the lookup were global, the lower-id tenant above would win and these
    // assertions would see the wrong submission and score.
    await EmbeddableQuestionFeedbackModel.create({
      courseId: course.id,
      questionId: question.id,
      userId: otherTenantStudent.id,
      submission: 'Wrong tenant answer.',
      aiFeedback: 'Wrong tenant comment.',
      aiGrade: 4,
      appliedRequirements: [],
      aiModel: 'test-model',
      maxScore: 5,
      gradingSnapshot: {
        questionText: question.questionText,
        gradingSettings,
      },
      reasons: ['wrong tenant'],
      humanReviewReason: null,
      createdAt: new Date('2026-01-02T12:00:00.000Z'),
    }).save();

    const response = await supertest({ userId: user.id })
      .get(`/lti/embeddable/autograder/${course.id}/runs/${run.id}/report`)
      .expect(200);

    expect(response.body.feedbackCoverage).toEqual({
      compared: 1,
      matches: 0,
      mismatches: 1,
      missingFeedback: 0,
      unmatchedQuestions: 0,
      studentsInRun: 1,
      matchedStudents: 1,
      studentsWithFeedback: 1,
      studentsWithoutFeedback: 0,
      studentsUsedFeedbackBeforeSubmission: 1,
    });
    expect(response.body.feedbackComparisons).toEqual([
      expect.objectContaining({
        studentName: 'Canvas Student',
        studentEmail: 'canvas.student@example.com',
        autograderScore: 3,
        feedbackScore: 2,
        studentAnswer: 'The Canvas answer.',
        feedbackSubmission: 'The embeddable answer.',
        feedbackComment: 'The feedback comment.\n\nCited a source.',
      }),
    ]);
  });

  it('previews existing grades before a run starts', async () => {
    const { user, course } = await setupCourseMember(Role.PROFESSOR);
    const question = await EmbeddableQuestionModel.create({
      courseId: course.id,
      title: 'Essay question',
      questionText: 'Explain the idea.',
      gradingSettings,
    }).save();
    getClassicQuizCatalog.mockResolvedValue({
      status: LMSApiResponseStatus.Success,
      quizzes: [quiz(question.id)],
    });
    const attempt = (overrides: Record<string, unknown>) => ({
      quizSubmissionId: 700,
      userId: 42,
      user: { name: 'Canvas Student', email: 'canvas@example.com' },
      attempt: 1,
      submittedAt: '2026-01-01T12:00:00.000Z',
      postedAt: null,
      excused: false,
      readable: true,
      answers: [],
      ...overrides,
    });
    getClassicAttemptSnapshots.mockResolvedValue({
      status: LMSApiResponseStatus.Success,
      snapshot: {
        quizId: 55,
        attempts: [
          attempt({
            quizSubmissionId: 700,
            userId: 42,
            answers: [
              {
                questionId: 101,
                text: 'First answer.',
                points: 2,
                comment: 'Existing comment',
              },
            ],
          }),
          attempt({
            quizSubmissionId: 701,
            userId: 43,
            answers: [
              {
                questionId: 101,
                text: 'Second answer.',
                points: null,
                comment: null,
              },
            ],
          }),
          attempt({ quizSubmissionId: 702, userId: 44, excused: true }),
        ],
      },
    });

    const response = await supertest({ userId: user.id })
      .post(`/lti/embeddable/autograder/${course.id}/runs/preview`)
      .send({ canvasQuizId: 55 })
      .expect(201);

    expect(response.body).toMatchObject({
      attempts: 2,
      students: 2,
      questionsPerAttempt: 1,
      existingGrades: 1,
      existingComments: 1,
      gradesToWrite: 1,
      unreadableAttempts: 0,
    });
  });

  it('exports finalized grades with the latest attempt marked', async () => {
    const { user, course } = await setupCourseMember(Role.PROFESSOR);
    const run = await createRun(course.id, user.id, {
      status: AutograderRunStatus.Completed,
      completedAt: new Date(),
      writeToCanvas: false,
    });
    const attempt = (attemptNumber: number, score: number) =>
      AutograderAttemptModel.create({
        runId: run.id,
        quizSubmissionId: 700,
        canvasUserId: 42,
        canvasUserName: 'Canvas Student',
        canvasUserEmail: 'canvas@example.com',
        attemptNumber,
        canvasSubmittedAt: new Date('2026-01-03T12:00:00.000Z'),
        status: AutograderAttemptStatus.Prefilled,
        readable: true,
        error: null,
        questions: [
          {
            canvasQuestionId: 101,
            position: 1,
            embeddableQuestionId: 11,
            maxScore: 5,
            answer: 'The Canvas answer.',
            gradingSnapshot: {
              questionText: 'Explain the idea.',
              gradingSettings,
              gradingMode: 'final',
              instruction: FINAL_GRADING_INSTRUCTION,
            },
            status: AutograderQuestionStatus.Written,
            score,
            comment: 'The autograder comment.',
            model: 'test-model',
            reasons: [],
            humanReviewReason: null,
            error: null,
          },
        ],
      }).save();
    await attempt(1, 3);
    await attempt(2, 4);

    const response = await supertest({ userId: user.id })
      .get(`/lti/embeddable/autograder/${course.id}/runs/${run.id}/grades`)
      .expect(200);

    expect(response.body).toHaveLength(2);
    expect(response.body[0]).toMatchObject({
      attemptNumber: 1,
      isLatestAttempt: false,
      score: 3,
      maxScore: 5,
    });
    expect(response.body[1]).toMatchObject({
      attemptNumber: 2,
      isLatestAttempt: true,
      score: 4,
    });
  });
});
