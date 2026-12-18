import {
  BaseEntity,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { CourseModel } from '../../course/course.entity';
import { UserModel } from '../../profile/user.entity';
import { EmbeddableQuestionModel } from './embeddable-question.entity';
import { GradingSnapshot } from '@koh/common';

@Entity('embeddable_question_feedback_model')
@Index('IDX_embeddable_feedback_course_question_user_created', [
  'courseId',
  'questionId',
  'userId',
  'createdAt',
])
@Index('IDX_embeddable_feedback_course_created', ['courseId', 'createdAt'])
export class EmbeddableQuestionFeedbackModel extends BaseEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @CreateDateColumn({ type: 'timestamptz', nullable: false })
  createdAt: Date;

  @Column({ type: 'integer', nullable: false })
  courseId: number;

  @ManyToOne(() => CourseModel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'courseId' })
  course: CourseModel;

  @Column({ type: 'integer', nullable: false })
  questionId: number;

  @ManyToOne(() => EmbeddableQuestionModel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'questionId' })
  embeddableQuestion: EmbeddableQuestionModel;

  @Column({ type: 'integer', nullable: false })
  userId: number;

  @ManyToOne(() => UserModel, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: UserModel;

  @Column({ type: 'text', nullable: false })
  submission: string;

  @Column({ type: 'text', nullable: false })
  aiFeedback: string;

  @Column({ type: 'double precision', nullable: false })
  aiGrade: number;

  @Column({ type: 'text', array: true, nullable: false, default: [] })
  appliedRequirements: string[];

  @Column({ type: 'text', nullable: true })
  aiModel: string | null;

  @Column({ type: 'double precision', nullable: false })
  maxScore: number;

  @Column({ type: 'jsonb', nullable: false })
  gradingSnapshot: GradingSnapshot;

  @Column({ type: 'text', array: true, nullable: false, default: [] })
  reasons: string[];

  /**
   * Sentence-level embeddings for semantic reason grouping. Filled lazily the
   * first time staff view the grouping report, so user-facing feedback requests
   * never wait on an embedding call. Null means the row has not been backfilled.
   */
  @Column({ type: 'jsonb', nullable: true })
  reasonEmbeddings: { text: string; embedding: number[] }[] | null;

  // Nullable by design: null means no human review is needed.
  @Column({ type: 'text', nullable: true })
  humanReviewReason: string | null;
}
