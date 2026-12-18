import type {
  AccountRegistrationParams,
  AddChatbotQuestionParams,
  AddDocumentChunkParams,
  AllStudentAssignmentProgress,
  AsyncQuestionCommentEndorseParams,
  AsyncQuestionCommentParams,
  AutograderGradeExportRow,
  AutograderQuizOption,
  AutograderRunPreview,
  AutograderRunReport,
  AutograderRunSummary,
  BatchCourseCloneAttributes,
  Calendar,
  StartAutograderRunParams,
  StartAutograderRunResponse,
  ChatbotAskParams,
  ChatbotAskResponse,
  ChatbotAskSuggestedParams,
  ChatbotAgentCourse,
  ChatbotProvider,
  ChatbotQueryParams,
  ChatbotQuestionResponseChatbotDB,
  ChatbotQuestionResponseHelpMeDB,
  ChatbotServiceProvider,
  ChatbotServiceType,
  ChatbotSettings,
  ChatbotSettingsUpdateParams,
  CourseChatbotSettings,
  CourseChatbotSettingsForm,
  CourseCloneAttributes,
  CourseResponse,
  CourseSettingsResponse,
  CreateAlertParams,
  CreateAsyncQuestions,
  CreateChatbotProviderBody,
  CreateLLMTypeBody,
  CreateLtiPlatform,
  CreateOrganizationChatbotSettingsBody,
  CreateQuestionParams,
  CronJob,
  DesktopNotifBody,
  EditCourseInfoParams,
  EmbeddableQuestion,
  EmbeddableQuestionFeedback,
  EmbeddableQuestionUsageExportRow,
  EmbeddableQuestionUsageInsights,
  ReasonClusterResult,
  StudentEmbeddableQuestion,
  UpsertEmbeddableQuestionParams,
  AssignmentFeedbackExtractTextResponse,
  AssignmentFeedbackRequest,
  AssignmentFeedbackResponse,
  ExtraTAStatus,
  GetAsyncQuestionsResponse,
  GetAvailableModelsBody,
  GetChatbotHistoryResponse,
  GetCourseUserInfoResponse,
  GetInsightOutputResponse,
  GetInteractionsAndQuestionsResponse,
  GetOrganizationResponse,
  GetOrganizationUserResponse,
  GetProfileResponse,
  GetQueueChatsResponse,
  InsightDashboardPartial,
  InsightDetail,
  InsightParamsType,
  ListInsightsResponse,
  LLMType,
  LMSAnnouncement,
  LMSApiResponseStatus,
  LMSAssignment,
  LMSCourseAPIResponse,
  LMSCourseIntegrationPartial,
  LMSFile,
  LMSIntegrationPlatform,
  LMSOrganizationIntegrationPartial,
  LMSPage,
  LMSQuiz,
  LMSQuizAccessLevel,
  LMSSyncDocumentsResult,
  LMSToken,
  LoginParam,
  LtiPlatform,
  MailServiceWithSubscription,
  OrganizationChatbotSettings,
  OrganizationChatbotSettingsDefaults,
  OrganizationCourseResponse,
  OrganizationProfessor,
  OrganizationResponse,
  OrganizationRoleHistoryFilter,
  OrganizationRoleHistoryResponse,
  OrganizationSettingsResponse,
  OrganizationStatsResponse,
  PasswordRequestResetBody,
  PasswordRequestResetWithTokenBody,
  PreDeterminedQuestion,
  PublicQueueInvite,
  questions,
  QuestionType,
  QuestionTypeParams,
  QueueConfig,
  QueueInvite,
  QueueInviteParams,
  QueueTypes,
  RemoveLMSOrganizationParams,
  Role,
  setQueueConfigResponse,
  SourceDocument,
  StudentAssignmentProgress,
  StudentTaskProgressWithUser,
  TACheckoutResponse,
  TAUpdateStatusResponse,
  TestLMSIntegrationParams,
  ToolUsageExportData,
  UBCOuserParam,
  UnreadAsyncQuestionResponse,
  UpdateAsyncQuestions,
  UpdateChatbotProviderBody,
  UpdateChatbotQuestionParams,
  UpdateDocumentChunkParams,
  UpdateLLMTypeBody,
  UpdateLtiPlatform,
  UpdateOrganizationCourseDetailsParams,
  UpdateOrganizationDetailsParams,
  UpdateOrganizationUserRole,
  UpdateProfileParams,
  UpdateQuestionParams,
  UpdateQueueParams,
  UpsertCourseChatbotSettings,
  UpsertLMSCourseParams,
  UpsertLMSOrganizationParams,
  UserMailSubscription,
  CreateCourseResponse,
  AcceptProfInviteParams,
  GetProfInviteDetailsResponse,
  CreateProfInviteParams,
  ValidateEmailTokenRequest,
  ValidateEmailTokenResponse,
  CreateAlertAdminRequest,
  DeleteAdminNoticeRequest,
  UploadChatbotDocumentRequest,
  UserCourse,
  GetOrganizationUsersPaginatedResponse,
} from '@koh/common';
import {
  AsyncQuestionComment,
  CreateAlertResponse,
  CreateQuestionResponse,
  DesktopNotifPartial,
  GetCourseResponse,
  GetLimitedCourseResponse,
  GetQueueChatResponse,
  GetQueueResponse,
  ListQuestionsResponse,
  QueueChatPartial,
  QueuePartial,
  SemesterPartial,
  TACheckinTimesResponse,
  UpdateQuestionResponse,
  GetProfInviteResponse,
  GetPageOfFeedAlerts,
  GetInitialAlertsResponse,
  Alert,
  GetAdminNoticeAlert,
  CreateAlertAdminResponse,
  DeleteAdminNoticeResponse,
  isProd,
} from '@koh/common';
import type {
  AxiosError,
  AxiosInstance,
  AxiosRequestConfig,
  AxiosResponse,
  Method,
  AxiosProgressEvent,
} from 'axios';
import Axios from 'axios';
import { apiRequestQueue } from './requestQueue';
import type { ClassConstructor } from 'class-transformer';
import { plainToInstance } from 'class-transformer';
import * as Sentry from '@sentry/nextjs';
import type { SetStateAction } from 'react';
import { getErrorMessage } from '@/app/utils/generalUtils';
import type { AppRouterInstance } from 'next/dist/shared/lib/app-router-context.shared-runtime';

// Return type of array item, if T is an array
type ItemIfArray<T> = T extends (infer I)[] ? I : T;

type RequestOptions = {
  /**
   * Send this request through the shared queue. Defaults to true for GET/HEAD
   * and false for mutations, so a user action never waits behind chart reads.
   */
  useRequestQueue?: boolean;
  /**
   * Retry a 429 after the server's short throttle window. Disable this for
   * endpoints with their own long-window throttle (for example login), where a
   * retry would only delay the error and consume another attempt.
   */
  retryOn429?: boolean;
};

/** GET/HEAD are the bursty, cacheable requests; mutations should not wait. */
function isQueueableMethod(method?: string): boolean {
  const normalized = (method ?? 'GET').toUpperCase();
  return normalized === 'GET' || normalized === 'HEAD';
}

export class APIClient {
  private axios: AxiosInstance;

  constructor(
    private baseURL = '',
    private authToken: string = '',
  ) {
    this.axios = Axios.create({ baseURL: this.baseURL });
  }

  /**
   * Send HTTP and return data, optionally deserialized with class-transformer (helpful for Date deserialization)
   * @param method HTTP method
   * @param url URL to send req to
   * @param responseClass Class with class-transformer decorators to deserialize response to
   * @param body body to send with req
   * @param params any query parameters to include in req URL
   * @param onUploadProgress callback function to handle upload progress
   */
  private async req<T>(
    method: Method,
    url: string,
    responseClass?: ClassConstructor<ItemIfArray<T>>,
    body?: any,
    params?: any,
    onUploadProgress?: (progressEvent: AxiosProgressEvent) => void,
    options?: RequestOptions,
  ): Promise<T>;
  private async req<T>(
    method: Method,
    url: string,
    responseClass?: ClassConstructor<T>,
    body?: any,
    params?: any,
    onUploadProgress?: (progressEvent: AxiosProgressEvent) => void,
    options?: RequestOptions,
  ): Promise<T> {
    const headers = this.authToken ? { cookie: this.authToken } : undefined;
    const res = (
      await this.send(
        {
          method,
          url,
          data: body,
          params,
          headers,
          onUploadProgress,
        },
        options,
      )
    ).data;
    return responseClass
      ? plainToInstance(responseClass, res, {
          enableImplicitConversion: true, // needed otherwise dates won't be deserialized (converted from string to date object)
        })
      : res;
  }

  /**
   * Send HTTP and return full response
   * @param method HTTP method
   * @param url URL to send req to
   * @param body body to send with req
   * @param params any query parameters to include in req URL
   */
  private async request(
    method: Method,
    url: string,
    body?: any,
    params?: any,
    options?: RequestOptions,
  ): Promise<AxiosResponse> {
    const headers = this.authToken ? { cookie: this.authToken } : undefined;
    return await this.send(
      {
        method,
        url,
        data: body,
        params,
        headers,
      },
      options,
    );
  }

  /**
   * Send a request, optionally through the shared queue.
   *
   * GET/HEAD requests are queued by default so a dashboard with many charts
   * cannot burst past the server's per-IP throttle. Mutations bypass the queue
   * so a user action never waits behind chart reads. A 429 means the request was
   * rejected before it was handled, so retrying is safe; respect Retry-After.
   * Endpoints with their own long-window throttle (login) opt out because a
   * retry would only delay the error and consume another attempt.
   */
  private async send(
    config: AxiosRequestConfig,
    options: RequestOptions = {},
  ): Promise<AxiosResponse> {
    const useRequestQueue =
      options.useRequestQueue ?? isQueueableMethod(config.method);
    const retryOn429 = options.retryOn429 ?? true;
    const execute = () => this.axios.request(config);
    const maxRetries = 2;
    for (let attempt = 0; ; attempt += 1) {
      try {
        return useRequestQueue
          ? await apiRequestQueue.schedule(execute)
          : await execute();
      } catch (error) {
        const status = Axios.isAxiosError(error)
          ? error.response?.status
          : undefined;
        if (status !== 429 || !retryOn429 || attempt >= maxRetries) {
          throw error;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, retryDelayMs(error, attempt)),
        );
      }
    }
  }

  login = {
    // Login has its own 7-per-minute throttle, so retrying a 429 would only
    // delay the error and consume another attempt.
    index: (loginData: LoginParam) =>
      this.request('POST', `/api/v1/login`, loginData, undefined, {
        retryOn429: false,
      }),
    entry: (params: URLSearchParams) =>
      `/api/v1/login/entry${params.size > 0 ? '?' + params.toString() : ''}`,
  };

  auth = {
    shibboleth: (organizationId: any, redirect?: string | null) => {
      const params = new URLSearchParams();
      if (redirect) params.set('redirect', redirect);
      const query = params.size > 0 ? '?' + params.toString() : '';
      // In dev, use the mock SSO controller instead of the real shibboleth endpoint
      if (!isProd()) {
        return `/api/v1/dev-sso/login/${organizationId}${query}`;
      }
      return `/api/v1/auth/shibboleth/${organizationId}${query}`;
    },
    registerAccount: async (registerData: AccountRegistrationParams) =>
      this.request('POST', '/api/v1/auth/register', registerData),
    requestPasswordReset: async (passwordResetData: PasswordRequestResetBody) =>
      this.request('POST', '/api/v1/auth/password/reset', passwordResetData),
    verifyEmail: async (
      body: ValidateEmailTokenRequest,
    ): Promise<AxiosResponse<ValidateEmailTokenResponse>> =>
      this.request('POST', '/api/v1/auth/registration/verify', body),
    resetPassword: async (
      token: string,
      confirmation: PasswordRequestResetWithTokenBody,
    ) =>
      this.req(
        'POST',
        `/api/v1/auth/password/reset/${token}`,
        undefined,
        confirmation,
      ),
    validateResetToken: async (token: string | null) =>
      this.req('GET', `/api/v1/auth/reset/validate/${token}`),
    loginWithGoogle: async (organizationId: number) =>
      this.request('GET', `/api/v1/auth/link/google/${organizationId}`),
  };
  profile = {
    getUser: async (): Promise<GetProfileResponse> => {
      const response = await this.profile.fullResponse();
      const contentType = response.headers['content-type'] ?? '';

      if (
        typeof contentType !== 'number' &&
        typeof contentType !== 'boolean' &&
        contentType.includes('application/json')
      ) {
        if (response.status >= 400) {
          const body = response.data;
          return Promise.reject(body);
        }
        return response.data as any; // Type assertion needed due to conditional return type
      } else if (
        typeof contentType !== 'number' &&
        typeof contentType !== 'boolean' &&
        contentType.includes('text/html')
      ) {
        const text = response.data as string;
        Sentry.captureEvent({
          message: `Unknown error in getUser ${response.status}: ${response.statusText}`,
          level: 'error',
          extra: {
            text,
            response,
          },
        });
        return Promise.reject(text);
      } else {
        return Promise.reject(
          'Unknown error in getUser' + JSON.stringify(response),
        );
      }
    },
    fullResponse: async () => this.request('GET', `/api/v1/profile`),
    patch: async (body?: UpdateProfileParams): Promise<GetProfileResponse> =>
      this.req('PATCH', `/api/v1/profile`, undefined, body),
    deleteProfilePicture: async (): Promise<void> =>
      this.req('DELETE', `/api/v1/profile/delete_profile_picture`),
    readChangelog: async (): Promise<void> =>
      this.req('PATCH', `/api/v1/profile/read_changelog`, undefined),
    clearCache: async (): Promise<void> =>
      this.req('DELETE', `/api/v1/profile/clear_cache`),
  };
  admin = {
    getCronJobs: async (): Promise<CronJob[]> =>
      this.req('GET', `/api/v1/admin/cronjobs`),
  };
  chatbot = {
    studentsOrStaff: {
      // these endpoints are the main endpoints that students and staff use
      queryChatbot: async (
        courseId: number,
        body: ChatbotQueryParams,
      ): Promise<string> =>
        this.req('POST', `/api/v1/chatbot/query/${courseId}`, undefined, body),
      askQuestion: async (
        courseId: number,
        body: ChatbotAskParams,
      ): Promise<ChatbotAskResponse> =>
        this.req('POST', `/api/v1/chatbot/ask/${courseId}`, undefined, body),
      askSuggestedQuestion: async (
        courseId: number,
        body: ChatbotAskSuggestedParams,
      ): Promise<ChatbotQuestionResponseHelpMeDB> =>
        this.req(
          'POST',
          `/api/v1/chatbot/askSuggested/${courseId}`,
          undefined,
          body,
        ),
      getSuggestedQuestions: async (
        courseId: number,
      ): Promise<PreDeterminedQuestion[]> =>
        this.req('GET', `/api/v1/chatbot/question/suggested/${courseId}`),
      getAgents: async (courseId: number): Promise<ChatbotAgentCourse[]> =>
        this.req('GET', `/api/v1/chatbot/course/${courseId}/agents`),
      updateUserScore: async (
        courseId: number,
        questionId: number,
        userScore: number,
      ): Promise<ChatbotQuestionResponseHelpMeDB> =>
        this.req(
          'PATCH',
          `/api/v1/chatbot/questionScore/${courseId}/${questionId}`,
          undefined,
          { userScore },
        ),
      getChatHistory: async (): Promise<GetChatbotHistoryResponse> =>
        this.req('GET', `/api/v1/chatbot/history`),
    },
    staffOnly: {
      // these endpoints are more for management of chatbot questions
      getInteractionsAndQuestions: async (
        courseId: number,
      ): Promise<GetInteractionsAndQuestionsResponse> =>
        this.req('GET', `/api/v1/chatbot/question/all/${courseId}`),
      addQuestion: async (
        courseId: number,
        questionData: AddChatbotQuestionParams,
      ): Promise<ChatbotQuestionResponseHelpMeDB> =>
        this.req(
          'POST',
          `/api/v1/chatbot/question/${courseId}`,
          undefined,
          questionData,
        ),
      updateQuestion: async (
        courseId: number,
        body: UpdateChatbotQuestionParams,
      ): Promise<ChatbotQuestionResponseChatbotDB> =>
        this.req(
          'PATCH',
          `/api/v1/chatbot/question/${courseId}`,
          undefined,
          body,
        ),
      deleteQuestion: async (
        courseId: number,
        vectorStoreId: string,
      ): Promise<{ success: boolean }> =>
        this.req(
          'DELETE',
          `/api/v1/chatbot/question/${courseId}/${vectorStoreId}`,
        ),
      // deleteAllQuestions: async (courseId: number): Promise<{ success: boolean }> =>
      //   this.req('DELETE', `/api/v1/chatbot/question/all/${courseId}`), Unused
      // resetCourse: async (courseId: number): Promise<{ success: boolean }> =>
      //   this.req('DELETE', `/api/v1/chatbot/resetCourse/${courseId}`), Unused, resets all chatbot data for the course
      getAllAggregateDocuments: async (
        courseId: number,
      ): Promise<SourceDocument[]> =>
        this.req('GET', `/api/v1/chatbot/aggregateDocuments/${courseId}`),
      getAllDocumentChunks: async (
        courseId: number,
      ): Promise<SourceDocument[]> =>
        this.req('GET', `/api/v1/chatbot/documentChunks/${courseId}`),
      addDocumentChunk: async (
        courseId: number,
        body: AddDocumentChunkParams,
      ): Promise<SourceDocument[]> =>
        this.req(
          'POST',
          `/api/v1/chatbot/documentChunks/${courseId}`,
          undefined,
          body,
        ),
      updateDocumentChunk: async (
        courseId: number,
        docId: string,
        body: UpdateDocumentChunkParams,
      ): Promise<SourceDocument[]> =>
        this.req(
          'PATCH',
          `/api/v1/chatbot/documentChunks/${courseId}/${docId}`,
          undefined,
          body,
        ),
      deleteDocumentChunk: async (
        courseId: number,
        docId: string,
      ): Promise<{ success: boolean }> =>
        this.req(
          'DELETE',
          `/api/v1/chatbot/documentChunks/${courseId}/${docId}`,
        ),
      deleteDocument: async (
        courseId: number,
        docId: string,
      ): Promise<{ success: boolean }> =>
        this.req('DELETE', `/api/v1/chatbot/document/${courseId}/${docId}`),
      uploadDocument: async (
        courseId: number,
        file: File,
        restOfBody: UploadChatbotDocumentRequest,
        onUploadProgress?: (progressEvent: AxiosProgressEvent) => void,
      ): Promise<void> => {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('parseAsPng', String(restOfBody.parseAsPng));
        if (restOfBody.uploadId) {
          formData.append('uploadId', restOfBody.uploadId);
        }
        return this.req(
          'POST',
          `/api/v1/chatbot/document/${courseId}/upload`,
          undefined,
          formData,
          undefined,
          onUploadProgress,
        );
      },
      addDocumentFromGithub: async (
        courseId: number,
        url: string,
      ): Promise<{ success: boolean; documentId?: string }> =>
        this.req(
          'POST',
          `/api/v1/chatbot/document/${courseId}/github`,
          undefined,
          { url },
        ),
      getCourseOrganizationProviders: async (
        courseId: number,
      ): Promise<ChatbotProvider[]> =>
        this.req('GET', `/api/v1/chatbot/course/${courseId}/provider`),
      getCourseSettings: async (
        courseId: number,
      ): Promise<CourseChatbotSettings> =>
        this.req('GET', `/api/v1/chatbot/course/${courseId}`),
      getCourseServiceType: async (
        courseId: number,
      ): Promise<ChatbotServiceType> =>
        this.req('GET', `/api/v1/chatbot/course/${courseId}/service`),
      upsertCourseSettings: async (
        courseId: number,
        params: UpsertCourseChatbotSettings,
      ): Promise<CourseChatbotSettings> =>
        this.req(
          'POST',
          `/api/v1/chatbot/course/${courseId}`,
          undefined,
          params,
        ),
      resetCourseSettings: async (
        courseId: number,
      ): Promise<CourseChatbotSettings> =>
        this.req('PATCH', `/api/v1/chatbot/course/${courseId}/reset`),
      getCourseSettingsDefaults: async (
        courseId: number,
      ): Promise<CourseChatbotSettingsForm> =>
        this.req('GET', `/api/v1/chatbot/course/${courseId}/default`),
      legacy: {
        getModels: async (courseId: number): Promise<Record<string, string>> =>
          this.req('GET', `/api/v1/chatbot/models/${courseId}`),
        getSettings: async (courseId: number): Promise<ChatbotSettings> =>
          this.req('GET', `/api/v1/chatbot/settings/${courseId}`),
        updateSettings: async (
          courseId: number,
          settings: ChatbotSettingsUpdateParams,
        ): Promise<{ success: boolean }> =>
          this.req(
            'PATCH',
            `/api/v1/chatbot/settings/${courseId}`,
            undefined,
            settings,
          ),
        resetSettings: async (
          courseId: number,
        ): Promise<{ success: boolean }> =>
          this.req('PATCH', `/api/v1/chatbot/settings/${courseId}/reset`),
      },
    },
    adminOnly: {
      getOrganizationSettings: async (
        organizationId: number,
      ): Promise<OrganizationChatbotSettings> =>
        this.req('GET', `/api/v1/chatbot/organization/${organizationId}`),
      createOrganizationSettings: async (
        organizationId: number,
        params: CreateOrganizationChatbotSettingsBody,
      ): Promise<OrganizationChatbotSettings> =>
        this.req(
          'POST',
          `/api/v1/chatbot/organization/${organizationId}`,
          undefined,
          params,
        ),
      updateOrganizationSettings: async (
        organizationId: number,
        params: OrganizationChatbotSettingsDefaults,
      ): Promise<OrganizationChatbotSettings> =>
        this.req(
          'PATCH',
          `/api/v1/chatbot/organization/${organizationId}`,
          undefined,
          params,
        ),
      deleteOrganizationSettings: async (
        organizationId: number,
      ): Promise<void> =>
        this.req('DELETE', `/api/v1/chatbot/organization/${organizationId}`),
      getOrganizationCourseSettings: async (
        organizationId: number,
      ): Promise<CourseChatbotSettings[]> =>
        this.req(
          'GET',
          `/api/v1/chatbot/organization/${organizationId}/course`,
        ),
      getOrganizationProviders: async (
        organizationId: number,
      ): Promise<ChatbotProvider[]> =>
        this.req(
          'GET',
          `/api/v1/chatbot/organization/${organizationId}/provider`,
        ),
      createChatbotProvider: async (
        organizationId: number,
        params: CreateChatbotProviderBody,
      ): Promise<ChatbotProvider> =>
        this.req(
          'POST',
          `/api/v1/chatbot/organization/${organizationId}/provider`,
          undefined,
          params,
        ),
      updateChatbotProvider: async (
        organizationId: number,
        providerId: number,
        params: UpdateChatbotProviderBody,
      ): Promise<ChatbotProvider> =>
        this.req(
          'PATCH',
          `/api/v1/chatbot/organization/${organizationId}/provider/${providerId}`,
          undefined,
          params,
        ),
      deleteChatbotProvider: async (
        organizationId: number,
        providerId: number,
      ): Promise<void> =>
        this.req(
          'DELETE',
          `/api/v1/chatbot/organization/${organizationId}/provider/${providerId}`,
        ),
      createLLMType: async (
        organizationId: number,
        params: CreateLLMTypeBody,
      ): Promise<LLMType> =>
        this.req(
          'POST',
          `/api/v1/chatbot/organization/${organizationId}/model`,
          undefined,
          params,
        ),
      updateLLMType: async (
        organizationId: number,
        modelId: number,
        params: UpdateLLMTypeBody,
      ): Promise<LLMType> =>
        this.req(
          'PATCH',
          `/api/v1/chatbot/organization/${organizationId}/model/${modelId}`,
          undefined,
          params,
        ),
      deleteLLMType: async (
        organizationId: number,
        modelId: number,
      ): Promise<LLMType> =>
        this.req(
          'DELETE',
          `/api/v1/chatbot/organization/${organizationId}/model/${modelId}`,
        ),
      getAvailableModels: async <T extends LLMType>(
        providerType: ChatbotServiceProvider,
        organizationId: number,
        params: GetAvailableModelsBody,
      ): Promise<T[]> =>
        this.req(
          'POST',
          `/api/v1/chatbot/organization/${organizationId}/${providerType}`,
          undefined,
          params,
        ),
      getProviderAvailableModels: async <T extends LLMType>(
        organizationId: number,
        providerId: number,
      ): Promise<T[]> =>
        this.req(
          'GET',
          `/api/v1/chatbot/organization/${organizationId}/provider/${providerId}/models`,
          undefined,
        ),
    },
  };
  /* A series of endpoints used for the "AI Essay Feedback" feature (used specifically be LLED courses for now) */
  aiAssignmentFeedback = {
    extractAssignmentText: async (
      courseId: number,
      file: File,
    ): Promise<AssignmentFeedbackExtractTextResponse> => {
      const formData = new FormData();
      formData.append('file', file);
      return this.req(
        'POST',
        `/api/v1/ai-assignment-feedback/${courseId}/extract-text`,
        undefined,
        formData,
      );
    },
    generateAssignmentFeedback: async (
      courseId: number,
      essay_text: string,
    ): Promise<AssignmentFeedbackResponse> =>
      this.req(
        'POST',
        `/api/v1/ai-assignment-feedback/${courseId}/generate-feedback`,
        undefined,
        { essay_text } satisfies AssignmentFeedbackRequest,
      ),
  };
  course = {
    addStudent: async (courseId: number, sid: number): Promise<void> =>
      this.req(
        'POST',
        `/api/v1/courses/${courseId}/add_student/${sid}`,
        undefined,
      ),
    enrollByInviteCode: async (student: UBCOuserParam, courseCode: string) =>
      this.req(
        'POST',
        `/api/v1/courses/enroll_by_invite_code/${courseCode}`,
        undefined,
        student,
      ),
    getOrganizationCourses: async (organizationId: number) =>
      this.req('GET', `/api/v1/courses/${organizationId}/organization_courses`),
    get: async (courseId: number) =>
      this.req('GET', `/api/v1/courses/${courseId}`, GetCourseResponse),
    getUserInfo: async (
      courseId: number,
      page: number,
      role?: Role | 'staff',
      search?: string,
    ): Promise<GetCourseUserInfoResponse> =>
      this.req(
        'GET',
        `/api/v1/courses/${courseId}/get_user_info/${page}/${role}${
          search ? `?search=${search}` : ''
        }`,
      ),
    withdrawCourse: async (courseId: number): Promise<void> =>
      this.req(
        'DELETE',
        `/api/v1/courses/${courseId}/withdraw_course`,
        undefined,
      ),
    editCourseInfo: async (
      courseId: number,
      params: EditCourseInfoParams,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/courses/${courseId}/edit_course`,
        undefined,
        params,
      ),
    getTACheckinTimes: async (
      courseId: number,
      startDate: string,
      endDate: string,
    ): Promise<TACheckinTimesResponse> =>
      this.req(
        'GET',
        `/api/v1/courses/${courseId}/ta_check_in_times`,
        TACheckinTimesResponse,
        {},
        { startDate, endDate },
      ),
    getLimitedCourseResponse: async (
      courseId: number,
      code: string,
    ): Promise<GetLimitedCourseResponse> =>
      this.req(
        'GET',
        `/api/v1/courses/limited/${courseId}/${code}`,
        GetLimitedCourseResponse,
      ),
    setCourseInviteRedirectCookie: async (
      courseId: number,
      code: string,
    ): Promise<void> =>
      this.req('POST', `/api/v1/courses/redirect_cookie/${courseId}/${code}`),
    updateUserRole: async (
      courseId: number,
      userId: number,
      role: string,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/courses/${courseId}/update_user_role/${userId}/${role}`,
      ),
    setCourseFeature: async (
      courseId: number,
      feature: string,
      value: boolean,
    ): Promise<void> =>
      this.req('PATCH', `/api/v1/courses/${courseId}/features`, undefined, {
        feature,
        value,
      }),
    getCourseFeatures: async (
      courseId: number,
    ): Promise<CourseSettingsResponse> =>
      this.req('GET', `/api/v1/courses/${courseId}/features`),
    getAllStudentsNotInQueue: async (
      courseId: number,
      withATaskQuestion?: boolean,
    ): Promise<{ name: string; id: number }[]> =>
      this.req(
        'GET',
        `/api/v1/courses/${courseId}/students_not_in_queue?with_a_task_question=${!!withATaskQuestion}`,
        undefined,
      ),
    getAllQuestionTypes: async (courseId: number): Promise<QuestionType[]> =>
      this.req('GET', `/api/v1/courses/${courseId}/question_types`),
    getAllQueueInvites: async (courseId: number): Promise<QueueInvite[]> =>
      this.req('GET', `/api/v1/courses/${courseId}/queue_invites`),
    updateTANotes: async (courseId: number, TAid: number, notes: string) =>
      this.req(
        'PATCH',
        `/api/v1/courses/${courseId}/set_ta_notes/${TAid}`,
        undefined,
        {
          notes,
        },
      ),
    createClone: async (
      courseId: number,
      toClone: CourseCloneAttributes,
    ): Promise<UserCourse | null> => {
      return this.req(
        'POST',
        `/api/v1/courses/${courseId}/clone_course`,
        undefined,
        toClone,
      );
    },
    toggleFavourited: async (courseId: number) => {
      return this.req('PATCH', `/api/v1/courses/${courseId}/toggle_favourited`);
    },
    exportToolUsage: async (
      courseId: number,
      includeQueueQuestions: boolean = true,
      includeAnytimeQuestions: boolean = true,
      includeChatbotInteractions: boolean = true,
      groupBy: 'day' | 'week' = 'week',
    ): Promise<ToolUsageExportData[]> => {
      const queryParams = new URLSearchParams({
        includeQueueQuestions: includeQueueQuestions.toString(),
        includeAnytimeQuestions: includeAnytimeQuestions.toString(),
        includeChatbotInteractions: includeChatbotInteractions.toString(),
        groupBy,
      });

      return this.req(
        'GET',
        `/api/v1/courses/${courseId}/export-tool-usage?${queryParams.toString()}`,
        undefined,
      );
    },
  };
  profInvites = {
    accept: async (
      piid: number,
      body: AcceptProfInviteParams,
    ): Promise<string> =>
      // returns the url to redirect to
      this.req('POST', `/api/v1/prof_invites/accept/${piid}`, undefined, body),
    getDetails: async (piid: number): Promise<GetProfInviteDetailsResponse> =>
      this.req('GET', `/api/v1/prof_invites/details/${piid}`),
    getAll: async (
      orgId: number,
      courseId?: number,
    ): Promise<GetProfInviteResponse[]> =>
      // note to self: In order to use the response class for arrays (so that dates get auto-deserialized),
      // we need to pass in the class[] as the generic type for req (see example below).
      this.req<GetProfInviteResponse[]>(
        'GET',
        `/api/v1/prof_invites/all/${orgId}`,
        GetProfInviteResponse,
        undefined,
        { courseId },
      ),
    create: async (
      orgId: number,
      body: CreateProfInviteParams,
    ): Promise<GetProfInviteResponse> =>
      this.req('POST', `/api/v1/prof_invites/${orgId}`, undefined, body),
    delete: async (orgId: number, piid: number): Promise<void> =>
      this.req('DELETE', `/api/v1/prof_invites/${orgId}/${piid}`),
  };
  mail = {
    resendVerificationCode: async () =>
      this.request('POST', '/api/v1/mail/registration/resend'),
  };
  emailNotification = {
    get: async (): Promise<MailServiceWithSubscription[]> =>
      this.req('GET', `/api/v1/mail-services`),
    update: async (
      mailServiceId: number,
      isSubscribed: boolean,
    ): Promise<UserMailSubscription> => {
      return this.req(
        'PATCH',
        `/api/v1/mail-services/${mailServiceId}`,
        undefined,
        { isSubscribed },
      );
    },
  };
  studentTaskProgress = {
    getAssignmentProgress: async (
      userId: number,
      courseId: number,
      assignmentName: string,
    ): Promise<StudentAssignmentProgress> =>
      this.req(
        'GET',
        `/api/v1/studentTaskProgress/student/${userId}/${courseId}/${assignmentName}`,
      ),
    getAllAssignmentProgressForQueue: async (
      queueId: number,
      courseId: number,
      assignmentName: string,
    ): Promise<AllStudentAssignmentProgress> =>
      this.req(
        'GET',
        `/api/v1/studentTaskProgress/queue/${queueId}/${courseId}/${assignmentName}`,
      ),
    getAllTaskProgressForCourse: async (
      courseId: number,
    ): Promise<StudentTaskProgressWithUser[]> =>
      this.req('GET', `/api/v1/studentTaskProgress/course/${courseId}`),
  };
  taStatus = {
    checkMeIn: async (
      courseId: number,
      qid: number,
    ): Promise<TAUpdateStatusResponse> =>
      this.req('POST', `/api/v1/courses/${courseId}/checkin/${qid}`),
    checkMeOut: async (
      courseId: number,
      qid?: number,
    ): Promise<TACheckoutResponse> => {
      if (qid) {
        return this.req(
          'DELETE',
          `/api/v1/courses/${courseId}/checkout/${qid}`,
        );
      } else {
        return this.req('DELETE', `/api/v1/courses/${courseId}/checkout_all`);
      }
    },
    setExtraStatus: async (
      courseId: number,
      qid: number,
      status: ExtraTAStatus | null,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/courses/${courseId}/ta_status/${qid}`,
        undefined,
        { status },
      ),
  };
  asyncQuestions = {
    get: async (cid: number): Promise<GetAsyncQuestionsResponse> =>
      this.req('GET', `/api/v1/asyncQuestions/${cid}`, undefined),
    create: async (body: CreateAsyncQuestions, cid: number): Promise<void> =>
      this.req('POST', `/api/v1/asyncQuestions/${cid}`, undefined, body),
    studentUpdate: async (
      qid: number,
      body: UpdateAsyncQuestions,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/asyncQuestions/student/${qid}`,
        undefined,
        body,
      ),
    facultyUpdate: async (
      qid: number,
      body: UpdateAsyncQuestions,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/asyncQuestions/faculty/${qid}`,
        undefined,
        body,
      ),
    vote: async (
      qid: number,
      vote: number,
    ): Promise<{ questionSumVotes: number; vote: number }> =>
      this.req(
        'POST',
        `/api/v1/asyncQuestions/vote/${qid}/${vote}`,
        undefined,
        {
          vote,
        },
      ),
    comment: async (
      questionId: number,
      body: AsyncQuestionCommentParams,
    ): Promise<AsyncQuestionComment[]> =>
      this.req(
        'POST',
        `/api/v1/asyncQuestions/comment/${questionId}`,
        undefined,
        body,
      ),
    deleteComment: async (
      questionId: number,
      commentId: number,
    ): Promise<AsyncQuestionComment> =>
      this.req(
        'DELETE',
        `/api/v1/asyncQuestions/comment/${questionId}/${commentId}`,
        AsyncQuestionComment,
      ),
    updateComment: async (
      questionId: number,
      commentId: number,
      body: AsyncQuestionCommentParams,
    ): Promise<AsyncQuestionComment[]> =>
      this.req(
        'PATCH',
        `/api/v1/asyncQuestions/comment/${questionId}/${commentId}`,
        undefined,
        body,
      ),
    endorseComment: async (
      questionId: number,
      commentId: number,
      body: AsyncQuestionCommentEndorseParams,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/asyncQuestions/comment/${questionId}/${commentId}/endorse`,
        undefined,
        body,
      ),
    getUnreadAsyncCount: async (
      courseId: number,
    ): Promise<UnreadAsyncQuestionResponse> =>
      this.req('GET', `/api/v1/asyncQuestions/unread_async_count/${courseId}`),
    updateUnreadAsyncCount: async (courseId: number): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/asyncQuestions/unread_async_count/${courseId}`,
      ),
  };
  questions = {
    index: async (queueId: number) =>
      this.req<ListQuestionsResponse>(
        'GET',
        `/api/v1/queues/${queueId}/questions`,
        ListQuestionsResponse,
      ),
    create: async (params: CreateQuestionParams, queueId: number) =>
      this.req(
        'POST',
        `/api/v1/questions/${queueId}`,
        CreateQuestionResponse,
        params,
      ),
    TAcreate: async (
      params: CreateQuestionParams,
      queueId: number,
      userId: number,
    ) =>
      this.req(
        'POST',
        `/api/v1/questions/TAcreate/${queueId}/${userId}`,
        CreateQuestionResponse,
        params,
      ),
    getAllQuestions: async (cid: number): Promise<questions[]> =>
      this.req('GET', `/api/v1/questions/allQuestions/${cid}`, undefined),
    update: async (
      questionId: number,
      params: UpdateQuestionParams,
    ): Promise<UpdateQuestionResponse> =>
      this.req(
        'PATCH',
        `/api/v1/questions/${questionId}`,
        UpdateQuestionResponse,
        params,
      ),
    notify: async (questionId: number): Promise<void> =>
      this.req('POST', `/api/v1/questions/${questionId}/notify`),
  };
  questionType = {
    getQuestionTypes: async (
      courseId: number,
      queueId: number | null,
    ): Promise<QuestionType[]> => {
      try {
        return await this.req(
          'GET',
          `/api/v1/questionType/${courseId}/${queueId}`,
          undefined,
        );
      } catch (_) {
        return [];
      }
    },
    addQuestionType: async (
      courseId: number,
      body: QuestionTypeParams,
    ): Promise<string> =>
      this.req('POST', `/api/v1/questionType/${courseId}`, undefined, body),
    deleteQuestionType: async (
      courseId: number,
      questionTypeId: number,
    ): Promise<string> =>
      this.req('DELETE', `/api/v1/questionType/${courseId}/${questionTypeId}`),
    updateQuestionType: async (
      courseId: number,
      questionTypeId: number,
      body: QuestionTypeParams,
    ): Promise<string> =>
      this.req(
        'PATCH',
        `/api/v1/questionType/${courseId}/${questionTypeId}`,
        undefined,
        body,
      ),
  };
  calendar = {
    addCalendar: async (body: Calendar, cid: number): Promise<Calendar> =>
      this.req('POST', `/api/v1/calendar/add_event/${cid}`, undefined, body),
    getEvents: async (cid: number): Promise<Calendar[]> =>
      this.req('GET', `/api/v1/calendar/${cid}`),
    deleteEvent: async (eventId: number, cid: number): Promise<Calendar> =>
      this.req('DELETE', `/api/v1/calendar/${eventId}/${cid}/delete`),
    patchEvent: async (
      eventId: number,
      body: Partial<Calendar>,
      cid: number,
    ): Promise<Calendar> =>
      this.req('PATCH', `/api/v1/calendar/${eventId}/${cid}`, undefined, body),
    adminOnly: {
      resetCronJobs: async (): Promise<void> =>
        this.req('POST', `/api/v1/calendar/reset_cron_jobs`),
    },
  };

  queues = {
    get: async (queueId: number): Promise<GetQueueResponse> =>
      this.req('GET', `/api/v1/queues/${queueId}`, GetQueueResponse),
    update: async (queueId: number, params: UpdateQueueParams): Promise<void> =>
      this.req('PATCH', `/api/v1/queues/${queueId}`, undefined, params),
    clean: async (queueId: number): Promise<void> =>
      this.req('POST', `/api/v1/queues/${queueId}/clean`),
    disable: async (queueId: number): Promise<void> =>
      this.req('DELETE', `/api/v1/queues/${queueId}`),
    updateConfig: async (
      queueId: number,
      config: QueueConfig,
    ): Promise<setQueueConfigResponse> =>
      this.req('PATCH', `/api/v1/queues/${queueId}/config`, undefined, config),
    createQueue: async (
      courseId: number,
      room: string,
      type: QueueTypes,
      isProfessorQueue: boolean,
      notes: string,
      config: QueueConfig,
    ): Promise<TAUpdateStatusResponse> =>
      this.req(
        'POST',
        `/api/v1/courses/${courseId}/create_queue/${room}`,
        QueuePartial,
        { notes, type, isProfessorQueue, config },
      ),
  };

  queueInvites = {
    create: async (queueId: number): Promise<string> =>
      this.req('POST', `/api/v1/queueInvites/${queueId}`),
    delete: async (queueId: number): Promise<void> =>
      this.req('DELETE', `/api/v1/queueInvites/${queueId}`),
    update: async (queueId: number, body: QueueInviteParams): Promise<void> =>
      this.req('PATCH', `/api/v1/queueInvites/${queueId}`, undefined, body),
    get: async (queueId: number, code: string): Promise<PublicQueueInvite> =>
      this.req('GET', `/api/v1/queueInvites/${queueId}/${code}`),
    getQuestions: async (
      queueId: number,
      code: string,
    ): Promise<ListQuestionsResponse> =>
      this.req('GET', `/api/v1/queueInvites/${queueId}/${code}/questions`),
    getQueue: async (
      queueId: number,
      code: string,
    ): Promise<GetQueueResponse> =>
      this.req('GET', `/api/v1/queueInvites/${queueId}/${code}/queue`),
  };

  queueChats = {
    get: async (
      queueId: number,
      questionId: number,
      staffId: number,
    ): Promise<GetQueueChatResponse> =>
      this.req(
        'GET',
        `/api/v1/queueChats/${queueId}/${questionId}/${staffId}`,
        GetQueueChatResponse,
      ),
    startQueueChat: async (
      queueId: number,
      questionId: number,
      staffId: number,
    ): Promise<QueueChatPartial> =>
      this.req(
        'POST',
        `/api/v1/queueChats/${queueId}/${questionId}/${staffId}`,
        QueueChatPartial,
      ),
    getMyQueueChats: async (queueId: number): Promise<GetQueueChatsResponse> =>
      this.req('GET', `/api/v1/queueChats/${queueId}`),
    sendMessage: async (
      queueId: number,
      questionId: number,
      staffId: number,
      message: string,
    ): Promise<void> => {
      await this.req(
        'PATCH',
        `/api/v1/queueChats/${queueId}/${questionId}/${staffId}`,
        undefined,
        { message },
      );
    },
  };

  notif = {
    desktop: {
      credentials: async (): Promise<string> =>
        this.req('GET', '/api/v1/notifications/desktop/credentials'),
      register: async (
        payload: DesktopNotifBody,
      ): Promise<DesktopNotifPartial> =>
        this.req(
          'POST',
          `/api/v1/notifications/desktop/device`,
          DesktopNotifPartial,
          payload,
        ),
      unregister: async (deviceId: number): Promise<string> =>
        this.req(
          'DELETE',
          `/api/v1/notifications/desktop/device/${deviceId}`,
          undefined,
        ),
    },
  };
  seeds = {
    delete: async () => this.req('GET', `/api/v1/seeds/delete`),
    create: async () => this.req('GET', `/api/v1/seeds/create`),
    fillQueue: async () => this.req('GET', `/api/v1/seeds/fill_queue`),
    fillAnytimeQuestions: async () =>
      this.req('GET', `/api/v1/seeds/fill_anytime_questions`),
    createMailServices: async (): Promise<string> =>
      this.req('POST', `/api/v1/seeds/mail-services`),
    exportBackup: async (): Promise<string> =>
      this.req('POST', `/api/v1/seeds/backup/export`),
    loadBackup: async (): Promise<string> =>
      this.req('POST', `/api/v1/seeds/backup/load`),
    migrateWithBackup: async (migrationName: string): Promise<string> =>
      this.req('POST', `/api/v1/seeds/backup/migrate`, undefined, {
        migrationName,
      }),
  };
  semesters = {
    get: async (oid: number): Promise<SemesterPartial[]> =>
      this.req('GET', `/api/v1/semesters/${oid}`),
    create: async (
      oid: number,
      body: SemesterPartial,
    ): Promise<SemesterPartial> =>
      this.req('POST', `/api/v1/semesters/${oid}`, SemesterPartial, body),
    edit: async (
      oid: number,
      semesterId: number,
      body: SemesterPartial,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/semesters/${oid}/${semesterId}`,
        undefined,
        body,
      ),
    delete: async (oid: number, semesterId: number): Promise<void> =>
      this.req('DELETE', `/api/v1/semesters/${oid}/${semesterId}`),
  };
  insights = {
    get: async (
      courseId: number,
      insightName: string,
      params: InsightParamsType,
    ): Promise<GetInsightOutputResponse> => {
      return this.req(
        'GET',
        `/api/v1/insights/${courseId}/${insightName}`,
        undefined,
        undefined,
        params,
      );
    },
    list: async (): Promise<ListInsightsResponse> =>
      this.req('GET', `/api/v1/insights/list`),
    toggleOn: async (insightName: string): Promise<void> =>
      this.req('PATCH', `/api/v1/insights`, undefined, { insightName }),
    toggleOff: async (insightName: string): Promise<void> =>
      this.req('DELETE', `/api/v1/insights`, undefined, { insightName }),
    getPresets: async (courseId: number): Promise<InsightDashboardPartial[]> =>
      this.req(
        'GET',
        `/api/v1/insights/${courseId}/dashboard`,
        undefined,
        undefined,
      ),
    createOrUpdatePreset: async (
      courseId: number,
      insights: InsightDetail,
      name?: string,
    ): Promise<InsightDashboardPartial[]> =>
      this.req(
        'POST',
        `/api/v1/insights/${courseId}/dashboard/create`,
        undefined,
        { name, insights },
      ),
    removePreset: async (
      courseId: number,
      name?: string,
    ): Promise<InsightDashboardPartial[]> =>
      this.req(
        'DELETE',
        `/api/v1/insights/${courseId}/dashboard/remove`,
        undefined,
        {
          name,
        },
      ),
  };

  alerts = {
    // Note that there's also a GET /sse endpoint, but that's to be used with an EventSource (1-way websocket to let server send new alerts to frontend)
    markReadAllFeed: async (): Promise<void> =>
      this.req('PATCH', `/api/v1/alerts/mark-read-all-feed`),
    getMyFeedAlerts: async (
      courseId: number = -1,
      limit?: number,
      offset?: number,
    ): Promise<GetPageOfFeedAlerts> =>
      this.req<GetPageOfFeedAlerts>(
        'GET',
        `/api/v1/alerts/feed`,
        GetPageOfFeedAlerts,
        undefined,
        {
          courseId: String(courseId),
          ...(limit !== undefined ? { limit: String(limit) } : {}),
          ...(offset !== undefined ? { offset: String(offset) } : {}),
        },
      ),
    getMyInitialAlerts: async (
      courseId: number = -1,
    ): Promise<GetInitialAlertsResponse> =>
      this.req<GetInitialAlertsResponse>(
        'GET',
        `/api/v1/alerts/initial`,
        GetInitialAlertsResponse,
        undefined,
        {
          courseId: String(courseId),
        },
      ),
    create: async (params: CreateAlertParams): Promise<CreateAlertResponse> =>
      this.req(
        'POST',
        `/api/v1/alerts/create-alert/${params.courseId}`,
        CreateAlertResponse,
        params,
      ),
    close: async (alertId: number): Promise<Alert> =>
      this.req<Alert>('PATCH', `/api/v1/alerts/${alertId}`, Alert),
    adminOnly: {
      create: async (
        params: CreateAlertAdminRequest,
      ): Promise<CreateAlertAdminResponse> =>
        this.req<CreateAlertAdminResponse>(
          'POST',
          `/api/v1/alerts/admin-notice`,
          CreateAlertAdminResponse,
          params,
        ),
      get: async (): Promise<GetAdminNoticeAlert[]> =>
        this.req<GetAdminNoticeAlert[]>(
          'GET',
          `/api/v1/alerts/admin-notice`,
          GetAdminNoticeAlert,
        ),
      delete: async (
        queryParams: DeleteAdminNoticeRequest,
      ): Promise<DeleteAdminNoticeResponse> =>
        this.req(
          'DELETE',
          `/api/v1/alerts/admin-notice`,
          DeleteAdminNoticeResponse,
          undefined,
          queryParams,
        ),
    },
  };

  organizations = {
    getOrganizations: async (): Promise<OrganizationResponse[]> =>
      this.req('GET', `/api/v1/organization`),
    updateCourse: async (
      organizationId: number,
      courseId: number,
      body: UpdateOrganizationCourseDetailsParams,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/organization/${organizationId}/update_course/${courseId}`,
        undefined,
        body,
      ),
    createCourse: async (
      oid: number,
      body: UpdateOrganizationCourseDetailsParams,
    ): Promise<CreateCourseResponse> =>
      this.req(
        'POST',
        `/api/v1/organization/${oid}/create_course`,
        undefined,
        body,
      ),
    getCourse: async (
      organizationId: number,
      courseId: number,
    ): Promise<OrganizationCourseResponse> =>
      this.req(
        'GET',
        `/api/v1/organization/${organizationId}/get_course/${courseId}`,
      ),
    updateCourseAccess: async (
      organizationId: number,
      courseId: number,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/organization/${organizationId}/update_course_access/${courseId}`,
      ),
    deleteCourse: async (
      organizationId: number,
      courseId: number,
    ): Promise<void> =>
      this.req(
        'DELETE',
        `/api/v1/organization/${organizationId}/delete_course/${courseId}`,
      ),
    updateAccess: async (
      organizationId: number,
      userId: number,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/organization/${organizationId}/update_account_access/${userId}`,
      ),
    dropUserCourses: async (
      organizationId: number,
      userId: number,
      body: number[],
    ): Promise<void> =>
      this.req(
        'DELETE',
        `/api/v1/organization/${organizationId}/drop_user_courses/${userId}`,
        undefined,
        body,
      ),
    deleteProfilePicture: async (
      organizationId: number,
      userId: number,
    ): Promise<void> =>
      this.req(
        'DELETE',
        `/api/v1/organization/${organizationId}/delete_profile_picture/${userId}`,
      ),
    patchUserInfo: async (
      organizatonId: number,
      userId: number,
      body: UpdateProfileParams,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/organization/${organizatonId}/edit_user/${userId}`,
        undefined,
        body,
      ),
    addMember: async (userId: number, organizationId: number): Promise<void> =>
      this.req(
        'POST',
        `/api/v1/organization/${organizationId}/add_member/${userId}`,
      ),
    updateOrganizationUserRole: async (
      organizationId: number,
      body: UpdateOrganizationUserRole,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/organization/${organizationId}/update_user_role`,
        undefined,
        body,
      ),
    patch: async (
      organizationId: number,
      body: UpdateOrganizationDetailsParams,
    ): Promise<void> =>
      this.req(
        'PATCH',
        `/api/v1/organization/${organizationId}/update`,
        undefined,
        body,
      ),
    getStats: async (
      organizationId: number,
    ): Promise<OrganizationStatsResponse> =>
      this.req('GET', `/api/v1/organization/${organizationId}/stats`),
    get: async (organizationId: number): Promise<GetOrganizationResponse> =>
      this.req('GET', `/api/v1/organization/${organizationId}`),
    getUser: async (
      organizationId: number,
      userId: number,
    ): Promise<GetOrganizationUserResponse> =>
      this.req(
        'GET',
        `/api/v1/organization/${organizationId}/get_user/${userId}`,
      ),
    getUsers: async (
      organizationId: number,
      page: number,
      search?: string,
    ): Promise<GetOrganizationUsersPaginatedResponse> =>
      this.req(
        'GET',
        `/api/v1/organization/${organizationId}/get_users/${page}${
          search ? `?search=${search}` : ''
        }`,
      ),
    getCourses: async (
      organizationId: number,
      page?: number,
      search?: string,
    ): Promise<CourseResponse[]> =>
      this.req(
        'GET',
        `/api/v1/organization/${organizationId}/get_courses/${page ?? -1}${
          search ? `?search=${search}` : ''
        }`,
      ),
    getProfessors: async (
      organizationId: number,
      courseId?: number,
    ): Promise<OrganizationProfessor[]> =>
      this.req(
        'GET',
        `/api/v1/organization/${organizationId}/get_professors/${courseId ?? '0'}`,
      ),
    batchCloneCourses: async (
      organizationId: number,
      body: BatchCourseCloneAttributes,
    ): Promise<string> =>
      this.req(
        'POST',
        `/api/v1/organization/${organizationId}/clone_courses`,
        undefined,
        body,
      ),
    resetChatbotTokenLimit: async (organizationId: number): Promise<string> =>
      this.req(
        'POST',
        `/api/v1/organization/${organizationId}/reset_chat_token_limit`,
      ),
    getOrganizationSettings: async (
      organizationId: number,
    ): Promise<OrganizationSettingsResponse> =>
      this.req(
        'GET',
        `/api/v1/organization/${organizationId}/settings`,
        undefined,
        undefined,
      ),
    setOrganizationSetting: async (
      organizationId: number,
      setting: string,
      value: boolean,
    ): Promise<OrganizationSettingsResponse> =>
      this.req(
        'PATCH',
        `/api/v1/organization/${organizationId}/settings`,
        undefined,
        {
          setting,
          value,
        },
      ),
    getOrganizationRoleHistory: async (
      organizationId: number,
      page: number,
      searchFilters: OrganizationRoleHistoryFilter,
    ): Promise<OrganizationRoleHistoryResponse> =>
      this.req(
        'GET',
        `/api/v1/organization/${organizationId}/role_history/${page}`,
        undefined,
        undefined,
        searchFilters,
      ),
  };

  lmsIntegration = {
    getOrganizationIntegrations: async (
      organizationId: number,
    ): Promise<LMSOrganizationIntegrationPartial[]> =>
      this.req('GET', `/api/v1/lms/org/${organizationId}`),
    upsertOrganizationIntegration: async (
      organizationId: number,
      props: UpsertLMSOrganizationParams,
    ): Promise<string> =>
      this.req(
        'POST',
        `/api/v1/lms/org/${organizationId}/upsert`,
        undefined,
        props,
      ),
    removeOrganizationIntegration: async (
      organizationId: number,
      props: RemoveLMSOrganizationParams,
    ): Promise<string> =>
      this.req(
        'DELETE',
        `/api/v1/lms/org/${organizationId}/remove`,
        undefined,
        props,
      ),
    getCourseOrganizationIntegrations: async (
      courseId: number,
    ): Promise<LMSOrganizationIntegrationPartial[]> =>
      this.req('GET', `/api/v1/lms/course/${courseId}/integrations`),
    getCourseIntegration: async (
      courseId: number,
    ): Promise<LMSCourseIntegrationPartial> =>
      this.req('GET', `/api/v1/lms/course/${courseId}`),
    upsertCourseIntegration: async (
      courseId: number,
      props: UpsertLMSCourseParams,
    ): Promise<string> =>
      this.req(
        'POST',
        `/api/v1/lms/course/${courseId}/upsert`,
        undefined,
        props,
      ),
    removeCourseIntegration: async (
      courseId: number,
    ): Promise<string | undefined> =>
      this.req('DELETE', `/api/v1/lms/course/${courseId}/remove`),
    getCourse: async (courseId: number): Promise<LMSCourseAPIResponse> =>
      this.req('GET', `/api/v1/lms/${courseId}`),
    getStudents: async (courseId: number): Promise<string[]> =>
      this.req('GET', `/api/v1/lms/${courseId}/students`),
    getAssignments: async (courseId: number): Promise<LMSAssignment[]> =>
      this.req('GET', `/api/v1/lms/${courseId}/assignments`),
    getAnnouncements: async (courseId: number): Promise<LMSAnnouncement[]> =>
      this.req('GET', `/api/v1/lms/${courseId}/announcements`),
    getPages: async (courseId: number): Promise<LMSPage[]> =>
      this.req('GET', `/api/v1/lms/${courseId}/pages`),
    getFiles: async (courseId: number): Promise<LMSFile[]> =>
      this.req('GET', `/api/v1/lms/${courseId}/files`),
    getQuizzes: async (courseId: number): Promise<LMSQuiz[]> =>
      this.req('GET', `/api/v1/lms/${courseId}/quizzes`),
    toggleSync: async (courseId: number): Promise<string> =>
      this.req('POST', `/api/v1/lms/${courseId}/sync`),
    forceSync: async (courseId: number): Promise<LMSSyncDocumentsResult> =>
      this.req('POST', `/api/v1/lms/${courseId}/sync/force`),
    clearDocuments: async (courseId: number): Promise<string> =>
      this.req('DELETE', `/api/v1/lms/${courseId}/sync/clear`),
    toggleSyncAssignment: async (
      courseId: number,
      assignmentId: number,
      assignment: LMSAssignment,
    ): Promise<string> =>
      this.req(
        'POST',
        `/api/v1/lms/${courseId}/sync/assignment/${assignmentId}/toggle`,
        undefined,
        assignment,
      ),
    toggleSyncAnnouncement: async (
      courseId: number,
      announcementId: number,
      announcement: LMSAnnouncement,
    ): Promise<string> =>
      this.req(
        'POST',
        `/api/v1/lms/${courseId}/sync/announcement/${announcementId}/toggle`,
        undefined,
        announcement,
      ),
    toggleSyncPage: async (
      courseId: number,
      pageId: number,
      page: LMSPage,
    ): Promise<string> =>
      this.req(
        'POST',
        `/api/v1/lms/${courseId}/sync/page/${pageId}/toggle`,
        undefined,
        page,
      ),
    toggleSyncFile: async (
      courseId: number,
      fileId: number,
      file: LMSFile,
    ): Promise<string> =>
      this.req(
        'POST',
        `/api/v1/lms/${courseId}/sync/file/${fileId}/toggle`,
        undefined,
        file,
      ),
    toggleSyncQuiz: async (
      courseId: number,
      quizId: number,
      quiz: LMSQuiz,
    ): Promise<string> =>
      this.req(
        'POST',
        `/api/v1/lms/${courseId}/sync/quiz/${quizId}/toggle`,
        undefined,
        quiz,
      ),
    updateQuizAccessLevel: async (
      courseId: number,
      quizId: number,
      accessLevel: LMSQuizAccessLevel,
    ): Promise<string> =>
      this.req(
        'POST',
        `/api/v1/lms/${courseId}/quiz/${quizId}/access-level`,
        undefined,
        { accessLevel },
      ),
    getQuizContentPreview: async (
      courseId: number,
      quizId: number,
      accessLevel: LMSQuizAccessLevel,
    ): Promise<{ content: string }> =>
      this.req(
        'GET',
        `/api/v1/lms/${courseId}/quiz/${quizId}/preview/${accessLevel}`,
      ),
    bulkUpdateQuizSync: async (
      courseId: number,
      action: 'enable' | 'disable',
      quizIds?: number[],
    ): Promise<string> =>
      this.req('POST', `/api/v1/lms/${courseId}/quizzes/bulk-sync`, undefined, {
        action,
        quizIds,
      }),
    updateSelectedResourceTypes: async (
      courseId: number,
      selectedResourceTypes: string[],
    ): Promise<string> =>
      this.req('POST', `/api/v1/lms/course/${courseId}/resources`, undefined, {
        selectedResourceTypes,
      }),
    getOrganizationAccessTokens: async (
      organizationId: number,
      platform?: LMSIntegrationPlatform,
    ): Promise<LMSToken[]> =>
      this.req(
        'GET',
        `/api/v1/lms/org/${organizationId}/token${platform != undefined ? `?platform=${platform}` : ''}`,
      ),
    deleteAccessToken: async (tokenId: number): Promise<boolean> =>
      this.req('DELETE', `/api/v1/lms/oauth2/token/${tokenId}`),
    canGenerate: async (platform: LMSIntegrationPlatform): Promise<boolean> =>
      this.req('GET', `/api/v1/lms/oauth2/can_generate?platform=${platform}`),
    getAccessTokens: async (
      platform?: LMSIntegrationPlatform,
    ): Promise<LMSToken[]> =>
      this.req(
        'GET',
        `/api/v1/lms/oauth2/token${platform != undefined ? `?platform=${platform}` : ''}`,
      ),
    getUserCourses: async (tokenId: number): Promise<LMSCourseAPIResponse[]> =>
      this.req('GET', `/api/v1/lms/course/list/${tokenId}`),
    redirectAuthUrl: (
      platform?: LMSIntegrationPlatform,
      courseId?: number,
      fromLti?: boolean,
    ): string => {
      const qry = new URLSearchParams();
      if (platform) qry.set('platform', String(platform));
      if (courseId) qry.set('courseId', String(courseId));
      if (fromLti) qry.set('fromLti', String(fromLti));
      return `/api/v1/lms/oauth2/authorize${qry.size > 0 ? '?' + qry.toString() : ''}`;
    },
    testIntegration: async (
      courseId: number,
      props: TestLMSIntegrationParams,
    ): Promise<LMSApiResponseStatus> =>
      this.req('POST', `/api/v1/lms/${courseId}/test`, undefined, props),
  };

  lti = {
    auth: {
      shibboleth: (organizationId: any, _redirectUrl?: string | null) => {
        // In dev, use the mock SSO controller instead of the real shibboleth endpoint
        if (!isProd()) {
          return `/api/v1/lti/auth/dev-sso/login/${organizationId}`;
        }
        return `/api/v1/lti/auth/shibboleth/${organizationId}`;
      },
      requestPasswordReset: async (
        passwordResetData: PasswordRequestResetBody,
      ) =>
        this.request(
          'POST',
          '/api/v1/lti/auth/password/reset',
          passwordResetData,
        ),
      registerAccount: async (registerData: AccountRegistrationParams) =>
        this.request('POST', '/api/v1/lti/auth/register', registerData),
      verifyEmail: async (
        body: ValidateEmailTokenRequest,
      ): Promise<AxiosResponse<ValidateEmailTokenResponse>> =>
        this.request('POST', '/api/v1/lti/auth/registration/verify', body),
      loginWithGoogle: async (organizationId: number) =>
        this.request('GET', `/api/v1/lti/auth/link/google/${organizationId}`),
      entry: (params: URLSearchParams) =>
        `/api/v1/lti/auth/entry${params.size > 0 ? '?' + params.toString() : ''}`,
    },
    admin: {
      assignOrganization: async (
        id: string,
        organizationId: number | null,
      ): Promise<void> =>
        this.req(
          'PATCH',
          `/api/v1/lti/platform/${id}/organization`,
          undefined,
          { organizationId },
        ),
      getPlatforms: async (): Promise<LtiPlatform[]> =>
        this.req('GET', '/api/v1/lti/platform'),
      getPlatform: async (id: string): Promise<LtiPlatform> =>
        this.req('GET', `/api/v1/lti/platform/${id}`),
      createPlatform: async (params: CreateLtiPlatform): Promise<LtiPlatform> =>
        this.req('POST', '/api/v1/lti/platform', undefined, params),
      updatePlatform: async (
        id: string,
        params: UpdateLtiPlatform,
      ): Promise<LtiPlatform> =>
        this.req('PATCH', `/api/v1/lti/platform/${id}`, undefined, params),
      deletePlatform: async (id: string): Promise<void> =>
        this.req('DELETE', `/api/v1/lti/platform/${id}`),
      togglePlatform: async (id: string): Promise<LtiPlatform> =>
        this.req('PATCH', `/api/v1/lti/platform/${id}/toggle`),
      checkRegistration: async (id: string): Promise<LtiPlatform> =>
        this.req('GET', `/api/v1/lti/platform/${id}/registration`),
    },
    deepLink: {
      getQuestions: async (ltik: string): Promise<EmbeddableQuestion[]> =>
        this.req(
          'GET',
          '/api/v1/lti/deep-link/questions',
          undefined,
          undefined,
          {
            ltik,
          },
        ),
      selectAction: (ltik: string): string =>
        `/api/v1/lti/deep-link/selection?ltik=${encodeURIComponent(ltik)}`,
    },
    embeddableQuestion: {
      create: async (
        courseId: number,
        body: UpsertEmbeddableQuestionParams,
      ): Promise<EmbeddableQuestion> =>
        this.req(
          'POST',
          `/api/v1/lti/embeddable-question/${courseId}`,
          undefined,
          body,
        ),
      getAll: async (courseId: number): Promise<EmbeddableQuestion[]> =>
        this.req('GET', `/api/v1/lti/embeddable-question/${courseId}`),
      getOne: async (
        courseId: number,
        questionId: number,
      ): Promise<StudentEmbeddableQuestion> =>
        this.req(
          'GET',
          `/api/v1/lti/embeddable-question/${courseId}/${questionId}`,
        ),
      getFeedback: async (
        courseId: number,
        questionId: number,
        responseText: string,
      ): Promise<EmbeddableQuestionFeedback> =>
        this.req(
          'POST',
          `/api/v1/lti/embeddable-question/${courseId}/${questionId}/feedback`,
          undefined,
          { responseText },
        ),
      update: async (
        courseId: number,
        questionId: number,
        body: UpsertEmbeddableQuestionParams,
      ): Promise<EmbeddableQuestion> =>
        this.req(
          'PATCH',
          `/api/v1/lti/embeddable-question/${courseId}/${questionId}`,
          undefined,
          body,
        ),
      delete: async (courseId: number, questionId: number): Promise<void> =>
        this.req(
          'DELETE',
          `/api/v1/lti/embeddable-question/${courseId}/${questionId}`,
        ),
      getUsageInsights: async (
        courseId: number,
        excludeSingleUseStudents: boolean,
      ): Promise<EmbeddableQuestionUsageInsights> =>
        this.req(
          'GET',
          `/api/v1/lti/embeddable-question/${courseId}/usage/insights`,
          undefined,
          undefined,
          { excludeSingleUseStudents },
        ),
      getUsageExport: async (
        courseId: number,
        includePersonalInfo: boolean,
      ): Promise<EmbeddableQuestionUsageExportRow[]> =>
        this.req(
          'GET',
          `/api/v1/lti/embeddable-question/${courseId}/usage/export`,
          undefined,
          undefined,
          { includePersonalInfo },
        ),
      /**
       * Semantically cluster a question's feedback reasons. The server lazily
       * backfills missing sentence embeddings, so the first request can take a
       * while; later requests are fast.
       */
      getReasonClusters: async (
        courseId: number,
        questionId: number,
      ): Promise<ReasonClusterResult> =>
        this.req(
          'GET',
          `/api/v1/lti/embeddable-question/${courseId}/usage/reason-clusters`,
          undefined,
          undefined,
          { questionId },
        ),
    },
    autograder: {
      getQuizzes: async (courseId: number): Promise<AutograderQuizOption[]> =>
        this.req(
          'GET',
          `/api/v1/lti/embeddable/autograder/${courseId}/quizzes`,
        ),
      getRuns: async (courseId: number): Promise<AutograderRunSummary[]> =>
        this.req('GET', `/api/v1/lti/embeddable/autograder/${courseId}/runs`),
      startRun: async (
        courseId: number,
        params: StartAutograderRunParams,
      ): Promise<StartAutograderRunResponse> =>
        this.req(
          'POST',
          `/api/v1/lti/embeddable/autograder/${courseId}/runs`,
          undefined,
          params,
        ),
      getPreview: async (
        courseId: number,
        params: StartAutograderRunParams,
      ): Promise<AutograderRunPreview> =>
        this.req(
          'POST',
          `/api/v1/lti/embeddable/autograder/${courseId}/runs/preview`,
          undefined,
          params,
        ),
      getGrades: async (
        courseId: number,
        runId: number,
      ): Promise<AutograderGradeExportRow[]> =>
        this.req(
          'GET',
          `/api/v1/lti/embeddable/autograder/${courseId}/runs/${runId}/grades`,
        ),
      getReport: async (
        courseId: number,
        runId: number,
      ): Promise<AutograderRunReport> =>
        this.req(
          'GET',
          `/api/v1/lti/embeddable/autograder/${courseId}/runs/${runId}/report`,
        ),
      cancelRun: async (
        courseId: number,
        runId: number,
      ): Promise<AutograderRunSummary> =>
        this.req(
          'POST',
          `/api/v1/lti/embeddable/autograder/${courseId}/runs/${runId}/cancel`,
        ),
    },
  };
}

/**
 * This is our main "API" that basically has function calls for all the endpoints in our backend.
 * TODO: Some of the ones here are old and should be removed, others are missing types, and the other Api files should be merged with this one.
 */
export const API = new APIClient(process.env.NEXT_PUBLIC_API_URL);

export async function fetchUserDetails(
  setProfile: React.Dispatch<SetStateAction<any | undefined>>,
  setErrorGettingUser?: React.Dispatch<SetStateAction<string | undefined>>,
  router?: AppRouterInstance,
  pathname?: string,
  onFinally?: () => any,
) {
  await API.profile
    .getUser()
    .then((userDetails) => {
      setProfile(userDetails);
    })
    .catch((error: AxiosError) => {
      if (setErrorGettingUser) {
        setErrorGettingUser(getErrorMessage(error));
      }
      if (error.status === 401) {
        router?.push(
          `/api/v1/logout${pathname ? `?redirect=${pathname}` : ''}`,
        );
      }
    })
    .finally(() => {
      if (onFinally) {
        onFinally();
      }
    });
}

/** Backoff for a 429. Numeric Retry-After is respected up to five seconds. */
function retryDelayMs(error: unknown, attempt: number): number {
  if (Axios.isAxiosError(error)) {
    const raw = error.response?.headers?.['retry-after'];
    const seconds = typeof raw === 'string' ? Number(raw) : Number.NaN;
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds * 1000, 5000);
    }
  }
  return 750 * (attempt + 1);
}
