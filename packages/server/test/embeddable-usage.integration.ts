import { Role, type QuestionGradingSettings } from '@koh/common';
import { LtiModule } from '../src/lti/lti.module';
import { setupIntegrationTest } from './util/testUtils';
import {
  CourseFactory,
  UserCourseFactory,
  UserFactory,
} from './util/factories';
import { EmbeddableQuestionModel } from '../src/lti/embeddable-question/embeddable-question.entity';
import { EmbeddableQuestionFeedbackModel } from '../src/lti/embeddable-question/embeddable-question-feedback.entity';
import { ChatbotApiService } from '../src/chatbot/chatbot-api.service';

/**
 * Deterministic embeddings: reasons mentioning "specific" land near each other,
 * reasons mentioning "clear" form a second group, and everything else is a
 * third. Real embeddings are higher-dimensional, but clustering only depends on
 * cosine similarity.
 */
const embedTexts = jest.fn(async (texts: string[]) =>
  texts.map((text) => {
    const normalized = text.toLowerCase();
    if (normalized.includes('specific')) {
      return [1, 0, 0];
    }
    if (normalized.includes('clear')) {
      return [0, 0, 1];
    }
    return [0, 1, 0];
  }),
);

const gradingSettings: QuestionGradingSettings = {
  rubric: 'Award points for an accurate answer.',
  feedbackInstructions: 'Be concise.',
  scoreScale: { max: 5, step: 1 },
  checks: [],
};

describe('Embeddable question usage endpoints', () => {
  const { supertest } = setupIntegrationTest(LtiModule, (builder) =>
    builder.overrideProvider(ChatbotApiService).useValue({ embedTexts }),
  );

  const setupCourse = async () => {
    const professor = await UserFactory.create();
    const student = await UserFactory.create({
      firstName: 'Student',
      lastName: 'One',
      email: 'student.one@example.com',
    });
    const otherStudent = await UserFactory.create({
      firstName: 'Student',
      lastName: 'Two',
      email: 'student.two@example.com',
    });
    const course = await CourseFactory.create();
    await UserCourseFactory.create({
      user: professor,
      course,
      role: Role.PROFESSOR,
    });
    await UserCourseFactory.create({
      user: student,
      course,
      role: Role.STUDENT,
    });
    await UserCourseFactory.create({
      user: otherStudent,
      course,
      role: Role.STUDENT,
    });
    return { professor, student, otherStudent, course };
  };

  const createQuestion = async (courseId: number, title: string) =>
    await EmbeddableQuestionModel.create({
      courseId,
      title,
      questionText: `${title} question text`,
      gradingSettings,
    }).save();

  const createFeedback = async ({
    courseId,
    questionId,
    userId,
    score,
    createdAt,
    reasons = [],
  }: {
    courseId: number;
    questionId: number;
    userId: number;
    score: number;
    createdAt: string;
    reasons?: string[];
  }) =>
    await EmbeddableQuestionFeedbackModel.create({
      courseId,
      questionId,
      userId,
      submission: 'The submission.',
      aiFeedback: 'The feedback.',
      aiGrade: score,
      appliedRequirements: [],
      aiModel: 'test-model',
      maxScore: 5,
      gradingSnapshot: {
        questionText: 'Question text',
        gradingSettings,
      },
      reasons,
      humanReviewReason: null,
      createdAt: new Date(createdAt),
    }).save();

  it('returns per-question usage statistics and respects the full-marks filter', async () => {
    const { professor, student, otherStudent, course } = await setupCourse();
    const usedQuestion = await createQuestion(course.id, 'Used question');
    const unusedQuestion = await createQuestion(course.id, 'Unused question');
    await createFeedback({
      courseId: course.id,
      questionId: usedQuestion.id,
      userId: student.id,
      score: 2,
      createdAt: '2026-01-01T12:00:00.000Z',
      reasons: ['The answer was specific.'],
    });
    await createFeedback({
      courseId: course.id,
      questionId: usedQuestion.id,
      userId: student.id,
      score: 4,
      createdAt: '2026-01-02T12:00:00.000Z',
      reasons: ['The answer was specific.'],
    });
    await createFeedback({
      courseId: course.id,
      questionId: usedQuestion.id,
      userId: student.id,
      score: 5,
      createdAt: '2026-01-03T12:00:00.000Z',
      reasons: ['The answer was specific.'],
    });
    // This use happens after full marks; it should be ignored when the option
    // is enabled.
    await createFeedback({
      courseId: course.id,
      questionId: usedQuestion.id,
      userId: student.id,
      score: 3,
      createdAt: '2026-01-04T12:00:00.000Z',
      reasons: ['The answer was specific.'],
    });
    await createFeedback({
      courseId: course.id,
      questionId: usedQuestion.id,
      userId: otherStudent.id,
      score: 1,
      createdAt: '2026-01-01T13:00:00.000Z',
      reasons: ['The answer was vague.'],
    });

    const excluded = await supertest({ userId: professor.id })
      .get(
        `/lti/embeddable-question/${course.id}/usage/insights?excludeAfterFullMarks=true`,
      )
      .expect(200);

    expect(excluded.body.totalUsage).toBe(5);
    expect(excluded.body.studentsWithUsage).toBe(2);
    const used = excluded.body.questions.find(
      (question: { questionId: number }) =>
        question.questionId === usedQuestion.id,
    );
    expect(used).toMatchObject({
      totalUses: 5,
      uniqueStudents: 2,
      // The student's post-full-marks use is excluded from the attempt series.
      averageScore: 2,
      usageDistribution: [
        { uses: 1, students: 1 },
        { uses: 4, students: 1 },
      ],
      averageScoreByAttempt: [
        { attempt: 1, averageScore: 1.5, students: 2 },
        { attempt: 2, averageScore: 2.5, students: 1 },
        { attempt: 3, averageScore: 3, students: 1 },
        { attempt: 4, averageScore: 3, students: 0 },
      ],
    });
    expect(used).toMatchObject({
      averageImprovement: 1,
      studentsWithMultipleAttempts: 1,
      improvementDistribution: [{ delta: 1, students: 1 }],
    });
    expect(used.usageByHour.length).toBeGreaterThan(0);
    const unused = excluded.body.questions.find(
      (question: { questionId: number }) =>
        question.questionId === unusedQuestion.id,
    );
    expect(unused).toMatchObject({
      totalUses: 0,
      uniqueStudents: 0,
      averageScore: null,
      usageDistribution: [],
      usageByHour: [],
      improvementDistribution: [],
    });

    const included = await supertest({ userId: professor.id })
      .get(
        `/lti/embeddable-question/${course.id}/usage/insights?excludeAfterFullMarks=false`,
      )
      .expect(200);
    const includedUsed = included.body.questions.find(
      (question: { questionId: number }) =>
        question.questionId === usedQuestion.id,
    );
    expect(includedUsed.averageScoreByAttempt).toEqual([
      {
        attempt: 1,
        averageScore: 1.5,
        minScore: 1,
        maxScore: 2,
        students: 2,
      },
      {
        attempt: 2,
        averageScore: 2.5,
        minScore: 1,
        maxScore: 4,
        students: 1,
      },
      {
        attempt: 3,
        averageScore: 3,
        minScore: 1,
        maxScore: 5,
        students: 1,
      },
      {
        attempt: 4,
        averageScore: 2,
        minScore: 1,
        maxScore: 3,
        students: 1,
      },
    ]);
  });

  it('falls back to the feedback max score when a question has no score scale', async () => {
    const { professor, student, course } = await setupCourse();
    // Older question rows can have grading settings that predate scoreScale.
    const legacySettings = {
      rubric: 'Award points for an accurate answer.',
      feedbackInstructions: 'Be concise.',
      checks: [],
    } as unknown as QuestionGradingSettings;
    const question = await EmbeddableQuestionModel.create({
      courseId: course.id,
      title: 'Legacy question',
      questionText: 'An older question.',
      gradingSettings: legacySettings,
    }).save();
    await createFeedback({
      courseId: course.id,
      questionId: question.id,
      userId: student.id,
      score: 3,
      createdAt: '2026-01-01T12:00:00.000Z',
    });

    const response = await supertest({ userId: professor.id })
      .get(`/lti/embeddable-question/${course.id}/usage/insights`)
      .expect(200);
    const insight = response.body.questions.find(
      (row: { questionId: number }) => row.questionId === question.id,
    );

    expect(insight).toMatchObject({ totalUses: 1, maxScore: 5 });
  });

  it('exports usage with or without personal information', async () => {
    const { professor, student, course } = await setupCourse();
    const question = await createQuestion(course.id, 'Export question');
    await createFeedback({
      courseId: course.id,
      questionId: question.id,
      userId: student.id,
      score: 3,
      createdAt: '2026-01-01T12:00:00.000Z',
      reasons: ['Reason one.', 'Reason two.'],
    });

    const personal = await supertest({ userId: professor.id })
      .get(
        `/lti/embeddable-question/${course.id}/usage/export?includePersonalInfo=true`,
      )
      .expect(200);
    expect(personal.body).toHaveLength(1);
    expect(personal.body[0]).toMatchObject({
      questionTitle: 'Export question',
      userId: student.id,
      studentName: 'Student One',
      studentEmail: 'student.one@example.com',
      aiGrade: 3,
      reasons: ['Reason one.', 'Reason two.'],
    });

    const anonymous = await supertest({ userId: professor.id })
      .get(
        `/lti/embeddable-question/${course.id}/usage/export?includePersonalInfo=false`,
      )
      .expect(200);
    expect(anonymous.body).toHaveLength(1);
    expect(anonymous.body[0]).toMatchObject({
      questionTitle: 'Export question',
      userId: student.id,
      studentName: null,
      studentEmail: null,
      aiGrade: 3,
    });
  });

  it('clusters semantically similar reasons and persists embeddings between reads', async () => {
    embedTexts.mockClear();
    const { professor, student, otherStudent, course } = await setupCourse();
    const question = await createQuestion(course.id, 'Cluster question');
    await createFeedback({
      courseId: course.id,
      questionId: question.id,
      userId: student.id,
      score: 2,
      createdAt: '2026-01-01T12:00:00.000Z',
      reasons: ['The answer was specific.'],
    });
    await createFeedback({
      courseId: course.id,
      questionId: question.id,
      userId: otherStudent.id,
      score: 4,
      createdAt: '2026-01-02T12:00:00.000Z',
      // Shares the "specific" theme without sharing exact text, so exact-text
      // grouping would miss it.
      reasons: ['Your answer lacked specificity.'],
    });
    await createFeedback({
      courseId: course.id,
      questionId: question.id,
      userId: student.id,
      score: 4,
      createdAt: '2026-01-03T12:00:00.000Z',
      reasons: ['The writing was clear.'],
    });

    const response = await supertest({ userId: professor.id })
      .get(
        `/lti/embeddable-question/${course.id}/usage/reason-clusters` +
          `?questionId=${question.id}`,
      )
      .expect(200);

    expect(response.body.usedEmbeddings).toBe(true);
    expect(response.body.clusters).toHaveLength(2);
    const specific = response.body.clusters.find(
      (cluster: { label: string }) =>
        cluster.label === 'The answer was specific.',
    );
    expect(specific).toMatchObject({
      count: 2,
      averageScore: 3,
      reasons: ['The answer was specific.', 'Your answer lacked specificity.'],
    });
    expect(response.body.clusters).toEqual(
      expect.arrayContaining([
        {
          label: 'The writing was clear.',
          count: 1,
          averageScore: 4,
          reasons: ['The writing was clear.'],
        },
      ]),
    );
    expect(embedTexts).toHaveBeenCalledTimes(1);
    expect(embedTexts.mock.calls[0][0]).toEqual(
      expect.arrayContaining([
        'The answer was specific.',
        'Your answer lacked specificity.',
        'The writing was clear.',
      ]),
    );

    // A second read uses the embeddings persisted on the feedback rows, so it
    // must not call the embedding model again.
    await supertest({ userId: professor.id })
      .get(
        `/lti/embeddable-question/${course.id}/usage/reason-clusters` +
          `?questionId=${question.id}`,
      )
      .expect(200);
    expect(embedTexts).toHaveBeenCalledTimes(1);
  });

  it('falls back to exact-text groups when embeddings are unavailable', async () => {
    const { professor, student, course } = await setupCourse();
    const question = await createQuestion(course.id, 'Fallback question');
    await createFeedback({
      courseId: course.id,
      questionId: question.id,
      userId: student.id,
      score: 1,
      createdAt: '2026-01-01T12:00:00.000Z',
      reasons: ['The answer was vague.'],
    });
    embedTexts.mockRejectedValueOnce(new Error('embedding service down'));

    const response = await supertest({ userId: professor.id })
      .get(
        `/lti/embeddable-question/${course.id}/usage/reason-clusters` +
          `?questionId=${question.id}`,
      )
      .expect(200);

    expect(response.body.usedEmbeddings).toBe(false);
    expect(response.body.clusters).toEqual([
      {
        label: 'The answer was vague.',
        count: 1,
        averageScore: 1,
        reasons: ['The answer was vague.'],
      },
    ]);
  });

  it('does not expose usage to students', async () => {
    const { student, course } = await setupCourse();

    await supertest({ userId: student.id })
      .get(`/lti/embeddable-question/${course.id}/usage/insights`)
      .expect(403);
    await supertest({ userId: student.id })
      .get(`/lti/embeddable-question/${course.id}/usage/export`)
      .expect(403);
    await supertest({ userId: student.id })
      .get(
        `/lti/embeddable-question/${course.id}/usage/reason-clusters` +
          `?questionId=1`,
      )
      .expect(403);
  });
});
