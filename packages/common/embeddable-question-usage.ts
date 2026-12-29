/**
 * Shared types for embeddable-question usage reporting.
 *
 * These are intentionally separate from the grading DTOs: usage analytics only
 * need aggregate counts and a flattened export row, not the full grading
 * snapshot that produced a piece of feedback.
 */

/** One embeddable question's usage analytics. */
export interface EmbeddableQuestionUsageInsight {
  questionId: number;
  title: string;
  questionText: string;
  maxScore: number;

  totalUses: number;
  uniqueStudents: number;
  /** Mean of each student's most recent provisional grade. */
  averageScore: number | null;
  /** Average last-attempt score minus first-attempt score for multi-use students. */
  averageImprovement: number | null;
  studentsWithMultipleAttempts: number;

  /**
   * Number of students who used the question exactly `uses` times. `uses` is
   * the x-axis and `students` is the y-axis in the usage distribution chart.
   */
  usageDistribution: { uses: number; students: number }[];

  /**
   * Provisional-grade distribution at each feedback-use number. `attempt` is
   * 1-based. A student who stops submitting keeps contributing their last
   * included grade to later uses, so the average answers "how would the class
   * average change if nobody changed their answer again?". `students` counts
   * only actual submissions still included, so it shows how many students are
   * still trying. When `excludeAfterFullMarks` is requested, rows after a
   * student's first full-marks grade are ignored.
   */
  averageScoreByAttempt: {
    attempt: number;
    averageScore: number;
    minScore: number;
    maxScore: number;
    students: number;
  }[];

  /** Feedback submissions per calendar day in the course's timezone. */
  usageByDay: { date: string; uses: number; students: number }[];

  /**
   * Feedback submissions per hour in the course's timezone. Empty hours inside
   * the observed range are included when the range is short enough to keep the
   * series continuous (up to 31 days); longer ranges include only hours with
   * activity. `label` is preformatted in the course's timezone.
   */
  usageByHour: {
    /** UTC milliseconds at the start of the hour, for ordering. */
    timestamp: number;
    /** Human-readable local label, for example "Nov 30, 3 PM". */
    label: string;
    /** Local calendar date (YYYY-MM-DD). */
    date: string;
    /** Local hour (0-23). */
    hour: number;
    uses: number;
    students: number;
  }[];

  /**
   * Number of students whose last score minus first score was exactly `delta`.
   * Only students with at least two attempts contribute.
   */
  improvementDistribution: {
    /** Last score minus first score, rounded to three decimals. */
    delta: number;
    students: number;
  }[];
}

export interface EmbeddableQuestionUsageInsights {
  questions: EmbeddableQuestionUsageInsight[];
  /** Total feedback submissions across every question. */
  totalUsage: number;
  /** Distinct students with at least one feedback submission. */
  studentsWithUsage: number;
}

/**
 * A group of semantically similar reason sentences, produced by clustering
 * sentence embeddings. Exact-text grouping cannot merge paraphrases, so this is
 * the primary way the report summarizes reasons.
 */
export interface ReasonCluster {
  /** Representative text: the most common sentence in the cluster. */
  label: string;
  /** Total occurrences across every sentence in the cluster. */
  count: number;
  /** Average provisional grade of the feedback rows that mentioned them. */
  averageScore: number;
  /** Distinct sentences in the cluster, most common first. */
  reasons: string[];
}

/** Response for semantic reason grouping. */
export interface ReasonClusterResult {
  clusters: ReasonCluster[];
  /**
   * False when the embedding model could not be reached and the server fell
   * back to exact-text grouping. The UI should say so rather than implying the
   * groups are semantic.
   */
  usedEmbeddings: boolean;
}

/** One feedback submission in the CSV export. */
export interface EmbeddableQuestionUsageExportRow {
  questionId: number;
  questionTitle: string;
  createdAt: string;
  /** HelpMe user id. Always included, even when personal information is omitted. */
  userId: number;
  /** Null when the export was requested without personal information. */
  studentName: string | null;
  /** Null when the export was requested without personal information. */
  studentEmail: string | null;
  submission: string;
  aiFeedback: string;
  aiGrade: number;
  maxScore: number;
  appliedRequirements: string[];
  reasons: string[];
  humanReviewReason: string | null;
  aiModel: string | null;
}
