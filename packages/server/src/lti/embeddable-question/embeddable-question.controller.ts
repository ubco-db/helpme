import {
  Body,
  ClassSerializerInterceptor,
  Controller,
  Delete,
  Get,
  Param,
  ParseBoolPipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import {
  EmbeddableQuestionFeedback,
  EmbeddableQuestionFeedbackParams,
  EmbeddableQuestionUsageExportRow,
  EmbeddableQuestionUsageInsights,
  ReasonClusterResult,
  Role,
  UpsertEmbeddableQuestionParams,
} from '@koh/common';
import { JwtAuthGuard } from '../../guards/jwt-auth.guard';
import { CourseRolesGuard } from '../../guards/course-roles.guard';
import { Roles } from '../../decorators/roles.decorator';
import { EmbeddableQuestionService } from './embeddable-question.service';
import { EmbeddableQuestionUsageService } from './embeddable-question-usage.service';
import { EmbeddableQuestionModel } from './embeddable-question.entity';
import { UserId } from '../../decorators/user.decorator';

@Controller('lti/embeddable-question')
@UseGuards(JwtAuthGuard, CourseRolesGuard)
@UseInterceptors(ClassSerializerInterceptor)
export class EmbeddableQuestionController {
  constructor(
    private readonly embeddableQuestionService: EmbeddableQuestionService,
    private readonly usageService: EmbeddableQuestionUsageService,
  ) {}

  @Get(':courseId')
  @Roles(Role.TA, Role.PROFESSOR)
  async findAll(
    @Param('courseId', ParseIntPipe) courseId: number,
  ): Promise<EmbeddableQuestionModel[]> {
    return this.embeddableQuestionService.findAllForCourse(courseId);
  }

  @Get(':courseId/usage/insights')
  @Roles(Role.TA, Role.PROFESSOR)
  async getUsageInsights(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Query('excludeSingleUseStudents', new ParseBoolPipe({ optional: true }))
    excludeSingleUseStudents = true,
  ): Promise<EmbeddableQuestionUsageInsights> {
    return this.usageService.getInsights(courseId, excludeSingleUseStudents);
  }

  @Get(':courseId/usage/export')
  @Roles(Role.TA, Role.PROFESSOR)
  async getUsageExport(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Query('includePersonalInfo', new ParseBoolPipe({ optional: true }))
    includePersonalInfo = true,
  ): Promise<EmbeddableQuestionUsageExportRow[]> {
    return this.usageService.getExportRows(courseId, includePersonalInfo);
  }

  /**
   * Groups a question's reasons by meaning.
   *
   * Missing sentence embeddings are backfilled lazily, so the first request for
   * a question can take 5-30 seconds; later requests only embed new sentences.
   * It is a GET because the backfill is an idempotent internal detail, and
   * concurrent requests are deduplicated in memory. If the embedding service is
   * unavailable, the service returns exact-text groups with
   * `usedEmbeddings: false`.
   */
  @Get(':courseId/usage/reason-clusters')
  @Roles(Role.TA, Role.PROFESSOR)
  async getReasonClusters(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Query('questionId', ParseIntPipe) questionId: number,
  ): Promise<ReasonClusterResult> {
    return this.usageService.getReasonClusters(courseId, questionId);
  }

  @Get(':courseId/:questionId')
  @Roles(Role.STUDENT, Role.TA, Role.PROFESSOR)
  async findOne(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('questionId', ParseIntPipe) questionId: number,
  ) {
    return this.embeddableQuestionService.getStudentQuestion(
      courseId,
      questionId,
    );
  }

  @Post(':courseId/:questionId/feedback')
  @Roles(Role.STUDENT, Role.TA, Role.PROFESSOR)
  async getFeedback(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('questionId', ParseIntPipe) questionId: number,
    @Body() body: EmbeddableQuestionFeedbackParams,
    @UserId() userId: number,
  ): Promise<EmbeddableQuestionFeedback> {
    return this.embeddableQuestionService.getFeedback({
      submission: body.responseText,
      questionId,
      courseId,
      userId,
    });
  }

  @Post(':courseId')
  @Roles(Role.TA, Role.PROFESSOR)
  async create(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Body() body: UpsertEmbeddableQuestionParams,
  ): Promise<EmbeddableQuestionModel> {
    return this.embeddableQuestionService.upsert(courseId, body);
  }

  @Patch(':courseId/:questionId')
  @Roles(Role.TA, Role.PROFESSOR)
  async update(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('questionId', ParseIntPipe) questionId: number,
    @Body() body: UpsertEmbeddableQuestionParams,
  ): Promise<EmbeddableQuestionModel> {
    return this.embeddableQuestionService.upsert(courseId, body, questionId);
  }

  @Delete(':courseId/:questionId')
  @Roles(Role.TA, Role.PROFESSOR)
  async delete(
    @Param('courseId', ParseIntPipe) courseId: number,
    @Param('questionId', ParseIntPipe) questionId: number,
  ): Promise<void> {
    return this.embeddableQuestionService.delete(courseId, questionId);
  }
}
