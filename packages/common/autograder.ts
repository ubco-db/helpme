import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';
import type {
  GradingSnapshot,
  QuestionGradingSettings,
} from './embeddable-assessment';

/**
 * Shared types for the LMS autograder.
 *
 * A run freezes the Canvas quiz/assignment catalog, the detected embeddable
 * question mapping, and the fixed final-mode instruction. One worker job then
 * discovers every eligible completed attempt, grades each mapped question,
 * persists the validated result, and prefills the per-question scores and
 * comments into SpeedGrader. HelpMe never posts or releases grades: Canvas must
 * be left on manual posting so the prefilled scores stay hidden until staff
 * review them.
 *
 * The durable state is exactly two tables: a run and its attempts. Everything
 * per-question (answer, frozen snapshot, result, and expected write) lives as
 * JSONB on the attempt row.
 */

/** The only grading mode an autograder run uses. Practice grading never reaches here. */
export enum AutograderGradingMode {
  Final = 'final',
}
export const AUTOGRADER_GRADING_MODE = AutograderGradingMode.Final;

/**
 * Fixed final-mode instruction. It replaces the question's feedback
 * instructions in 'final' (i.e. autograder) mode.
 * EDIT: NOT USED IN PRODUCTION. Found it better to just attach the feedback instructions, that way the autograder gives the same consistent feedback and grade compared to the embeddable question
 */
export const FINAL_GRADING_INSTRUCTION =
  'Explain, concisely, what earned credit and what lost credit.';

/** Deterministic comment written for a blank answer; no model and no flag. */
export const BLANK_ANSWER_COMMENT = 'No answer was submitted.';

export enum AutograderRunStatus {
  Running = 'running',
  Completed = 'completed',
  Failed = 'failed',
  /** Stopped by staff. Attempts already prefilled keep their grades. */
  Cancelled = 'cancelled',
}

/** Durable attempt-level state. */
export enum AutograderAttemptStatus {
  Pending = 'pending',
  /** A Canvas write may have reached the server; never replay automatically. */
  Writing = 'writing',
  /** Finalized: every question is written/exported, skipped, or errored. */
  Prefilled = 'prefilled',
  Error = 'error',
}

/** Durable per-question state inside an attempt. */
export enum AutograderQuestionStatus {
  Pending = 'pending',
  /** The model produced a score and comment that have not been written yet. */
  Graded = 'graded',
  /**
   * The score and comment were finalized: written to Canvas SpeedGrader, or
   * included in a CSV-only run's export.
   */
  Written = 'written',
  /** Left for staff because it already had an instructor grade. */
  Skipped = 'skipped',
  Error = 'error',
}

export class StartAutograderRunParams {
  @IsInt()
  @Min(1)
  canvasQuizId!: number;

  /**
   * Resume this specific run instead of creating a new one. The UI sends this
   * while showing a run it did not start, so a run that finished in the
   * meantime is rejected instead of silently starting a second run.
   */
  @IsOptional()
  @IsInt()
  @Min(1)
  resumeRunId?: number;

  /**
   * Regrade questions that already have a Canvas score or comment. Defaults to
   * false so an accidental second run only fills in missing grades.
   */
  @IsOptional()
  @IsBoolean()
  regradeSubmissions?: boolean;

  /**
   * Also regrade attempts whose grades were already posted to students. This
   * sends grade-change notifications, so it requires regradeSubmissions and
   * defaults to false.
   */
  @IsOptional()
  @IsBoolean()
  includePostedGrades?: boolean;

  /**
   * Write the grades/comments to Canvas SpeedGrader. Defaults to true. When
   * false, the run grades the same answers but leaves Canvas untouched, and the
   * results can be downloaded as a CSV from the report.
   */
  @IsOptional()
  @IsBoolean()
  writeToCanvas?: boolean;
}

/** What a run would do, shown in a confirmation before starting it. */
export interface AutograderRunPreview {
  quizTitle: string;
  writeToCanvas: boolean;
  /** Eligible completed attempts, after excused/posted filtering. */
  attempts: number;
  /** Distinct Canvas users across those attempts. */
  students: number;
  /** Mapped HelpMe questions per attempt. */
  questionsPerAttempt: number;
  /** Existing Canvas grades on the mapped questions in eligible attempts. */
  existingGrades: number;
  /** Existing Canvas comments on the mapped questions in eligible attempts. */
  existingComments: number;
  /** Questions whose score and comment this run would produce. */
  gradesToWrite: number;
  /** Attempts Canvas returned without readable answers. */
  unreadableAttempts: number;
}

/** One graded question in the downloadable autograder CSV. */
export interface AutograderGradeExportRow {
  studentName: string | null;
  studentEmail: string | null;
  canvasUserId: number;
  quizSubmissionId: number;
  attemptNumber: number;
  isLatestAttempt: boolean;
  position: number;
  canvasQuestionId: number;
  embeddableQuestionId: number;
  score: number;
  maxScore: number;
  comment: string;
  answer: string | null;
  humanReviewReason: string | null;
}

/** A Classic quiz and the automatic HelpMe mapping discovered from Canvas. */
export interface AutograderQuizOption {
  canvasQuizId: number;
  /** Null for practice quizzes, which have no graded Canvas assignment. */
  assignmentId: number | null;
  title: string;
  /** Canvas must be set to post this assignment's grades manually. The
    autograder prefills grades into SpeedGrader. If the assignment posts grades
    automatically (default), students can see AI grades and receive notifications before a
    human reviews them. */
  postManually: boolean;
  /**
   * Deep link used by the "Open SpeedGrader" button. Null when the quiz has no
   * SpeedGrader (for example, a practice quiz).
   */
  speedGraderUrl: string | null;
  detectedQuestions: number;
  /** Why this quiz cannot be autograded, or null when it is ready. */
  blockingReason: string | null;
  essayQuestions: {
    canvasQuestionId: number;
    position: number;
    text: string;
    points: number;
  }[];
}

/** Frozen per-question snapshot stored on the run. */
export interface AutograderQuestionSnapshot {
  canvasQuestionId: number;
  lookupUuid: string;
  /** Canvas question position, used for `Question N` in comments and reports. */
  position: number;
  text: string;
  embeddableQuestionId: number;
  canvasPoints: number;
  helpMeMax: number;
  questionText: string;
  gradingSettings: QuestionGradingSettings;
}

/**
 * Durable per-question work and result on an attempt.
 *
 * `answer` is the Canvas answer as it was read. `gradingSnapshot` is the frozen
 * question/rubric/scale plus the fixed final-mode instruction. The durable
 * score and comment record exactly what is sent to Canvas once every question
 * in the attempt has a complete result.
 */
export interface AutograderQuestionWork {
  canvasQuestionId: number;
  position: number;
  embeddableQuestionId: number;
  maxScore: number;
  /** Answer text read from Canvas; null when the mapped answer is absent. */
  answer: string | null;
  gradingSnapshot: GradingSnapshot;
  status: AutograderQuestionStatus;
  score: number | null;
  comment: string | null;
  model: string | null;
  reasons: string[];
  humanReviewReason: string | null;
  error: string | null;
}

interface AutograderErrorBase {
  quizSubmissionId: number;
  attemptNumber: number;
  /** Canvas display name of the student, when the run captured it. */
  studentName: string | null;
  error: string | null;
  status: AutograderQuestionStatus.Error;
}

/** Staff-visible technical failure for one question or attempt. */
export type AutograderErrorRecord =
  | (AutograderErrorBase & {
      source: 'question';
      position: number;
      canvasQuestionId: number;
    })
  | (AutograderErrorBase & {
      source: 'attempt';
      position: null;
      canvasQuestionId: null;
    });

/** Model-requested staff review for one graded question. */
export interface AutograderFlagRecord {
  quizSubmissionId: number;
  attemptNumber: number;
  position: number;
  canvasQuestionId: number;
  reason: string;
  /** Canvas display name of the student, when the run captured it. */
  studentName: string | null;
}

/**
 * One question whose autograder score could be compared with the student's most
 * recent embeddable-question feedback. Only the latest scored attempt per
 * student and question is compared, and only mismatches are included in the
 * report; matching questions are summarized in
 * {@link AutograderFeedbackCoverage}.
 */
export interface AutograderFeedbackComparison {
  quizSubmissionId: number;
  attemptNumber: number;
  position: number;
  canvasQuestionId: number;
  embeddableQuestionId: number;
  studentName: string | null;
  studentEmail: string | null;

  autograderScore: number;
  autograderMaxScore: number;
  autograderComment: string | null;
  /** The answer Canvas returned for this attempt/question. */
  studentAnswer: string | null;

  feedbackScore: number;
  feedbackMaxScore: number;
  feedbackComment: string;
  feedbackSubmission: string;
  feedbackAppliedRequirements: string[];
  feedbackCreatedAt: string;
  feedbackModel: string | null;
}

/**
 * Summary of comparing autograder grades with embeddable feedback grades.
 * Question counts use each student's latest scored attempt.
 */
export interface AutograderFeedbackCoverage {
  /** Latest scored questions with a matched feedback row. */
  compared: number;
  /** Compared questions whose scores and max scores agree. */
  matches: number;
  /** Compared questions whose scores or max scores differ. */
  mismatches: number;
  /** Latest scored questions with no feedback row for the matched HelpMe user. */
  missingFeedback: number;
  /** Latest scored questions whose Canvas student could not be matched. */
  unmatchedQuestions: number;

  /** Distinct students who were graded in this run. */
  studentsInRun: number;
  /** Distinct run students matched to a HelpMe account. */
  matchedStudents: number;
  /** Distinct run students with at least one feedback submission. */
  studentsWithFeedback: number;
  /** Distinct run students without any feedback submission. */
  studentsWithoutFeedback: number;
  /**
   * Distinct run students who received at least one feedback submission before
   * their latest Canvas submission was made.
   */
  studentsUsedFeedbackBeforeSubmission: number;
}

/**
 * One student's latest scored answers across the run's questions, paired with
 * how many times that student used the corresponding embeddable questions.
 */
export interface AutograderFeedbackOutcomePoint {
  studentName: string | null;
  feedbackUses: number;
  questionCount: number;
  /** Average score normalized to 0-100 so different scales can share a chart. */
  scorePercent: number;
}

/** One side of the observational "did using feedback correlate with a better grade?" comparison. */
export interface AutograderFeedbackOutcomeGroup {
  students: number;
  /** Mean of each student's normalized autograder score, or null when empty. */
  averageScorePercent: number | null;
}

/**
 * Compares students who used the embeddable-question feedback at least once with
 * students who did not. This is observational: students choose whether to use
 * feedback, so it does not establish that feedback caused the difference.
 */
export interface AutograderFeedbackOutcomeComparison {
  usedFeedback: AutograderFeedbackOutcomeGroup;
  noFeedback: AutograderFeedbackOutcomeGroup;
}

export interface AutograderRunCounts {
  attempts: number;
  questions: number;
  pending: number;
  graded: number;
  /** Questions whose score and comment were written to Canvas. */
  written: number;
  skipped: number;
  errors: number;
  flagged: number;
}

export interface AutograderRunSummary {
  id: number;
  courseId: number;
  canvasQuizId: number;
  assignmentId: number;
  quizTitle: string;
  status: AutograderRunStatus;
  gradingMode: AutograderGradingMode;
  instruction: string;
  speedGraderUrl: string;
  regradeSubmissions: boolean;
  includePostedGrades: boolean;
  /** False when the run only produced a downloadable CSV. */
  writeToCanvas: boolean;
  createdAt: string;
  error: string | null;
  completedAt: string | null;
  counts: AutograderRunCounts;
}

/** Response from starting a run. `resumed` tells the UI which label to use. */
export type StartAutograderRunResponse = AutograderRunSummary & {
  resumed: boolean;
};

export interface AutograderRunReport {
  run: AutograderRunSummary;
  /** Technical failures requiring staff attention. */
  errors: AutograderErrorRecord[];
  /** Graded questions the model asked staff to review. */
  flags: AutograderFlagRecord[];
  /** Questions whose autograder grade differs from the embeddable feedback grade. */
  feedbackComparisons: AutograderFeedbackComparison[];
  /** How many grades were compared, matched, or could not be compared. */
  feedbackCoverage: AutograderFeedbackCoverage;
  /** Latest scored answer per student/question, for the practice-vs-score chart. */
  feedbackOutcomePoints: AutograderFeedbackOutcomePoint[];
  /** Observational comparison of students who did and did not use feedback. */
  feedbackOutcomeComparison: AutograderFeedbackOutcomeComparison;
}

/** BullMQ queue name for the autograder. */
export const AUTOGRADER_QUEUE_NAME = 'autograder';
export interface AutograderJobData {
  runId: number;
}
