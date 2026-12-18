import {
  AddChatbotQuestionParams,
  AddDocumentAggregateParams,
  AddDocumentChunkParams,
  ChatbotQuestionResponseChatbotDB,
  ChatbotSettings,
  ChatbotSettingsMetadata,
  ChatbotSettingsUpdateParams,
  UpdateChatbotQuestionParams,
  UpdateDocumentAggregateParams,
  UpdateDocumentChunkParams,
} from '@koh/common';
import { HttpException, HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';

// Outer envelope only: the grading boundary (validateGradePayload) validates
// the whole answer, including the human review reason, before persistence.
const feedbackResponseSchema = z.object({
  answer: z.unknown(),
  model: z.string().optional(),
});

const embeddingsResponseSchema = z.object({
  embeddings: z.array(z.array(z.number())),
});

/**
 * Question-specific values chatbot places in its grading system prompt.
 *
 * The matching runtime schema lives in the separate chatbot repo
 * (`src/types.ts` -> `FeedbackGradingInputSchema`). Keep the field names and
 * limits in sync; the chatbot rejects unknown or missing fields.
 */
export type FeedbackGradingInput = {
  questionText: string;
  mechanicalFacts: string;
  rubric: string;
  feedbackInstructions: string;
  humanReviewCriteria: string;
  scoreContract: string;
  capContract: string;
  automaticChecks: string;
};

export type FeedbackQueryResult = z.infer<typeof feedbackResponseSchema>;

@Injectable()
/* This is a list of all endpoints from the chatbot repo.
    We now put chatbot api calls on the backend rather than the frontend so that
    we can properly guard our endpoints (e.g. to stop students from uploading documents to any course).
    The chatbot repo requires both a user token (holds how many questions they've used)
    and an API key (so that only this helpme repo can call those endpoints).
    Whatever you set CHATBOT_API_KEY to (in your .env file), make sure it matches
    the CHATBOT_API_KEY in the chatbot repo.
*/
export class ChatbotApiService {
  private readonly logger = new Logger(ChatbotApiService.name);
  private readonly chatbotApiUrl: string;
  private readonly chatbotApiKey: string;

  constructor(private configService: ConfigService) {
    const configuredUrl = this.configService
      .get<string>('CHATBOT_API_URL')
      ?.trim();
    this.chatbotApiUrl = configuredUrl || 'http://localhost:3003/chat';
    this.chatbotApiKey = this.configService.get<string>('CHATBOT_API_KEY');
  }

  /** Parse chatbot error bodies that may be JSON `{ error }` or plain text / HTML. */
  private async throwHttpFromChatbotFailure(
    response: Response,
    fallbackMessage: string,
  ): Promise<never> {
    const text = await response.text();
    let message = fallbackMessage;
    try {
      const parsed = z
        .object({
          message: z.union([z.string(), z.array(z.string())]).optional(),
          error: z.string().optional(),
        })
        .safeParse(JSON.parse(text));
      if (parsed.success && (parsed.data.message || parsed.data.error)) {
        const detail = parsed.data.message ?? parsed.data.error;
        message = Array.isArray(detail) ? detail.join('; ') : detail;
      } else if (text.trim()) {
        message = text.trim().slice(0, 500);
      }
    } catch {
      if (text.trim()) {
        message = text.trim().slice(0, 500);
      }
    }
    throw new HttpException(message, response.status);
  }

  /**
   * Makes an authenticated request to the chatbot service
   * @param method HTTP method
   * @param endpoint Endpoint path (without leading slash)
   * @param data Request body data
   * @param params Query parameters
   * @param userToken user's API token for user-specific endpoints
   * @returns Response from the chatbot service
   */
  private async request(
    method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
    endpoint: string,
    userToken: string,
    data?: any,
    params?: any,
    timeoutMs?: number,
  ) {
    const signal = timeoutMs ? AbortSignal.timeout(timeoutMs) : undefined;
    try {
      const url = new URL(`${this.chatbotApiUrl}/${endpoint}`);

      if (params) {
        Object.entries(params).forEach(([key, value]) => {
          url.searchParams.append(key, String(value));
        });
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'HMS-API-KEY': this.chatbotApiKey,
      };
      if (userToken && userToken.length > 0) {
        headers.HMS_API_TOKEN = userToken;
      }

      const response = await fetch(url, {
        method,
        headers,
        body: data ? JSON.stringify(data) : undefined,
        signal,
      });

      if (!response.ok) {
        await this.throwHttpFromChatbotFailure(
          response,
          'Error from chatbot service',
        );
      }

      return await response.json();
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `Chatbot request failed (${method} ${this.chatbotApiUrl}/${endpoint}): ${detail}`,
      );
      if (signal?.aborted) {
        throw new HttpException(
          'The chatbot request timed out.',
          HttpStatus.GATEWAY_TIMEOUT,
        );
      }
      throw new HttpException(
        'Failed to connect to chatbot service',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  // Chatbot endpoints
  async askQuestion(
    question: string,
    history: any,
    userToken: string,
    courseId: number,
  ) {
    return this.request('POST', `chatbot/${courseId}/ask`, userToken, {
      question,
      history,
    });
  }

  async queryChatbot(
    query: string,
    userToken: string, // Passing UserToken to the chatbot, but should be ignored for this endpoint.
    type: 'default' | 'abstract' = 'default',
  ): Promise<string> {
    const resp: { answer: string } = await this.request(
      'POST',
      `chatbot/query`,
      userToken,
      {
        query,
        type,
      },
      undefined,
      type === 'abstract' ? 5000 : undefined, // 5s timeout for abstract queries
    );
    return resp.answer;
  }

  /**
   * Feedback uses the course's selected model; chatbot builds the grading prompt.
   * The chatbot service owns provider retries for this request.
   */
  async queryEmbeddableQuestionFeedback(
    query: string,
    courseId: number,
    grading: FeedbackGradingInput,
  ): Promise<FeedbackQueryResult> {
    const resp: unknown = await this.request(
      'POST',
      'chatbot/query',
      '',
      { query, type: 'feedback', courseId, params: { grading } },
      undefined,
      180_000, // Bound the whole grading request, including chatbot's provider retries.
    );
    return feedbackResponseSchema.parse(resp);
  }

  /**
   * Embed short pieces of text with the chatbot's embedding model.
   *
   * The chatbot service caps a single request at 256 texts; callers are
   * responsible for batching. There is no user token because embeddings are not
   * tied to a course or a chat session.
   */
  async embedTexts(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) {
      return [];
    }
    const resp: unknown = await this.request(
      'POST',
      'chatbot/embeddings',
      '',
      { texts },
      undefined,
      120_000,
    );
    const parsed = embeddingsResponseSchema.parse(resp);
    if (parsed.embeddings.length !== texts.length) {
      throw new HttpException(
        'The chatbot returned a different number of embeddings than texts.',
        HttpStatus.BAD_GATEWAY,
      );
    }
    return parsed.embeddings;
  }

  /**
   * Calls the chatbot `POST /chatbot/query` endpoint with a `courseId`, so the
   * chatbot routes the prompt through the course's generatorLLM (the same LLM
   * configured in Chatbot Settings for that course). No user token is required
   * by the chatbot's `/query` route, so this method intentionally omits it.
   *
   * Adam: From my testing a while back, it seems `/query` calls always use the org's default model, despite what it might look like in the code.
   * This might've been fixed though.
   * Also for the LLED AI Assignment/Essay Feedback feature, it should get its own ChatbotQueryType eventually.
   */
  async queryChatbotForCourse(
    query: string,
    courseId: number,
    type: 'default' | 'abstract' = 'default',
  ): Promise<string> {
    const resp: unknown = await this.request('POST', `chatbot/query`, '', {
      query,
      type,
      courseId,
    });

    if (
      typeof resp !== 'object' ||
      resp === null ||
      !('answer' in resp) ||
      typeof resp.answer !== 'string'
    ) {
      throw new HttpException(
        'Invalid response from chatbot service: expected string answer',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    return resp.answer;
  }

  async getModels(userToken: string) {
    return this.request('GET', `chatbot/models`, userToken);
  }

  // Question endpoints

  async addQuestion(
    questionData: AddChatbotQuestionParams,
    courseId: number,
    userToken: string,
  ) {
    return this.request(
      'POST',
      `question/${courseId}`,
      userToken,
      questionData,
    );
  }

  async updateQuestion(
    questionData: UpdateChatbotQuestionParams,
    courseId: number,
    userToken: string,
  ): Promise<ChatbotQuestionResponseChatbotDB> {
    return this.request(
      'PATCH',
      `question/${courseId}/${questionData.id}`,
      userToken,
      questionData,
    );
  }

  async deleteQuestion(id: string, courseId: number, userToken: string) {
    return this.request('DELETE', `question/${courseId}/${id}`, userToken);
  }

  async getSuggestedQuestions(courseId: number, userToken: string) {
    return this.request('GET', `question/${courseId}/suggested`, userToken);
  }

  async getAllQuestions(courseId: number, userToken: string) {
    return this.request('GET', `question/${courseId}/all`, userToken);
  }

  async deleteAllQuestions(courseId: number, userToken: string) {
    // Unused
    return this.request('DELETE', `question/${courseId}/all`, userToken);
  }

  // Chatbot settings endpoints
  async getChatbotSettings(
    courseId: number,
    userToken: string,
  ): Promise<ChatbotSettings> {
    return this.request('GET', `course-setting/${courseId}`, userToken);
  }

  async createChatbotSettings(
    settings: ChatbotSettingsMetadata,
    courseId: number,
    userToken: string,
  ) {
    return this.request(
      'POST',
      `course-setting/${courseId}`,
      userToken,
      settings,
    );
  }

  async updateChatbotSettings(
    settings: ChatbotSettingsUpdateParams,
    courseId: number,
    userToken: string,
  ) {
    return this.request(
      'PATCH',
      `course-setting/${courseId}`,
      userToken,
      settings,
    );
  }

  async resetChatbotSettings(courseId: number, userToken: string) {
    return this.request('PATCH', `course-setting/${courseId}/reset`, userToken);
  }

  async deleteChatbotSettings(courseId: number, userToken: string) {
    return this.request('DELETE', `course-setting/${courseId}`, userToken);
  }

  // Document endpoints

  async getAllDocumentChunks(courseId: number, userToken: string) {
    return this.request('GET', `document/${courseId}`, userToken);
  }

  async getAllAggregateDocuments(courseId: number, userToken: string) {
    return this.request('GET', `document/aggregate/${courseId}`, userToken);
  }

  async addDocumentChunk(
    body: AddDocumentChunkParams,
    courseId: number,
    userToken: string,
  ) {
    return this.request('POST', `document/${courseId}`, userToken, body);
  }

  async updateDocumentChunk(
    docId: string,
    body: UpdateDocumentChunkParams,
    courseId: number,
    userToken: string,
  ) {
    return this.request(
      'PATCH',
      `document/${courseId}/${docId}`,
      userToken,
      body,
    );
  }

  async deleteDocumentChunk(
    docId: string,
    courseId: number,
    userToken: string,
  ) {
    return this.request('DELETE', `document/${courseId}/${docId}`, userToken);
  }

  async deleteDocumentChunksByAsyncQuestionId(
    asyncQuestionId: number,
    courseId: number,
    userToken: string,
  ): Promise<string> {
    return this.request(
      'DELETE',
      `document/${courseId}/asyncQuestion/${asyncQuestionId}`,
      userToken,
    );
  }

  async deleteDocument(docId: string, courseId: number, userToken: string) {
    return this.request(
      'DELETE',
      `document/aggregate/${courseId}/${docId}`,
      userToken,
    );
  }

  // Creates a document aggregate from raw text - generally only used for LMS documents
  async addDocument(
    courseId: number,
    userToken: string,
    body: AddDocumentAggregateParams,
  ): Promise<{ id: string }> {
    return this.request(
      'POST',
      `document/aggregate/${courseId}`,
      userToken,
      body,
    );
  }

  // Updates a document aggregate with raw text - generally only used for LMS documents
  // Only changes the chunks for the aggregate, no changes to the aggregate itself are made aside from metadata
  async updateDocument(
    docId: string,
    courseId: number,
    userToken: string,
    body: UpdateDocumentAggregateParams,
  ): Promise<{ message: string }> {
    return this.request(
      'PATCH',
      `document/aggregate/${courseId}/${docId}`,
      userToken,
      body,
    );
  }

  async uploadDocument(
    file: Express.Multer.File,
    source: string,
    parseAsPng: boolean,
    courseId: number,
    userToken: string,
  ): Promise<{ docId: string }> {
    try {
      // re-upload the file to the chatbot server while the file is still in memory here
      const formData = new FormData();

      // Add the main file with fieldname "file"
      formData.append(
        'file',
        new Blob([file.buffer.buffer as ArrayBuffer], {
          type: 'application/pdf',
        }), // it's always going to be pdf
        file.originalname.replace(/\.[^/.]+$/, '.pdf'), // Replace original extension with .pdf
      );

      // Add the JSON data as a separate file with fieldname "source"
      formData.append('source', source);
      formData.append('parseAsPng', String(parseAsPng));

      // Make sure the request method handles FormData correctly
      const url = new URL(`${this.chatbotApiUrl}/document/${courseId}/file`);

      const headers: Record<string, string> = {
        'HMS-API-KEY': this.chatbotApiKey,
        HMS_API_TOKEN: userToken,
      };

      // does not use the this.request function because it doesn't handle FormData correctly
      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: formData,
      });

      if (!response.ok) {
        await this.throwHttpFromChatbotFailure(
          response,
          'Error from chatbot service',
        );
      }

      return await response.json();
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        'Failed to upload document',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async uploadURLDocument(url: string, courseId: number, userToken: string) {
    return this.request('POST', `document/${courseId}/url`, userToken, {
      url,
    });
  }

  // Uploads an LMS file from buffer - specifically for LMS integration file uploads
  async uploadLMSFileFromBuffer(
    file: Express.Multer.File,
    courseId: number,
    userToken: string,
    options: {
      source?: string;
      metadata?: any;
      parseAsPng?: boolean;
    } = {},
  ): Promise<{ docId: string }> {
    try {
      const formData = new FormData();

      formData.append(
        'file',
        new Blob([file.buffer.buffer as ArrayBuffer], { type: file.mimetype }),
        file.originalname,
      );

      formData.append('source', options.source || 'LMS Integration');

      if (options.source) {
        formData.append('prefix', options.source);
      }
      if (options.metadata) {
        formData.append('metadata', JSON.stringify(options.metadata));
      }
      formData.append('parseAsPng', String(options.parseAsPng || false));

      const url = new URL(`${this.chatbotApiUrl}/document/${courseId}/file`);

      const headers: Record<string, string> = {
        'HMS-API-KEY': this.chatbotApiKey,
        HMS_API_TOKEN: userToken,
      };

      const response = await fetch(url, {
        method: 'POST',
        headers,
        body: formData,
      });

      if (!response.ok) {
        await this.throwHttpFromChatbotFailure(
          response,
          'Failed to upload LMS file buffer',
        );
      }

      return await response.json();
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        'Failed to upload LMS file from buffer',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async cloneCourseDocuments(
    courseId: number,
    userToken: string,
    cloneCourseId: number,
    includeDocuments: boolean,
    includeInsertedQuestions: boolean,
    includeInsertedLMSChatbotData: boolean,
    manuallyCreatedChunks: boolean,
    docIdMap?: Record<string, string>,
  ): Promise<{
    message: string;
    newAggregateHelpmePDFIdMap?: Record<string, string>;
  }> {
    return this.request(
      'POST',
      `document/${courseId}/clone/${cloneCourseId}`,
      userToken,
      {
        includeDocuments,
        includeInsertedQuestions,
        includeInsertedLMSChatbotData,
        manuallyCreatedChunks,
        docIdMap,
      },
    );
  }

  async resetCourse(courseId: number, userToken: string) {
    // apparently resets all chatbot data for the course. Unused right now
    return this.request('PATCH', `document/${courseId}/reset`, userToken);
  }
}
