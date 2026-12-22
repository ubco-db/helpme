import {
  aggregateReasonSentences,
  buildQuestionUsageInsight,
  buildUsageInsights,
  clusterReasonEmbeddings,
  formatDateInTimeZone,
  normalizeReason,
  splitReasonSentences,
  type EmbeddedReasonSentence,
  type UsageFeedbackRow,
} from './embeddable-question-usage.logic';

function row(
  id: number,
  userId: number,
  aiGrade: number,
  createdAt: string,
  overrides: Partial<UsageFeedbackRow> = {},
): UsageFeedbackRow {
  return {
    id,
    questionId: 1,
    userId,
    createdAt: new Date(createdAt),
    aiGrade,
    maxScore: 5,
    reasons: [],
    ...overrides,
  };
}

const question = {
  id: 1,
  title: 'Self assessment',
  questionText: 'What did you learn?',
  maxScore: 5,
};

describe('embeddable question usage logic', () => {
  it('computes distributions and carries stopped students forward by use', () => {
    const insight = buildQuestionUsageInsight(
      question,
      [
        row(1, 10, 1, '2026-01-01T12:00:00.000Z'),
        row(2, 10, 3, '2026-01-02T12:00:00.000Z'),
        row(3, 10, 5, '2026-01-03T12:00:00.000Z'),
        row(4, 11, 2, '2026-01-01T13:00:00.000Z'),
        row(5, 12, 4, '2026-01-01T14:00:00.000Z'),
        row(6, 12, 5, '2026-01-03T14:00:00.000Z'),
      ],
      { excludeAfterFullMarks: true, timeZone: 'UTC' },
    );

    expect(insight.totalUses).toBe(6);
    expect(insight.uniqueStudents).toBe(3);
    // Mean of each student's final grade: 5, 2, and 5.
    expect(insight.averageScore).toBeCloseTo(4);
    expect(insight.usageDistribution).toEqual([
      { uses: 1, students: 1 },
      { uses: 2, students: 1 },
      { uses: 3, students: 1 },
    ]);
    expect(insight.averageImprovement).toBe(2.5);
    expect(insight.studentsWithMultipleAttempts).toBe(2);
    expect(insight.improvementDistribution).toEqual([
      { delta: 1, students: 1 },
      { delta: 4, students: 1 },
    ]);
    expect(insight.averageScoreByAttempt).toEqual([
      {
        attempt: 1,
        averageScore: 7 / 3,
        minScore: 1,
        maxScore: 4,
        students: 3,
      },
      {
        attempt: 2,
        averageScore: 10 / 3,
        minScore: 2,
        maxScore: 5,
        students: 2,
      },
      {
        attempt: 3,
        averageScore: 4,
        minScore: 2,
        maxScore: 5,
        students: 1,
      },
    ]);
    expect(insight.usageByDay).toEqual([
      { date: '2026-01-01', uses: 3, students: 3 },
      { date: '2026-01-02', uses: 1, students: 1 },
      { date: '2026-01-03', uses: 2, students: 2 },
    ]);
  });

  it('omits use counts that have no students', () => {
    const insight = buildQuestionUsageInsight(
      question,
      [
        row(1, 10, 1, '2026-01-01T12:00:00.000Z'),
        row(2, 11, 2, '2026-01-01T13:00:00.000Z'),
        row(3, 11, 2, '2026-01-02T13:00:00.000Z'),
        row(4, 11, 2, '2026-01-03T13:00:00.000Z'),
        row(5, 11, 2, '2026-01-04T13:00:00.000Z'),
        row(6, 11, 2, '2026-01-05T13:00:00.000Z'),
      ],
      { excludeAfterFullMarks: true, timeZone: 'UTC' },
    );

    expect(insight.usageDistribution).toEqual([
      { uses: 1, students: 1 },
      { uses: 5, students: 1 },
    ]);
  });

  it('drops uses after full marks without dropping students who stopped', () => {
    const rows = [
      // Reaches full marks immediately, then keeps adjusting.
      row(1, 10, 5, '2026-01-01T12:00:00.000Z'),
      row(2, 10, 2, '2026-01-02T12:00:00.000Z'),
      row(3, 10, 4, '2026-01-03T12:00:00.000Z'),
      // Reaches full marks on the second use.
      row(4, 11, 2, '2026-01-01T13:00:00.000Z'),
      row(5, 11, 5, '2026-01-02T13:00:00.000Z'),
      // Never reaches full marks.
      row(6, 12, 1, '2026-01-01T14:00:00.000Z'),
    ];

    const excluded = buildQuestionUsageInsight(question, rows, {
      excludeAfterFullMarks: true,
      timeZone: 'UTC',
    });
    expect(excluded.averageScoreByAttempt).toEqual([
      // Everyone submits the first use.
      {
        attempt: 1,
        averageScore: 8 / 3,
        minScore: 1,
        maxScore: 5,
        students: 3,
      },
      // Student 10 stopped after full marks; student 11 is still trying.
      {
        attempt: 2,
        averageScore: 11 / 3,
        minScore: 1,
        maxScore: 5,
        students: 1,
      },
      // Nobody is still trying, but their last grades carry forward.
      {
        attempt: 3,
        averageScore: 11 / 3,
        minScore: 1,
        maxScore: 5,
        students: 0,
      },
    ]);
    // Final grades are 4, 5, and 1.
    expect(excluded.averageScore).toBeCloseTo(10 / 3);

    const included = buildQuestionUsageInsight(question, rows, {
      excludeAfterFullMarks: false,
      timeZone: 'UTC',
    });
    expect(included.averageScoreByAttempt).toEqual([
      {
        attempt: 1,
        averageScore: 8 / 3,
        minScore: 1,
        maxScore: 5,
        students: 3,
      },
      {
        attempt: 2,
        averageScore: 8 / 3,
        minScore: 1,
        maxScore: 5,
        students: 2,
      },
      {
        attempt: 3,
        averageScore: 10 / 3,
        minScore: 1,
        maxScore: 5,
        students: 1,
      },
    ]);
  });

  it('splits multi-sentence reasons and normalizes punctuation and case', () => {
    expect(splitReasonSentences('First point. Second point!\nThird?')).toEqual([
      'First point.',
      'Second point!',
      'Third?',
    ]);
    expect(normalizeReason('The Answer, was SPECIFIC!')).toBe(
      'the answer was specific',
    );
  });

  it('buckets a timestamp in the requested timezone', () => {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Vancouver',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    expect(
      formatDateInTimeZone(new Date('2026-01-02T03:00:00.000Z'), formatter),
    ).toBe('2026-01-01');
  });

  it('buckets usage into local hours and fills idle hours', () => {
    const insight = buildQuestionUsageInsight(
      question,
      [
        row(1, 10, 1, '2026-01-01T23:10:00.000Z'),
        row(2, 11, 1, '2026-01-02T02:05:00.000Z'),
      ],
      { excludeAfterFullMarks: true, timeZone: 'UTC' },
    );

    expect(insight.usageByHour).toEqual([
      {
        timestamp: Date.UTC(2026, 0, 1, 23),
        label: 'Jan 1, 11 PM',
        date: '2026-01-01',
        hour: 23,
        uses: 1,
        students: 1,
      },
      {
        timestamp: Date.UTC(2026, 0, 2, 0),
        label: 'Jan 2, 12 AM',
        date: '2026-01-02',
        hour: 0,
        uses: 0,
        students: 0,
      },
      {
        timestamp: Date.UTC(2026, 0, 2, 1),
        label: 'Jan 2, 1 AM',
        date: '2026-01-02',
        hour: 1,
        uses: 0,
        students: 0,
      },
      {
        timestamp: Date.UTC(2026, 0, 2, 2),
        label: 'Jan 2, 2 AM',
        date: '2026-01-02',
        hour: 2,
        uses: 1,
        students: 1,
      },
    ]);
  });

  it('uses the course timezone for hourly buckets', () => {
    const insight = buildQuestionUsageInsight(
      question,
      [
        row(1, 10, 1, '2026-01-02T03:00:00.000Z'),
        row(2, 11, 1, '2026-01-02T03:45:00.000Z'),
        row(3, 12, 1, '2026-01-02T03:55:00.000Z'),
      ],
      { excludeAfterFullMarks: true, timeZone: 'America/Vancouver' },
    );

    // 03:00 UTC is 19:00 on the previous day in Vancouver; all three fall in
    // the same local hour bucket.
    expect(insight.usageByHour).toHaveLength(1);
    expect(insight.usageByHour[0]).toMatchObject({
      date: '2026-01-01',
      hour: 19,
      label: 'Jan 1, 7 PM',
      uses: 3,
      students: 3,
    });
  });

  it('aggregates reason sentences with counts and score sums', () => {
    const aggregates = aggregateReasonSentences([
      row(1, 10, 2, '2026-01-01T12:00:00.000Z', {
        reasons: ['The answer was specific.', 'It cited a source.'],
      }),
      row(2, 11, 4, '2026-01-02T12:00:00.000Z', {
        reasons: ['the ANSWER was specific!'],
      }),
    ]);

    expect(aggregates).toEqual(
      expect.arrayContaining([
        {
          normalized: 'the answer was specific',
          reason: 'The answer was specific.',
          count: 2,
          scoreSum: 6,
        },
        {
          normalized: 'it cited a source',
          reason: 'It cited a source.',
          count: 1,
          scoreSum: 2,
        },
      ]),
    );
  });

  it('clusters reasons by embedding similarity and keeps counts and grades', () => {
    const item = (
      reason: string,
      count: number,
      scoreSum: number,
      embedding: number[],
    ): EmbeddedReasonSentence => ({
      normalized: normalizeReason(reason),
      reason,
      count,
      scoreSum,
      embedding,
    });

    const clusters = clusterReasonEmbeddings([
      item('The answer was specific.', 3, 3, [1, 0]),
      item('The response was detailed.', 2, 4, [0.99, 0.01]),
      item('The writing was clear.', 4, 8, [0, 1]),
    ]);

    expect(clusters).toHaveLength(2);
    // The first group has the highest total count even though its label is the
    // highest individual reason in that group.
    expect(clusters[0]).toMatchObject({
      label: 'The answer was specific.',
      count: 5,
      averageScore: 7 / 5,
      reasons: ['The answer was specific.', 'The response was detailed.'],
    });
    expect(clusters[1]).toMatchObject({
      label: 'The writing was clear.',
      count: 4,
      averageScore: 2,
    });
  });

  it('respects the similarity threshold and cluster cap', () => {
    const item = (
      reason: string,
      embedding: number[],
    ): EmbeddedReasonSentence => ({
      normalized: normalizeReason(reason),
      reason,
      count: 1,
      scoreSum: 1,
      embedding,
    });
    const items = [
      item('Reason A.', [1, 0]),
      item('Reason B.', [0.99, 0.01]),
      item('Reason C.', [0, 1]),
    ];

    // At threshold 1 the near-duplicate does not merge, so every reason is its
    // own cluster.
    expect(
      clusterReasonEmbeddings(items, { similarityThreshold: 1 }),
    ).toHaveLength(3);

    // With a single-cluster cap, even dissimilar reasons fold into the closest
    // existing cluster so occurrence counts stay complete.
    const capped = clusterReasonEmbeddings(items, { maxClusters: 1 });
    expect(capped).toHaveLength(1);
    expect(capped[0]).toMatchObject({ count: 3, averageScore: 1 });
  });

  it('returns a summary for a course with no usage', () => {
    const insights = buildUsageInsights([question], [], {
      excludeAfterFullMarks: true,
      timeZone: 'UTC',
    });

    expect(insights.totalUsage).toBe(0);
    expect(insights.studentsWithUsage).toBe(0);
    expect(insights.questions[0]).toMatchObject({
      totalUses: 0,
      uniqueStudents: 0,
      averageScore: null,
      averageImprovement: null,
      studentsWithMultipleAttempts: 0,
      usageDistribution: [],
      averageScoreByAttempt: [],
      usageByDay: [],
      usageByHour: [],
      improvementDistribution: [],
    });
  });
});
