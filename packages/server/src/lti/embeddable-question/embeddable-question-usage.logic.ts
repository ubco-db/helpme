import type {
  EmbeddableQuestionUsageInsight,
  EmbeddableQuestionUsageInsights,
  ReasonCluster,
} from '@koh/common';

/**
 * Pure aggregation for embeddable-question usage analytics.
 *
 * The service feeds already-fetched feedback rows in here so the calculations
 * (attempt grading, day buckets, reason normalization) can be unit tested
 * without a database or a course timezone lookup.
 */

export interface UsageQuestion {
  id: number;
  title: string;
  questionText: string;
  maxScore: number;
}

export interface UsageFeedbackRow {
  id: number;
  questionId: number;
  userId: number;
  createdAt: Date;
  aiGrade: number;
  maxScore: number;
  reasons: string[];
}

interface BuildUsageInsightsOptions {
  /** Ignore a student's feedback rows after their first full-marks grade. */
  excludeAfterFullMarks: boolean;
  timeZone: string;
}

const MAX_FILLED_DAYS = 120;
/** Keep hourly charts continuous for about a month; beyond that, omit idle hours. */
const MAX_FILLED_HOURS = 24 * 31;
const HOUR_MS = 60 * 60 * 1000;

/** Normalize a reason sentence for grouping: case, punctuation, whitespace. */
export function normalizeReason(reason: string): string {
  return reason
    .toLocaleLowerCase('en')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Reasons often contain several sentences. Splitting them means a repeated
 * explanation still groups even when the model wraps it in different sentences
 * elsewhere in the same string.
 */
export function splitReasonSentences(reason: string): string[] {
  return reason
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function displayReason(reason: string): string {
  return reason === 'blank' ? 'Blank response' : reason;
}

export interface ReasonSentenceAggregate {
  /** Case/punctuation-insensitive form used as the grouping key. */
  normalized: string;
  /** First-seen display text for the sentence. */
  reason: string;
  /** Number of feedback rows that contained this sentence. */
  count: number;
  /** Sum of `aiGrade` across those rows, for average-score reporting. */
  scoreSum: number;
}

/**
 * Group reason sentences by exact normalized text.
 *
 * Exported because semantic clustering needs the same sentence splitting and
 * normalization as the exact-text tables; using a different pipeline would make
 * the two views disagree about what counts as a reason.
 */
export function aggregateReasonSentences(
  rows: UsageFeedbackRow[],
): ReasonSentenceAggregate[] {
  const counts = new Map<string, ReasonSentenceAggregate>();
  for (const row of rows) {
    for (const reason of row.reasons) {
      for (const sentence of splitReasonSentences(reason)) {
        const normalized = normalizeReason(sentence);
        if (normalized.length < 2) {
          continue;
        }
        const existing = counts.get(normalized);
        if (existing) {
          existing.count += 1;
          existing.scoreSum += row.aiGrade;
        } else {
          counts.set(normalized, {
            normalized,
            reason: displayReason(sentence),
            count: 1,
            scoreSum: row.aiGrade,
          });
        }
      }
    }
  }
  return [...counts.values()];
}

function mean(values: number[]): number | null {
  return values.length === 0
    ? null
    : values.reduce((total, value) => total + value, 0) / values.length;
}

function dateFormatter(timeZone: string | undefined) {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  } catch {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
  }
}

function timePartsFormatter(timeZone: string | undefined) {
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  };
  try {
    return new Intl.DateTimeFormat('en-US', {
      ...options,
      timeZone: timeZone || 'UTC',
    });
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      ...options,
      timeZone: 'UTC',
    });
  }
}

function hourInTimeZone(date: Date, formatter: Intl.DateTimeFormat): number {
  const parts = formatter.formatToParts(date);
  const hour = Number(
    parts.find((part) => part.type === 'hour')?.value ?? Number.NaN,
  );
  return Number.isFinite(hour) ? hour : 0;
}

/** `date` is already in the course timezone, so build the label in UTC. */
function formatHourLabel(date: string, hour: number): string {
  const [year, month, day] = date.split('-').map(Number);
  const monthDay = new Date(
    Date.UTC(year, month - 1, day, 12),
  ).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const hourLabel =
    hour === 0
      ? '12 AM'
      : hour < 12
        ? `${hour} AM`
        : hour === 12
          ? '12 PM'
          : `${hour - 12} PM`;
  return `${monthDay}, ${hourLabel}`;
}

/** Format a timestamp as YYYY-MM-DD in the course's timezone. */
export function formatDateInTimeZone(
  date: Date,
  formatter: Intl.DateTimeFormat,
): string {
  const parts = formatter.formatToParts(date);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? '';
  return `${value('year')}-${value('month')}-${value('day')}`;
}

interface HourBucket {
  date: string;
  hour: number;
  uses: number;
  studentIds: Set<number>;
}

function buildUsageByHour(
  rows: UsageFeedbackRow[],
  dateFormatter: Intl.DateTimeFormat,
  timeFormatter: Intl.DateTimeFormat,
) {
  const buckets = new Map<number, HourBucket>();
  for (const row of rows) {
    const timestamp = Math.floor(row.createdAt.getTime() / HOUR_MS) * HOUR_MS;
    const bucket = buckets.get(timestamp) ?? {
      date: formatDateInTimeZone(row.createdAt, dateFormatter),
      hour: hourInTimeZone(row.createdAt, timeFormatter),
      uses: 0,
      studentIds: new Set<number>(),
    };
    bucket.uses += 1;
    bucket.studentIds.add(row.userId);
    buckets.set(timestamp, bucket);
  }
  if (buckets.size === 0) {
    return [];
  }

  const hourPoint = (timestamp: number, bucket: HourBucket) => ({
    timestamp,
    label: formatHourLabel(bucket.date, bucket.hour),
    date: bucket.date,
    hour: bucket.hour,
    uses: bucket.uses,
    students: bucket.studentIds.size,
  });

  const timestamps = [...buckets.keys()].sort((left, right) => left - right);
  const first = timestamps[0];
  const last = timestamps[timestamps.length - 1];
  if ((last - first) / HOUR_MS + 1 > MAX_FILLED_HOURS) {
    return timestamps.flatMap((timestamp) => {
      const bucket = buckets.get(timestamp);
      return bucket ? [hourPoint(timestamp, bucket)] : [];
    });
  }

  const result = [];
  for (let timestamp = first; timestamp <= last; timestamp += HOUR_MS) {
    const existing = buckets.get(timestamp);
    if (existing) {
      result.push(hourPoint(timestamp, existing));
      continue;
    }
    // Idle hour: format the instant so the x-axis stays continuous.
    const date = formatDateInTimeZone(new Date(timestamp), dateFormatter);
    const hour = hourInTimeZone(new Date(timestamp), timeFormatter);
    result.push({
      timestamp,
      label: formatHourLabel(date, hour),
      date,
      hour,
      uses: 0,
      students: 0,
    });
  }
  return result;
}

function buildUsageByDay(
  rows: UsageFeedbackRow[],
  formatter: Intl.DateTimeFormat,
) {
  const days = new Map<string, { uses: number; studentIds: Set<number> }>();
  for (const row of rows) {
    const date = formatDateInTimeZone(row.createdAt, formatter);
    const day = days.get(date) ?? { uses: 0, studentIds: new Set<number>() };
    day.uses += 1;
    day.studentIds.add(row.userId);
    days.set(date, day);
  }

  const presentDates = [...days.keys()].sort();
  if (presentDates.length === 0) {
    return [];
  }

  const start = new Date(`${presentDates[0]}T00:00:00.000Z`);
  const end = new Date(
    `${presentDates[presentDates.length - 1]}T00:00:00.000Z`,
  );
  const dayCount = Math.floor((end.getTime() - start.getTime()) / 86400000) + 1;
  if (dayCount > MAX_FILLED_DAYS) {
    return presentDates.map((date) => ({
      date,
      uses: days.get(date)?.uses ?? 0,
      students: days.get(date)?.studentIds.size ?? 0,
    }));
  }

  const result: { date: string; uses: number; students: number }[] = [];
  for (let offset = 0; offset < dayCount; offset += 1) {
    const date = new Date(start.getTime() + offset * 86400000)
      .toISOString()
      .slice(0, 10);
    result.push({
      date,
      uses: days.get(date)?.uses ?? 0,
      students: days.get(date)?.studentIds.size ?? 0,
    });
  }
  return result;
}

function groupRowsByUser(rows: UsageFeedbackRow[]) {
  const rowsByUser = new Map<number, UsageFeedbackRow[]>();
  for (const row of rows) {
    const userRows = rowsByUser.get(row.userId) ?? [];
    userRows.push(row);
    rowsByUser.set(row.userId, userRows);
  }
  for (const userRows of rowsByUser.values()) {
    userRows.sort(
      (left, right) =>
        left.createdAt.getTime() - right.createdAt.getTime() ||
        left.id - right.id,
    );
  }
  return rowsByUser;
}

function buildAverageScoreByAttempt(
  rowsByUser: Map<number, UsageFeedbackRow[]>,
  excludeAfterFullMarks: boolean,
) {
  const maxUses = Math.max(
    0,
    ...[...rowsByUser.values()].map((userRows) => userRows.length),
  );
  if (maxUses === 0) {
    return [];
  }

  const scoresByUse: number[][] = Array.from({ length: maxUses }, () => []);
  const studentsByUse: number[] = Array.from({ length: maxUses }, () => 0);

  for (const userRows of rowsByUser.values()) {
    const includedRows: UsageFeedbackRow[] = [];
    for (const row of userRows) {
      includedRows.push(row);
      if (excludeAfterFullMarks && isFullMarks(row)) {
        break;
      }
    }

    // Students who stop keep contributing their last grade to later uses. That
    // makes the line answer "when would the class reach full marks?" instead of
    // dropping whenever the students who already succeeded stop submitting.
    const lastScore = includedRows[includedRows.length - 1].aiGrade;
    for (let use = 1; use <= maxUses; use += 1) {
      const row = includedRows[use - 1];
      scoresByUse[use - 1].push(row ? row.aiGrade : lastScore);
      // Bars count only actual submissions, so they show who is still trying.
      if (row) {
        studentsByUse[use - 1] += 1;
      }
    }
  }

  return scoresByUse.map((scores, index) => {
    const sorted = [...scores].sort((left, right) => left - right);
    return {
      attempt: index + 1,
      averageScore:
        sorted.reduce((total, score) => total + score, 0) / sorted.length,
      minScore: sorted[0],
      maxScore: sorted[sorted.length - 1],
      students: studentsByUse[index],
    };
  });
}

function isFullMarks(row: UsageFeedbackRow): boolean {
  return row.maxScore > 0 && row.aiGrade >= row.maxScore - 1e-6;
}

function buildImprovementDistribution(
  rowsByUser: Map<number, UsageFeedbackRow[]>,
) {
  const studentsByDelta = new Map<number, number>();
  let studentsWithMultipleAttempts = 0;
  let deltaSum = 0;
  for (const userRows of rowsByUser.values()) {
    if (userRows.length < 2) {
      continue;
    }
    const first = userRows[0];
    const last = userRows[userRows.length - 1];
    // Grouping on the rounded delta keeps floating-point noise from splitting
    // one grade change into two bars.
    const delta = Math.round((last.aiGrade - first.aiGrade) * 1000) / 1000;
    studentsByDelta.set(delta, (studentsByDelta.get(delta) ?? 0) + 1);
    studentsWithMultipleAttempts += 1;
    deltaSum += delta;
  }

  return {
    averageImprovement:
      studentsWithMultipleAttempts === 0
        ? null
        : deltaSum / studentsWithMultipleAttempts,
    studentsWithMultipleAttempts,
    improvementDistribution: [...studentsByDelta.entries()]
      .sort(([left], [right]) => left - right)
      .map(([delta, students]) => ({ delta, students })),
  };
}

function buildUsageDistribution(rows: UsageFeedbackRow[]) {
  const usesByUser = new Map<number, number>();
  for (const row of rows) {
    usesByUser.set(row.userId, (usesByUser.get(row.userId) ?? 0) + 1);
  }
  const studentsByUses = new Map<number, number>();
  for (const uses of usesByUser.values()) {
    studentsByUses.set(uses, (studentsByUses.get(uses) ?? 0) + 1);
  }
  // Only emit counts that actually occurred. Filling every integer up to a
  // single high-use student would make the chart's axis unreadable; omitted
  // counts implicitly have zero students.
  return [...studentsByUses.entries()]
    .sort(([left], [right]) => left - right)
    .map(([uses, students]) => ({ uses, students }));
}

export function buildQuestionUsageInsight(
  question: UsageQuestion,
  rows: UsageFeedbackRow[],
  options: BuildUsageInsightsOptions,
): EmbeddableQuestionUsageInsight {
  const rowsByUser = groupRowsByUser(rows);
  const improvement = buildImprovementDistribution(rowsByUser);
  const finalScores = [...rowsByUser.values()].map(
    (userRows) => userRows[userRows.length - 1].aiGrade,
  );
  return {
    questionId: question.id,
    title: question.title,
    questionText: question.questionText,
    maxScore: question.maxScore,
    totalUses: rows.length,
    uniqueStudents: new Set(rows.map((row) => row.userId)).size,
    averageScore: mean(finalScores),
    averageImprovement: improvement.averageImprovement,
    studentsWithMultipleAttempts: improvement.studentsWithMultipleAttempts,
    usageDistribution: buildUsageDistribution(rows),
    averageScoreByAttempt: buildAverageScoreByAttempt(
      rowsByUser,
      options.excludeAfterFullMarks,
    ),
    usageByDay: buildUsageByDay(rows, dateFormatter(options.timeZone)),
    usageByHour: buildUsageByHour(
      rows,
      dateFormatter(options.timeZone),
      timePartsFormatter(options.timeZone),
    ),
    improvementDistribution: improvement.improvementDistribution,
  };
}

export interface EmbeddedReasonSentence extends ReasonSentenceAggregate {
  embedding: number[];
}

export interface ClusterReasonOptions {
  /** Cosine similarity at or above which two reasons join the same cluster. */
  similarityThreshold: number;
  /** Upper bound on clusters. Extra reasons join their closest cluster. */
  maxClusters: number;
  /** Number of distinct example sentences stored per cluster. */
  maxExamples: number;
}

const DEFAULT_CLUSTER_OPTIONS: ClusterReasonOptions = {
  // Embedding models place paraphrases around 0.8-0.95 cosine similarity and
  // unrelated reasons much lower. 0.85 merged near-duplicates in practice
  // without collapsing distinct feedback themes.
  similarityThreshold: 0.85,
  maxClusters: 30,
  // The UI shows the extra sentences in a tooltip, so keep a generous cap.
  maxExamples: 100,
};

function normalizeVector(vector: number[]): number[] {
  let magnitude = 0;
  for (const value of vector) {
    magnitude += value * value;
  }
  magnitude = Math.sqrt(magnitude);
  return magnitude === 0
    ? vector.map(() => 0)
    : vector.map((value) => value / magnitude);
}

/** Both inputs are expected to be L2-normalized, so the dot product is cosine. */
function cosineSimilarity(left: number[], right: number[]): number {
  if (left.length === 0 || left.length !== right.length) {
    return -1;
  }
  let similarity = 0;
  for (let index = 0; index < left.length; index += 1) {
    similarity += left[index] * right[index];
  }
  return similarity;
}

/**
 * Greedy leader clustering over reason-sentence embeddings.
 *
 * Each reason joins the most similar existing cluster when the centroid cosine
 * similarity clears `similarityThreshold`; otherwise it starts a new cluster.
 * Reasons are processed from most to least common so cluster labels and
 * examples are the ones staff are most likely to recognize.
 *
 * This deliberately avoids a dependency on a clustering library: the number of
 * reasons per question is small, and a deterministic result is easier to test
 * and to explain in the report.
 */
export function clusterReasonEmbeddings(
  items: EmbeddedReasonSentence[],
  options: Partial<ClusterReasonOptions> = {},
): ReasonCluster[] {
  if (items.length === 0) {
    return [];
  }
  const { similarityThreshold, maxClusters, maxExamples } = {
    ...DEFAULT_CLUSTER_OPTIONS,
    ...options,
  };
  const clusterLimit = Math.max(1, maxClusters);
  const sorted = [...items].sort(
    (left, right) =>
      right.count - left.count || left.reason.localeCompare(right.reason),
  );

  const centers: { vector: number[]; weight: number }[] = [];
  const groups: {
    leader: EmbeddedReasonSentence;
    items: EmbeddedReasonSentence[];
  }[] = [];

  for (const item of sorted) {
    const vector = normalizeVector(item.embedding);
    let bestIndex = -1;
    let bestSimilarity = -1;
    centers.forEach((center, index) => {
      const similarity = cosineSimilarity(center.vector, vector);
      if (similarity > bestSimilarity) {
        bestSimilarity = similarity;
        bestIndex = index;
      }
    });

    const joinsExisting =
      bestIndex >= 0 &&
      (bestSimilarity >= similarityThreshold || groups.length >= clusterLimit);
    if (joinsExisting) {
      const group = groups[bestIndex];
      const center = centers[bestIndex];
      group.items.push(item);
      // Keep the centroid a weighted mean of the members, then re-normalize so
      // cosine similarity against the centroid stays meaningful.
      const weight = center.weight + item.count;
      center.vector = normalizeVector(
        center.vector.map(
          (value, index) =>
            (value * center.weight + vector[index] * item.count) / weight,
        ),
      );
      center.weight = weight;
      continue;
    }

    centers.push({ vector, weight: item.count });
    groups.push({ leader: item, items: [item] });
  }

  return groups
    .map((group): ReasonCluster => {
      const count = group.items.reduce((total, item) => total + item.count, 0);
      const scoreSum = group.items.reduce(
        (total, item) => total + item.scoreSum,
        0,
      );
      const examples: string[] = [];
      for (const item of [...group.items].sort(
        (left, right) =>
          right.count - left.count || left.reason.localeCompare(right.reason),
      )) {
        if (examples.length >= maxExamples) {
          break;
        }
        if (
          !examples.some(
            (example) => normalizeReason(example) === item.normalized,
          )
        ) {
          examples.push(item.reason);
        }
      }
      return {
        label: group.leader.reason,
        count,
        averageScore: scoreSum / count,
        reasons: examples,
      };
    })
    .sort(
      (left, right) =>
        right.count - left.count ||
        left.averageScore - right.averageScore ||
        left.label.localeCompare(right.label),
    );
}

export function buildUsageInsights(
  questions: UsageQuestion[],
  rows: UsageFeedbackRow[],
  options: BuildUsageInsightsOptions,
): EmbeddableQuestionUsageInsights {
  const rowsByQuestion = new Map<number, UsageFeedbackRow[]>();
  for (const row of rows) {
    const questionRows = rowsByQuestion.get(row.questionId) ?? [];
    questionRows.push(row);
    rowsByQuestion.set(row.questionId, questionRows);
  }
  return {
    questions: questions.map((question) =>
      buildQuestionUsageInsight(
        question,
        rowsByQuestion.get(question.id) ?? [],
        options,
      ),
    ),
    totalUsage: rows.length,
    studentsWithUsage: new Set(rows.map((row) => row.userId)).size,
  };
}
