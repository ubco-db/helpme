import { Injectable, Logger } from '@nestjs/common';
import type {
  EmbeddableQuestionUsageExportRow,
  EmbeddableQuestionUsageInsights,
  ReasonCluster,
  ReasonClusterResult,
} from '@koh/common';
import { ChatbotApiService } from '../../chatbot/chatbot-api.service';
import { In } from 'typeorm';
import { CourseModel } from '../../course/course.entity';
import { UserModel } from '../../profile/user.entity';
import { EmbeddableQuestionModel } from './embeddable-question.entity';
import { EmbeddableQuestionFeedbackModel } from './embeddable-question-feedback.entity';
import {
  aggregateReasonSentences,
  buildUsageInsights,
  clusterReasonEmbeddings,
  normalizeReason,
  splitReasonSentences,
  type EmbeddedReasonSentence,
  type ReasonSentenceAggregate,
  type UsageFeedbackRow,
} from './embeddable-question-usage.logic';

/**
 * Embedding every distinct reason is cheap, but a course with thousands of
 * submissions can still accumulate a lot of unique sentences. The most common
 * ones carry essentially all of the signal, so clustering the long tail would
 * only cost latency and money.
 */
const MAX_REASONS_TO_EMBED = 400;
/** The chatbot embeddings endpoint accepts up to 256 texts per request. */
const EMBEDDING_BATCH_SIZE = 64;

/**
 * Read-only analytics for embeddable-question feedback.
 *
 * This is separate from the grading service because none of these operations
 * call a model or change data; they only aggregate rows that already exist.
 */
@Injectable()
export class EmbeddableQuestionUsageService {
  private readonly logger = new Logger(EmbeddableQuestionUsageService.name);
  /** Dedupe simultaneous chart requests while the first one backfills. */
  private readonly reasonClusterInFlight = new Map<
    string,
    Promise<ReasonClusterResult>
  >();

  constructor(private readonly chatbotApiService: ChatbotApiService) {}

  async getInsights(
    courseId: number,
    excludeSingleUseStudents: boolean,
  ): Promise<EmbeddableQuestionUsageInsights> {
    const [questions, feedback, course] = await Promise.all([
      EmbeddableQuestionModel.find({
        where: { courseId },
        order: { createdAt: 'ASC', id: 'ASC' },
      }),
      EmbeddableQuestionFeedbackModel.find({
        where: { courseId },
        select: {
          id: true,
          questionId: true,
          userId: true,
          createdAt: true,
          aiGrade: true,
          maxScore: true,
          reasons: true,
        },
        order: { questionId: 'ASC', createdAt: 'ASC', id: 'ASC' },
      }),
      CourseModel.findOne({
        where: { id: courseId },
        select: { id: true, timezone: true },
      }),
    ]);

    // A question's current settings can be missing a score scale even though its
    // historical feedback rows still know the scale they were graded against.
    const maxScoreByQuestion = new Map<number, number>();
    for (const row of feedback) {
      maxScoreByQuestion.set(
        row.questionId,
        Math.max(maxScoreByQuestion.get(row.questionId) ?? 0, row.maxScore),
      );
    }

    return buildUsageInsights(
      questions.map((question) => {
        const configuredMax = question.gradingSettings?.scoreScale?.max;
        return {
          id: question.id,
          title: question.title,
          questionText: question.questionText,
          maxScore:
            configuredMax != undefined && configuredMax > 0
              ? configuredMax
              : (maxScoreByQuestion.get(question.id) ?? 0),
        };
      }),
      feedback.map(toUsageRow),
      { excludeSingleUseStudents, timeZone: course?.timezone },
    );
  }

  /**
   * Group a question's reason sentences by meaning rather than exact text.
   *
   * This is a GET because it is a report read; the write is only an internal
   * backfill of missing embeddings, and it is deliberately idempotent. The
   * student-facing feedback request never waits for the embedding model.
   */
  async getReasonClusters(
    courseId: number,
    questionId: number,
  ): Promise<ReasonClusterResult> {
    const key = `${courseId}:${questionId}`;
    const existing = this.reasonClusterInFlight.get(key);
    if (existing !== undefined) {
      return existing;
    }
    const pending = this.computeReasonClusters(courseId, questionId).finally(
      () => this.reasonClusterInFlight.delete(key),
    );
    this.reasonClusterInFlight.set(key, pending);
    return pending;
  }

  private async computeReasonClusters(
    courseId: number,
    questionId: number,
  ): Promise<ReasonClusterResult> {
    const rows = await EmbeddableQuestionFeedbackModel.find({
      where: { courseId, questionId },
      select: {
        id: true,
        questionId: true,
        userId: true,
        createdAt: true,
        aiGrade: true,
        maxScore: true,
        reasons: true,
        reasonEmbeddings: true,
      },
      order: { createdAt: 'ASC', id: 'ASC' },
    });

    const aggregates = aggregateReasonSentences(rows.map(toUsageRow))
      .sort(
        (left, right) =>
          right.count - left.count || left.reason.localeCompare(right.reason),
      )
      .slice(0, MAX_REASONS_TO_EMBED);
    if (aggregates.length === 0) {
      return { clusters: [], usedEmbeddings: true };
    }
    const aggregateByNormalized = new Map(
      aggregates.map((aggregate) => [aggregate.normalized, aggregate]),
    );
    const wanted = new Set(aggregateByNormalized.keys());

    // Find top sentences whose embedding missing from at least one feedback row.
    const missing = new Map<string, string>();
    const normalizedSentencesByRow = rows.map((row) => {
      const stored = new Set(
        (row.reasonEmbeddings ?? []).map((entry) =>
          normalizeReason(entry.text),
        ),
      );
      const normalizedSentences: string[] = [];
      for (const reason of row.reasons) {
        for (const sentence of splitReasonSentences(reason)) {
          const normalized = normalizeReason(sentence);
          if (normalized.length < 2 || !wanted.has(normalized)) {
            continue;
          }
          normalizedSentences.push(normalized);
          if (!stored.has(normalized) && !missing.has(normalized)) {
            missing.set(
              normalized,
              aggregateByNormalized.get(normalized)?.reason ?? sentence,
            );
          }
        }
      }
      return normalizedSentences;
    });

    const freshEmbeddings = new Map<string, number[]>();
    if (missing.size > 0) {
      const entries = [...missing.entries()];
      try {
        for (
          let start = 0;
          start < entries.length;
          start += EMBEDDING_BATCH_SIZE
        ) {
          const batch = entries.slice(start, start + EMBEDDING_BATCH_SIZE);
          const vectors = await this.chatbotApiService.embedTexts(
            batch.map(([, text]) => text),
          );
          batch.forEach(([normalized], index) => {
            const vector = vectors[index];
            if (vector) {
              freshEmbeddings.set(normalized, vector);
            }
          });
        }
      } catch (error) {
        this.logger.warn(
          `Could not embed reasons for course ${courseId} question ` +
            `${questionId}: ${error instanceof Error ? error.message : String(error)}`,
        );
        return {
          clusters: this.fallbackClusters(aggregates),
          usedEmbeddings: false,
        };
      }

      const changedRows: EmbeddableQuestionFeedbackModel[] = [];
      rows.forEach((row, index) => {
        const existing = row.reasonEmbeddings ?? [];
        const seen = new Set(
          existing.map((entry) => normalizeReason(entry.text)),
        );
        const additions: { text: string; embedding: number[] }[] = [];
        for (const normalized of normalizedSentencesByRow[index]) {
          const embedding = freshEmbeddings.get(normalized);
          if (!embedding || seen.has(normalized)) {
            continue;
          }
          seen.add(normalized);
          additions.push({
            text:
              aggregateByNormalized.get(normalized)?.reason ??
              missing.get(normalized) ??
              normalized,
            embedding,
          });
        }
        if (additions.length > 0) {
          row.reasonEmbeddings = [...existing, ...additions];
          changedRows.push(row);
        }
      });
      if (changedRows.length > 0) {
        try {
          await EmbeddableQuestionFeedbackModel.save(changedRows);
        } catch (error) {
          // The vectors are still in memory for this request; the next read
          // will try to persist them again.
          this.logger.warn(
            `Could not persist reason embeddings for course ${courseId} ` +
              `question ${questionId}: ` +
              `${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    }

    const embeddingByNormalized = new Map<string, number[]>(freshEmbeddings);
    for (const row of rows) {
      for (const entry of row.reasonEmbeddings ?? []) {
        const normalized = normalizeReason(entry.text);
        if (wanted.has(normalized) && !embeddingByNormalized.has(normalized)) {
          embeddingByNormalized.set(normalized, entry.embedding);
        }
      }
    }

    const items = aggregates.flatMap((aggregate) => {
      const embedding = embeddingByNormalized.get(aggregate.normalized);
      return embedding
        ? [{ ...aggregate, embedding } satisfies EmbeddedReasonSentence]
        : [];
    });
    if (items.length === 0) {
      return {
        clusters: this.fallbackClusters(aggregates),
        usedEmbeddings: false,
      };
    }
    return {
      clusters: clusterReasonEmbeddings(items),
      usedEmbeddings: true,
    };
  }

  /** Exact-text groups, used when the embedding model is unavailable. */
  private fallbackClusters(
    aggregates: ReasonSentenceAggregate[],
  ): ReasonCluster[] {
    return aggregates.slice(0, 30).map((aggregate) => ({
      label: aggregate.reason,
      count: aggregate.count,
      averageScore: aggregate.scoreSum / aggregate.count,
      reasons: [aggregate.reason],
    }));
  }

  async getExportRows(
    courseId: number,
    includePersonalInfo: boolean,
  ): Promise<EmbeddableQuestionUsageExportRow[]> {
    const [questions, feedback] = await Promise.all([
      EmbeddableQuestionModel.find({
        where: { courseId },
        order: { createdAt: 'ASC', id: 'ASC' },
      }),
      EmbeddableQuestionFeedbackModel.find({
        where: { courseId },
        order: { questionId: 'ASC', createdAt: 'ASC', id: 'ASC' },
      }),
    ]);

    const questionById = new Map(
      questions.map((question) => [question.id, question]),
    );
    const userIds = [...new Set(feedback.map((row) => row.userId))];
    const users =
      includePersonalInfo && userIds.length > 0
        ? await UserModel.find({ where: { id: In(userIds) } })
        : [];
    const userById = new Map(users.map((user) => [user.id, user]));

    return feedback.map((row) => {
      const question = questionById.get(row.questionId);
      const user = includePersonalInfo ? userById.get(row.userId) : undefined;
      return {
        questionId: row.questionId,
        questionTitle: question?.title || `Question ${row.questionId}`,
        createdAt: row.createdAt.toISOString(),
        userId: row.userId,
        studentName: includePersonalInfo ? (user?.name.trim() ?? null) : null,
        studentEmail: includePersonalInfo ? (user?.email ?? null) : null,
        submission: row.submission,
        aiFeedback: row.aiFeedback,
        aiGrade: row.aiGrade,
        maxScore: row.maxScore,
        appliedRequirements: row.appliedRequirements,
        reasons: row.reasons,
        humanReviewReason: row.humanReviewReason,
        aiModel: row.aiModel,
      };
    });
  }
}

function toUsageRow(row: EmbeddableQuestionFeedbackModel): UsageFeedbackRow {
  return {
    id: row.id,
    questionId: row.questionId,
    userId: row.userId,
    createdAt: row.createdAt,
    aiGrade: row.aiGrade,
    maxScore: row.maxScore,
    reasons: row.reasons,
  };
}
