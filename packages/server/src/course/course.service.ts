import {
  BatchCourseCloneAttributes,
  BatchCourseCloneResponse,
  CourseCloneAttributes,
  EditCourseInfoParams,
  ERROR_MESSAGES,
  GetCourseUserInfoResponse,
  MailServiceType,
  OrganizationRole,
  QUERY_PARAMS,
  QueueConfig,
  QueueTypes,
  Role,
  SuperCoursePurpose,
  TACheckinPair,
  TACheckinTimesResponse,
  TAAwayPair,
  UserCourse,
  UserPartial,
  ExtraTAStatus,
} from '@koh/common';
import {
  BadRequestException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  NotFoundException,
} from '@nestjs/common';

import { parseInt, partition } from 'lodash';
import { EventModel, EventType } from 'profile/event-model.entity';
import { QuestionModel } from 'question/question.entity';
import { Between, DataSource, EntityManager, In, IsNull } from 'typeorm';
import { UserCourseModel } from '../profile/user-course.entity';
import { CourseModel } from './course.entity';
import { UserModel } from 'profile/user.entity';
import { QueueInviteModel } from 'queue/queue-invite.entity';
import { UnreadAsyncQuestionModel } from 'asyncQuestion/unread-async-question.entity';
import { CourseSettingsModel } from './course_settings.entity';
import { OrganizationUserModel } from 'organization/organization-user.entity';
import { OrganizationCourseModel } from 'organization/organization-course.entity';
import { SemesterModel } from 'semester/semester.entity';
import { MailService } from 'mail/mail.service';
import { ChatbotApiService } from 'chatbot/chatbot-api.service';
import { QuestionTypeModel } from 'questionType/question-type.entity';
import { QueueModel } from 'queue/queue.entity';
import { SuperCourseModel } from './super-course.entity';
import { ChatbotDocPdfModel } from 'chatbot/chatbot-doc-pdf.entity';
import { URLSearchParams } from 'node:url';
import { QueueStaffModel } from 'queue/queue-staff/queue-staff.entity';
import * as crypto from 'crypto';
import { EmbeddableQuestionModel } from 'lti/embeddable-question/embeddable-question.entity';

@Injectable()
export class CourseService {
  constructor(
    private readonly mailService: MailService,
    private readonly chatbotApiService: ChatbotApiService,
    private readonly dataSource: DataSource,
  ) {}

  // Note that this still does not handle the case where multiple checkin events happen without a corresponding checkout event.
  // This doesn't really seem to be an issue outside of dev though (since it *requires* bad data),
  // and it will only mess up the visuals a bit even if it does happen. I'll put a TODO to fix this here anyway.
  async getTACheckInCheckOutTimes(
    courseId: number,
    startDate: string,
    endDate: string,
  ): Promise<TACheckinTimesResponse> {
    const startDateAsDate = new Date(startDate);
    const endDateAsDate = new Date(endDate);
    if (startDateAsDate.getUTCDate() === endDateAsDate.getUTCDate()) {
      endDateAsDate.setUTCDate(endDateAsDate.getUTCDate() + 1);
    }

    const taEvents = await EventModel.find({
      where: {
        eventType: In([
          EventType.TA_CHECKED_IN,
          EventType.TA_CHECKED_OUT,
          EventType.TA_CHECKED_OUT_FORCED,
          EventType.TA_CHECKED_OUT_EVENT_END,
          EventType.TA_MARKED_SELF_AWAY,
          EventType.TA_MARKED_SELF_BACK,
        ]),
        time: Between(startDateAsDate, endDateAsDate),
        courseId,
      },
      relations: {
        user: true,
      },
    });

    const [checkinEvents, otherEvents] = partition(
      taEvents,
      (e) => e.eventType === EventType.TA_CHECKED_IN,
    );

    const checkoutEvents = taEvents.filter(
      (e) =>
        e.eventType === EventType.TA_CHECKED_OUT ||
        e.eventType === EventType.TA_CHECKED_OUT_FORCED ||
        e.eventType === EventType.TA_CHECKED_OUT_EVENT_END,
    );

    const awayEvents = taEvents.filter(
      (e) =>
        e.eventType === EventType.TA_MARKED_SELF_AWAY ||
        e.eventType === EventType.TA_MARKED_SELF_BACK,
    );

    const taCheckinTimes: TACheckinPair[] = [];
    const taAwayTimes: TAAwayPair[] = [];
    const MIN_AWAY_THRESHOLD = 2; // 2 minute threshold to be considered away
    const MIN_AWAY_MS = MIN_AWAY_THRESHOLD * 60 * 1000;

    for (const checkinEvent of checkinEvents) {
      let closestEndEvent: EventModel = null;
      let mostRecentTime = new Date();
      const now = mostRecentTime;

      for (const checkoutEvent of checkoutEvents) {
        if (
          checkoutEvent.userId === checkinEvent.userId &&
          checkoutEvent.time > checkinEvent.time &&
          // goal is to find the end event that has the shortest time difference from the checkin event
          checkoutEvent.time.getTime() - checkinEvent.time.getTime() <
            mostRecentTime.getTime() - checkinEvent.time.getTime()
        ) {
          closestEndEvent = checkoutEvent;
          mostRecentTime = checkoutEvent.time;
        }
      }
      // if the checkin and checkout event happened on two different days (and the checkout event isn't the 3am TA_CHECKED_OUT_FORCED event),
      //  set the checkout time to 3:01am forced checkout (just in case the event wasn't created)
      // This is to fix events appearing to span multiple days due the event not getting created.
      if (
        closestEndEvent &&
        checkinEvent.time.toDateString() !==
          closestEndEvent.time.toDateString() &&
        closestEndEvent.eventType !== EventType.TA_CHECKED_OUT_FORCED &&
        closestEndEvent.time.getHours() !== 3 &&
        closestEndEvent.time.getMinutes() < 2
      ) {
        const endOfCheckinDay = new Date(checkinEvent.time);
        endOfCheckinDay.setDate(endOfCheckinDay.getDate() + 1);
        endOfCheckinDay.setHours(3, 1, 0, 0);
        const newEvent = new EventModel();
        newEvent.time = endOfCheckinDay;
        newEvent.eventType = EventType.TA_CHECKED_OUT_FORCED;
        newEvent.courseId = closestEndEvent.courseId;
        newEvent.userId = closestEndEvent.userId;
        newEvent.user = closestEndEvent.user;
        closestEndEvent = newEvent;
      }
      const windowEnd = closestEndEvent?.time ?? now;

      const numHelped = await QuestionModel.count({
        where: {
          taHelpedId: checkinEvent.userId,
          helpedAt: Between(checkinEvent.time, windowEnd),
        },
      });

      taCheckinTimes.push({
        name: checkinEvent.user.name,
        checkinTime: checkinEvent.time,
        checkoutTime: closestEndEvent?.time,
        inProgress: !closestEndEvent,
        forced: closestEndEvent?.eventType === EventType.TA_CHECKED_OUT_FORCED,
        numHelped,
      });

      const taAwayEvents = awayEvents
        .filter(
          (e) =>
            e.userId === checkinEvent.userId &&
            e.time >= checkinEvent.time &&
            e.time <= windowEnd,
        )
        .sort((a, b) => a.time.getTime() - b.time.getTime());

      let currentAwayStart: Date | null = null;

      for (const evt of taAwayEvents) {
        // assumes that the away events are in order. First the currentAwayStart is set
        if (evt.eventType === EventType.TA_MARKED_SELF_AWAY) {
          currentAwayStart = evt.time;
        } else if (
          evt.eventType === EventType.TA_MARKED_SELF_BACK &&
          currentAwayStart
        ) {
          // Then, in the next iteration it will be TA_MARKED_SELF_BACK and the duration is calculated and currentAwayStart is consumed
          const duration = evt.time.getTime() - currentAwayStart.getTime();
          if (duration >= MIN_AWAY_MS) {
            taAwayTimes.push({
              name: checkinEvent.user.name,
              awayStartTime: currentAwayStart,
              awayEndTime: evt.time,
              inProgress: false,
            });
          }
          currentAwayStart = null;
        }
      }

      // Once gone through all of the taAwayEvents and if there's still a currentAwayStart left, then either:
      // - The user was checked out (if closestEndEvent)
      // - It means it's inProgress and they're still actively away (if !closestEndEvent)
      if (currentAwayStart) {
        const duration = windowEnd.getTime() - currentAwayStart.getTime();
        if (duration >= MIN_AWAY_MS) {
          taAwayTimes.push({
            name: checkinEvent.user.name,
            awayStartTime: currentAwayStart,
            awayEndTime: null,
            inProgress: !closestEndEvent,
          });
        }
      }
    }

    return { taCheckinTimes, taAwayTimes };
  }

  async removeUserFromCourse(userCourse: UserCourseModel): Promise<void> {
    if (!userCourse) {
      throw new HttpException(
        ERROR_MESSAGES.courseController.courseNotFound,
        HttpStatus.NOT_FOUND,
      );
    }
    try {
      await UserCourseModel.remove(userCourse);
      await UnreadAsyncQuestionModel.delete({
        userId: userCourse.userId,
        courseId: userCourse.courseId,
      });
    } catch (err) {
      console.error(err);
      throw new HttpException(
        ERROR_MESSAGES.courseController.removeCourse,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async editCourse(
    courseId: number,
    coursePatch: EditCourseInfoParams,
  ): Promise<void> {
    const course = await CourseModel.findOne({
      where: {
        id: courseId,
      },
    });
    if (course === null || course === undefined) {
      throw new HttpException(
        ERROR_MESSAGES.courseController.courseNotFound,
        HttpStatus.NOT_FOUND,
      );
    }

    // Destructure coursePatch to separate invite-related fields from other fields
    const {
      courseInviteCode: _courseInviteCode,
      isCourseInviteEnabled: _isCourseInviteEnabled,
      ...otherFields
    } = coursePatch;
    // Allow courseInviteCode to be null or empty but no other fields
    if (Object.values(otherFields).some((x) => x === null || x === '')) {
      throw new BadRequestException(
        ERROR_MESSAGES.courseController.updateCourse,
      );
    }

    if (coursePatch.name) {
      course.name = coursePatch.name;
    }

    if (coursePatch.coordinator_email) {
      course.coordinator_email = coursePatch.coordinator_email;
    }

    if (coursePatch.icalURL) {
      course.icalURL = coursePatch.icalURL;
    }

    if (coursePatch.zoomLink) {
      course.zoomLink = coursePatch.zoomLink;
    }
    if (coursePatch.questionTimer) {
      course.questionTimer = coursePatch.questionTimer;
    }

    if (coursePatch.timezone) {
      course.timezone = coursePatch.timezone;
    }

    if (coursePatch.enabled) {
      course.enabled = coursePatch.enabled;
    }

    if (coursePatch.courseInviteCode !== undefined) {
      if (coursePatch.courseInviteCode === null) {
        // Explicitly clear/disable invite code
        course.courseInviteCode = null;
      } else {
        // Don't allow the user to set an invite code. Just give them a random one.
        course.courseInviteCode = this.generateRandomInviteCode();
      }
    }

    if (coursePatch.isCourseInviteEnabled !== undefined) {
      // When enabling and there is no code yet, generate one.
      if (
        coursePatch.isCourseInviteEnabled &&
        (!course.courseInviteCode || course.courseInviteCode === '')
      ) {
        course.courseInviteCode = this.generateRandomInviteCode();
      }
      course.isCourseInviteEnabled = coursePatch.isCourseInviteEnabled;
    }

    if (coursePatch.asyncQuestionDisplayTypes) {
      course.asyncQuestionDisplayTypes = coursePatch.asyncQuestionDisplayTypes;
    }

    try {
      await course.save();
    } catch (err) {
      console.error(err);
      throw new HttpException(
        ERROR_MESSAGES.courseController.updateCourse,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  async getUserInfo(
    courseId: number,
    page: number,
    pageSize: number,
    search?: string,
    roles?: Role[],
  ): Promise<GetCourseUserInfoResponse> {
    // these are the params the query will use
    const params: any[] = [courseId, pageSize, (page - 1) * pageSize];

    // check if searching for specific role and ensure it is a valid role
    let roleCondition = '';
    if (roles && roles.length > 0) {
      if (roles.some((role) => !Object.values(Role).includes(role))) {
        throw new BadRequestException(
          ERROR_MESSAGES.courseController.roleInvalid,
        );
      }
      roleCondition = `AND user_course_model.role::text = ANY($4::text[])`;
      params.push(roles);
    }

    // check if searching for specific name
    let searchCondition = '';
    if (search) {
      const searchString = search.toUpperCase();
      searchCondition = `
        AND UPPER(user_model.name)
          LIKE '%' || ${roleCondition ? '$5' : '$4'} || '%'
      `;
      params.push(searchString);
    }

    const query = `
      SELECT user_model.id, user_model.name, user_model."photoURL", user_model.email, user_model.sid, user_course_model."TANotes", user_model."namePronunciation", organization_user_model."role" as "organizationRole", COUNT(*) OVER () AS total
      FROM user_course_model
      INNER JOIN user_model ON user_model.id = user_course_model."userId"
      LEFT JOIN organization_user_model ON user_course_model."userId" = organization_user_model."userId"
      WHERE user_course_model."courseId" = $1
        ${roleCondition}
        ${searchCondition}
      ORDER BY user_model.name
      LIMIT $2
      OFFSET $3
    `;

    // make the query
    const rawUsers = (await UserCourseModel.query(
      query,
      params,
    )) as UserPartial &
      {
        total: number;
      }[];

    const total = rawUsers.length > 0 ? Number(rawUsers[0].total) : 0;

    // strip out the total from the rawUsers (not a huge performance hit since n is always going to be <= 50, and adding another DB query for count would be much more expensive)
    const users: UserPartial[] = rawUsers.map(
      ({ total, ...rest }) =>
        ({
          ...rest,
        }) as UserPartial,
    );

    return { users, total };
  }

  async addStudentToCourse(
    course: CourseModel,
    user: UserModel,
  ): Promise<boolean> {
    try {
      const userInCourse = await UserCourseModel.findOne({
        where: { userId: user.id, courseId: course.id },
      });

      if (userInCourse) {
        return false;
      }

      const userCourse = await UserCourseModel.create({
        userId: user.id,
        courseId: course.id,
        role: Role.STUDENT,
      }).save();

      const updatedUserCourse = user.courses;
      updatedUserCourse.push(userCourse);
      user.courses = updatedUserCourse;
      await user.save();

      return true;
    } catch {
      return false;
    }
  }

  /**
   * There isn't really a good reason why this method is in course.service.ts other than it is close to addStudentToCourse. It would probably be better fitted in its own queue-invite.service.ts file but that is more effort than its worth
    This method return a redirect URL based on things.
    It will also enroll the user in the course if the queueInvite has willInviteToCourse set to true
  */
  async getQueueInviteRedirectURLandInviteToCourse(
    queueInviteCookie: string,
    userId: number,
  ): Promise<{ url: string; queryParams: URLSearchParams }> {
    const decodedCookie = decodeURIComponent(queueInviteCookie);
    const splitCookie = decodedCookie.split(',');
    const courseId = splitCookie[0];
    const queueId = splitCookie[1];
    const orgId = splitCookie[2];
    const courseInviteCode = Buffer.from(splitCookie[3], 'base64').toString(
      'utf-8',
    );

    // check if the queueInvite exists and if it will invite to course
    const queueInvite = await QueueInviteModel.findOne({
      where: {
        queueId: Number(queueId),
      },
    });
    // get the user to see if they are in the course
    const user = await UserModel.findOne({
      where: { id: userId },
      relations: {
        courses: true,
      },
    });

    if (!user) {
      return {
        url: '/login',
        queryParams: new URLSearchParams({
          error: 'notSuccessfullyLoggedIn',
        }),
      };
    }

    const isUserInCourse = user.courses.some(
      (course) => course.courseId === Number(courseId),
    );

    let url: string = '/courses';
    const queryParams = new URLSearchParams();

    const getUrlAndParams = async (): Promise<void> => {
      if (isUserInCourse) {
        // if they're already in the course, just redirect them to the queue
        if (courseId && queueId) {
          url = `/course/${courseId}/queue/${queueId}`;
        } else if (courseId) {
          url = `/course/${courseId}`;
        }
        return;
      }

      if (!queueInvite) {
        // if the queueInvite doesn't exist
        queryParams.set('err', QUERY_PARAMS.queueInvite.error.inviteNotFound);
        return;
      }

      if (queueInvite.willInviteToCourse && courseInviteCode) {
        // get course
        const course = await CourseModel.findOne({
          where: {
            id: parseInt(courseId),
          },
        });

        if (!course) {
          queryParams.set('err', QUERY_PARAMS.queueInvite.error.courseNotFound);
          return;
        }

        if (course.courseInviteCode !== courseInviteCode) {
          queryParams.set(
            'err',
            QUERY_PARAMS.queueInvite.error.badCourseInviteCode,
          );
          return;
        }

        await this.addStudentToCourse(course, user).catch((err) => {
          throw new BadRequestException(err.message);
        });

        if (courseId && queueId) {
          url = `/course/${courseId}/queue/${queueId}`;
        } else if (courseId) {
          url = `/course/${courseId}`;
        }
        return;
      }

      queryParams.set('err', QUERY_PARAMS.queueInvite.error.notInCourse);
    };

    await getUrlAndParams();

    return {
      url,
      queryParams,
    };
  }

  private async addCoursesToSuperCourse(
    manager: EntityManager,
    superCourse: SuperCourseModel,
    courses: CourseModel[],
  ): Promise<void> {
    const existingCourseIds = new Set(
      (superCourse.courses ?? []).map((course) => course.id),
    );
    superCourse.courses = [
      ...(superCourse.courses ?? []),
      ...courses.filter((course) => !existingCourseIds.has(course.id)),
    ];
    await manager.save(superCourse);
  }

  private async associateCourseCloneWithOriginal(
    manager: EntityManager,
    originalCourse: CourseModel,
    clonedCourse: CourseModel,
    organizationId: number,
  ): Promise<void> {
    const superCourse = await SuperCourseModel.findGroupForCourse(
      originalCourse.id,
      SuperCoursePurpose.COURSE_CLONE_GROUP,
      manager,
    );

    if (!superCourse) {
      const newSuperCourse = await manager.save(
        manager.create(SuperCourseModel, {
          name: originalCourse.name,
          organizationId,
          purpose: SuperCoursePurpose.COURSE_CLONE_GROUP,
        }),
      );
      await this.addCoursesToSuperCourse(manager, newSuperCourse, [
        originalCourse,
        clonedCourse,
      ]);
      return;
    }

    await this.addCoursesToSuperCourse(manager, superCourse, [clonedCourse]);
  }

  private async cloneAgentGroupCourse(
    manager: EntityManager,
    originalCourse: CourseModel,
    cloneData: CourseCloneAttributes,
    professors: UserModel[],
    organizationId: number,
  ): Promise<CourseModel> {
    const clonedCourse = new CourseModel();
    clonedCourse.enabled = true;
    clonedCourse.name = originalCourse.name;
    clonedCourse.timezone = originalCourse.timezone;
    clonedCourse.courseInviteCode = this.generateRandomInviteCode();
    clonedCourse.chatbotAgentName = originalCourse.chatbotAgentName;
    clonedCourse.chatbotAgentDescription =
      originalCourse.chatbotAgentDescription;
    clonedCourse.chatbotAgentOrder = originalCourse.chatbotAgentOrder;

    if (cloneData.toClone?.coordinator_email) {
      clonedCourse.coordinator_email = originalCourse.coordinator_email;
    }
    if (cloneData.toClone?.zoomLink) {
      clonedCourse.zoomLink = originalCourse.zoomLink;
    }
    if (cloneData.toClone?.courseInviteCode) {
      clonedCourse.courseInviteCode = originalCourse.courseInviteCode;
    }

    clonedCourse.sectionGroupName =
      cloneData.newSection && cloneData.newSection.trim() !== ''
        ? cloneData.newSection
        : originalCourse.sectionGroupName;

    if (cloneData.newSemesterId && cloneData.newSemesterId !== -1) {
      const semester = await manager.findOne(SemesterModel, {
        where: { id: cloneData.newSemesterId },
      });
      if (semester) {
        clonedCourse.semester = semester;
      }
    } else if (!cloneData.newSemesterId) {
      clonedCourse.semester = originalCourse.semester;
    }

    await manager.save(clonedCourse);

    if (originalCourse.courseSettings) {
      const origSettings = originalCourse.courseSettings;
      const clonedSettings = new CourseSettingsModel();
      clonedSettings.courseId = clonedCourse.id;
      if (cloneData.toClone.courseFeatureConfig) {
        clonedSettings.chatBotEnabled = origSettings.chatBotEnabled;
        clonedSettings.asyncQueueEnabled = origSettings.asyncQueueEnabled;
        clonedSettings.queueEnabled = origSettings.queueEnabled;
        clonedSettings.scheduleOnFrontPage = origSettings.scheduleOnFrontPage;
        clonedSettings.asyncCentreAIAnswers = origSettings.asyncCentreAIAnswers;
      }
      await manager.save(clonedSettings);
    } else {
      const clonedSettings = new CourseSettingsModel();
      clonedSettings.courseId = clonedCourse.id;
      await manager.save(clonedSettings);
    }

    for (const professor of professors) {
      const profUserCourse = new UserCourseModel();
      profUserCourse.user = professor;
      profUserCourse.course = clonedCourse;
      profUserCourse.role = Role.PROFESSOR;
      await manager.save(profUserCourse);
    }

    const organizationCourse = new OrganizationCourseModel();
    organizationCourse.courseId = clonedCourse.id;
    organizationCourse.organizationId = organizationId;
    await manager.save(organizationCourse);

    return clonedCourse;
  }

  private async cloneChatbotData(
    manager: EntityManager,
    originalCourseId: number,
    clonedCourseId: number,
    cloneData: CourseCloneAttributes,
    chatToken: string,
  ): Promise<void> {
    const docIdMap = {};
    if (cloneData.toClone.chatbot?.documents) {
      await manager.query(
        `INSERT INTO chatbot_doc_pdf_model
           ("docName", "courseId", "docData", "docSizeBytes", "docIdChatbotDB")
           SELECT "docName", $1, "docData", "docSizeBytes", "docIdChatbotDB"
           FROM chatbot_doc_pdf_model
           WHERE "courseId" = $2`,
        [clonedCourseId, originalCourseId],
      );
      const clonedCourseDocPdfs = await manager.find(ChatbotDocPdfModel, {
        select: {
          idHelpMeDB: true,
          docIdChatbotDB: true,
        },
        where: { courseId: clonedCourseId },
      });
      for (const doc of clonedCourseDocPdfs) {
        docIdMap[doc.docIdChatbotDB] = doc.idHelpMeDB.toString();
      }
    }

    if (cloneData.toClone.chatbot?.settings) {
      const oldChatbotSettings = await this.chatbotApiService
        .getChatbotSettings(originalCourseId, chatToken)
        .catch((err) => {
          console.error(
            `Failed to get current course chatbot data in chatbot service:`,
            err,
          );
          throw new InternalServerErrorException(
            `Failed to fetch chatbot settings for current course from chatbot service: ${err.message}`,
          );
        });

      await this.chatbotApiService
        .updateChatbotSettings(
          oldChatbotSettings.metadata,
          clonedCourseId,
          chatToken,
        )
        .catch((err) => {
          console.error(
            `Failed to set cloned chatbot data in chatbot service:`,
            err,
          );
          throw new InternalServerErrorException(
            `Failed to set cloned chatbot data from chatbot service: ${err.message}`,
          );
        });
    }
    if (
      cloneData.toClone.chatbot?.documents ||
      cloneData.toClone.chatbot?.insertedQuestions ||
      cloneData.toClone.chatbot?.insertedLMSData
    ) {
      const result = await this.chatbotApiService
        .cloneCourseDocuments(
          originalCourseId,
          chatToken,
          clonedCourseId,
          cloneData.toClone.chatbot?.documents === true,
          cloneData.toClone.chatbot?.insertedQuestions === true,
          cloneData.toClone.chatbot?.insertedLMSData === true,
          cloneData.toClone.chatbot?.manuallyCreatedChunks === true,
          docIdMap,
        )
        .catch((err) => {
          console.error(
            `Failed to clone chatbot documents from original course in chatbot service:`,
            err,
          );
          throw new InternalServerErrorException(
            `Failed to clone chatbot documents from original course in chatbot service: ${err.message}`,
          );
        });

      if (cloneData.toClone.chatbot?.documents) {
        if (
          result.newAggregateHelpmePDFIdMap &&
          Object.keys(result.newAggregateHelpmePDFIdMap).length > 0
        ) {
          for (const [newHelpmeDocId, newAggregateDocId] of Object.entries(
            result.newAggregateHelpmePDFIdMap,
          )) {
            await manager.update(
              ChatbotDocPdfModel,
              { idHelpMeDB: newHelpmeDocId },
              { docIdChatbotDB: newAggregateDocId },
            );
          }
        }

        if (
          Object.keys(docIdMap).length > 0 &&
          result.newAggregateHelpmePDFIdMap &&
          Object.keys(result.newAggregateHelpmePDFIdMap).length > 0 &&
          Object.keys(result.newAggregateHelpmePDFIdMap).length <
            Object.keys(docIdMap).length
        ) {
          console.error(`Error during end of course clone for clone course Id ${clonedCourseId} (original course Id: ${originalCourseId}).
              Partial document mapping detected. Despite the helpme repo having ${Object.keys(docIdMap).length} document pdfs to clone,
              the chatbot repo only returned ${Object.keys(result.newAggregateHelpmePDFIdMap).length} new document ids.
              This could mean some documents were not cloned properly, or perhaps a desync where the helpme repo has more chatbot documents
              than the equivalent on the chatbot repo.
              ${Object.keys(docIdMap).length - Object.keys(result.newAggregateHelpmePDFIdMap).length} documents were not cloned.
              HelpMe docIdMap: ${JSON.stringify(docIdMap)}
              Chatbot repo newAggregateHelpmePDFIdMap: ${JSON.stringify(result.newAggregateHelpmePDFIdMap)}
              `);
        } else if (
          Object.keys(docIdMap).length > 0 &&
          !result.newAggregateHelpmePDFIdMap
        ) {
          console.error(`Error during end of course clone for clone course Id ${clonedCourseId} (original course Id: ${originalCourseId}).
              No new document ids were returned from the chatbot repo.
              Meaning either something may have gone horribly wrong or there is a desync between the helpme repo and the chatbot repo (probably the former).
              HelpMe docIdMap: ${JSON.stringify(docIdMap)}
              `);
        } else if (
          Object.keys(docIdMap).length === 0 &&
          result.newAggregateHelpmePDFIdMap &&
          Object.keys(result.newAggregateHelpmePDFIdMap).length > 0
        ) {
          console.error(`Error during end of course clone for clone course Id ${clonedCourseId} (original course Id: ${originalCourseId}).
              Somehow the helpme repo has no document pdfs to clone, but the chatbot repo returned ${Object.keys(result.newAggregateHelpmePDFIdMap).length} new document ids.
              I have no idea how this could happen.
              HelpMe docIdMap: ${JSON.stringify(docIdMap)}
              Chatbot repo newAggregateHelpmePDFIdMap: ${JSON.stringify(result.newAggregateHelpmePDFIdMap)}
              `);
        } else if (
          Object.keys(docIdMap).length === 0 &&
          (!result.newAggregateHelpmePDFIdMap ||
            Object.keys(result.newAggregateHelpmePDFIdMap).length === 0)
        ) {
          console.log(
            `No document pdfs were cloned for clone course Id ${clonedCourseId} (original course Id: ${originalCourseId}). `,
          );
        }
      }
    }
  }

  private async cloneChatbotAgentGroupIfNeeded(
    manager: EntityManager,
    originalCourse: CourseModel,
    clonedCourse: CourseModel,
    cloneData: CourseCloneAttributes,
    chatToken: string,
    professors: UserModel[],
    organizationId: number,
  ): Promise<void> {
    const agentGroup = await SuperCourseModel.findGroupForCourse(
      originalCourse.id,
      SuperCoursePurpose.CHATBOT_AGENT_GROUP,
      manager,
    );

    if (!agentGroup) {
      return;
    }

    const clonedAgentGroup = await manager.save(
      manager.create(SuperCourseModel, {
        name: agentGroup.name,
        organizationId,
        purpose: SuperCoursePurpose.CHATBOT_AGENT_GROUP,
      }),
    );
    await this.addCoursesToSuperCourse(manager, clonedAgentGroup, [
      clonedCourse,
    ]);

    for (const groupCourse of agentGroup.courses) {
      if (groupCourse.id === originalCourse.id) {
        continue;
      }

      const originalAgentCourse = await manager.findOne(CourseModel, {
        where: { id: groupCourse.id },
        relations: {
          courseSettings: true,
          semester: true,
        },
      });
      if (!originalAgentCourse) {
        continue;
      }

      const clonedAgentCourse = await this.cloneAgentGroupCourse(
        manager,
        originalAgentCourse,
        cloneData,
        professors,
        organizationId,
      );
      await this.addCoursesToSuperCourse(manager, clonedAgentGroup, [
        clonedAgentCourse,
      ]);

      if (cloneData.associateWithOriginalCourse) {
        await this.associateCourseCloneWithOriginal(
          manager,
          originalAgentCourse,
          clonedAgentCourse,
          organizationId,
        );
      }

      await this.cloneChatbotData(
        manager,
        originalAgentCourse.id,
        clonedAgentCourse.id,
        cloneData,
        chatToken,
      );
    }
  }

  async cloneCourse(
    courseId: number,
    userId: number,
    cloneData: CourseCloneAttributes,
    chatToken: string,
  ): Promise<{
    newCourse: CourseModel;
    newUserCourse: UserCourse | null;
  }> {
    if (!cloneData.professorIds || cloneData.professorIds.length === 0) {
      throw new BadRequestException(
        'At least one professor must be provided for your course clone.',
      );
    }

    return await this.dataSource.transaction(async (manager) => {
      const originalCourse = await manager.findOne(CourseModel, {
        where: { id: courseId },
        relations: { courseSettings: true, semester: true },
      });
      if (!originalCourse) {
        throw new NotFoundException(`Course with id ${courseId} not found`);
      }

      // to generalize operation for batch cloning as well (a single value of -1 means clone the professors as well)
      const originalProfessors = await manager.find(UserCourseModel, {
        where: {
          courseId,
          role: Role.PROFESSOR,
        },
      });

      if (
        cloneData.professorIds.length === 1 &&
        cloneData.professorIds[0] === -1
      ) {
        cloneData.professorIds = originalProfessors.map(
          (userCourse) => userCourse.userId,
        );
      }

      // If the user is not an Organization Administrator, they can only set themselves as the cloned course's professor
      const organizationUser = await manager.findOne(OrganizationUserModel, {
        where: { userId: userId },
      });
      if (organizationUser.role !== OrganizationRole.ADMIN) {
        cloneData.professorIds = [userId];
      }

      const professorIds = Array.isArray(cloneData.professorIds)
        ? cloneData.professorIds
        : [cloneData.professorIds];
      const professors = await manager.findBy(UserModel, {
        id: In(professorIds),
      });
      if (professors.length !== professorIds.length) {
        throw new NotFoundException(`One or more professors not found`);
      }

      const clonedCourse = new CourseModel();
      clonedCourse.enabled = true;
      clonedCourse.name = originalCourse.name;
      clonedCourse.timezone = originalCourse.timezone;
      clonedCourse.courseInviteCode = this.generateRandomInviteCode();
      clonedCourse.chatbotAgentName = originalCourse.chatbotAgentName;
      clonedCourse.chatbotAgentDescription =
        originalCourse.chatbotAgentDescription;
      clonedCourse.chatbotAgentOrder = originalCourse.chatbotAgentOrder;

      if (cloneData.toClone?.coordinator_email) {
        clonedCourse.coordinator_email = originalCourse.coordinator_email;
      }
      if (cloneData.toClone?.zoomLink) {
        clonedCourse.zoomLink = originalCourse.zoomLink;
      }
      if (cloneData.toClone?.courseInviteCode) {
        clonedCourse.courseInviteCode = originalCourse.courseInviteCode;
      }

      clonedCourse.sectionGroupName =
        cloneData.newSection && cloneData.newSection.trim() !== ''
          ? cloneData.newSection
          : originalCourse.sectionGroupName;

      if (cloneData.newSemesterId) {
        if (cloneData.newSemesterId !== -1) {
          const semester = await manager.findOne(SemesterModel, {
            where: { id: cloneData.newSemesterId },
          });
          if (semester) {
            clonedCourse.semester = semester;
          }
        }
      } else {
        clonedCourse.semester = originalCourse.semester;
      }

      await manager.save(clonedCourse);

      if (originalCourse.courseSettings) {
        const origSettings = originalCourse.courseSettings;
        const clonedSettings = new CourseSettingsModel();
        clonedSettings.courseId = clonedCourse.id;
        if (cloneData.toClone.courseFeatureConfig) {
          const { courseId, course, ...settingValues } =
            originalCourse.courseSettings;
          Object.assign(clonedSettings, settingValues);
        }
        await manager.save(clonedSettings);
      } else {
        const clonedSettings = new CourseSettingsModel();
        clonedSettings.courseId = clonedCourse.id;
        await manager.save(clonedSettings);
      }

      if (professors.length > 0) {
        for (const professor of professors) {
          const profUserCourse = new UserCourseModel();
          profUserCourse.user = professor;
          profUserCourse.course = clonedCourse;
          profUserCourse.role = Role.PROFESSOR;
          await manager.save(profUserCourse);
        }
      } else {
        console.error(
          `Somehow no professors were provided for course clone of course ${originalCourse.id}. New course Id ${clonedCourse.id}. Assigning the cloner to the course`,
        );
        const profUserCourse = new UserCourseModel();
        profUserCourse.userId = userId;
        profUserCourse.courseId = clonedCourse.id;
        profUserCourse.role = Role.PROFESSOR;
        await manager.save(profUserCourse);
      }

      const organizationCourse = new OrganizationCourseModel();

      organizationCourse.courseId = clonedCourse.id;
      organizationCourse.organizationId = organizationUser.organizationId;
      await manager.save(organizationCourse);

      // -------------- For Queues --------------
      if (cloneData.toClone.queues) {
        const originalQueues = await manager.find(QueueModel, {
          where: { courseId, isDisabled: false },
          relations: {
            queueInvite: true,
          },
        });
        for (const queue of originalQueues) {
          // all questiontypes will be based off of whatever the queue config is
          const newQueue = await this.createQueue(
            clonedCourse.id,
            queue.room,
            queue.type,
            queue.notes,
            queue.isProfessorQueue,
            queue.config,
            manager,
          );
          if (cloneData.toClone.queueInvites && queue.queueInvite) {
            // create a new queue invite based off the old one but with the new queue id
            await manager.getRepository(QueueInviteModel).insert({
              ...queue.queueInvite,
              queueId: newQueue.id,
            });
          }
        }
      }

      // -------------- For Async Centre Question Types --------------
      if (cloneData.toClone.asyncCentreQuestionTypes) {
        const originalQuestionTypes = await manager.find(QuestionTypeModel, {
          where: {
            cid: courseId,
            queueId: IsNull(), // null queueId means it's a question type for async centre
          },
        });
        for (const questionType of originalQuestionTypes) {
          await manager.getRepository(QuestionTypeModel).insert({
            cid: clonedCourse.id,
            name: questionType.name,
            color: questionType.color,
            queueId: null,
          });
        }
      }

      // -------------- For Embeddable Questions --------------
      if (cloneData.toClone.embeddableQuestions) {
        const originalQuestions = await manager.find(EmbeddableQuestionModel, {
          where: { courseId },
        });
        if (originalQuestions.length > 0) {
          await manager.insert(
            EmbeddableQuestionModel,
            originalQuestions.map(
              ({ title, questionText, gradingSettings }) => ({
                courseId: clonedCourse.id,
                title,
                questionText,
                gradingSettings,
              }),
            ),
          );
        }
      }

      // -------------- For Super Courses --------------
      if (cloneData.associateWithOriginalCourse) {
        await this.associateCourseCloneWithOriginal(
          manager,
          originalCourse,
          clonedCourse,
          organizationUser.organizationId,
        );
      }

      // -------------- For Chatbot Settings and Documents --------------
      // IMPORTANT: do chatbot api stuff last since if something after the api calls fails i can't
      // go back and tell the chatbot service to revert what it already did.
      // Also note that we do not need to do anything special to create a course on the chatbot repo side
      // since it will automatically create a chatbot service when you call an endpoint with a courseId that does not exist
      await this.cloneChatbotData(
        manager,
        courseId,
        clonedCourse.id,
        cloneData,
        chatToken,
      );
      await this.cloneChatbotAgentGroupIfNeeded(
        manager,
        originalCourse,
        clonedCourse,
        cloneData,
        chatToken,
        professors,
        organizationUser.organizationId,
      );

      if (professorIds.includes(userId)) {
        return {
          newCourse: clonedCourse,
          newUserCourse: {
            course: {
              id: clonedCourse.id,
              name: clonedCourse.name,
              semesterId: clonedCourse.semesterId,
              enabled: clonedCourse.enabled,
              sectionGroupName: clonedCourse.sectionGroupName,
            },
            role: Role.PROFESSOR,
            favourited: true,
          } satisfies UserCourse,
        };
      } else {
        return {
          newCourse: clonedCourse,
          newUserCourse: null,
        };
      }
    });
  }

  async performBatchClone(
    user: UserModel,
    body: BatchCourseCloneAttributes,
  ): Promise<void> {
    const progressLog: BatchCourseCloneResponse[] = [];
    for (const key of Object.keys(body)) {
      const courseId = parseInt(key);
      const cloneData = body[key];
      let courseName = `Course ID ${courseId}`; // Default name

      try {
        const course = await CourseModel.findOne({ where: { id: courseId } });
        if (!course) {
          throw new Error(`Course with id ${courseId} not found`);
        }
        courseName = course.name.trim();

        if (!cloneData) {
          throw new Error(`Missing clone parameters`);
        }

        await this.cloneCourse(
          courseId,
          user.id,
          cloneData,
          user.chat_token.token,
        );

        progressLog.push({
          success: true,
          message: `Successfully cloned course "${courseName}" with id ${courseId}`,
        });
      } catch (error) {
        progressLog.push({
          success: false,
          message: `Error cloning course "${courseName}" with id ${courseId}: ${error.message || error}`,
        });
      }
    }

    // Send summary email
    const bodyRender = `
      <br>
      <h2>Course Clone Summary</h2>
      <br>
      <p>Here is the summary of the course cloning process:</p>
      <ul>
        ${progressLog
          .map(
            (log) =>
              `<li style="color: ${
                log.success ? 'green' : 'red'
              }">${log.message}</li>`,
          )
          .join('')}
      </ul>
      <br>
      Note: Do NOT reply to this email.
    `;

    this.mailService.sendEmail({
      receiverOrReceivers: user.email,
      type: MailServiceType.COURSE_CLONE_SUMMARY,
      subject: 'HelpMe - Course Clone Summary',
      content: bodyRender,
    });
  }

  async createQueue(
    courseId: number,
    room: string,
    type: QueueTypes,
    notes: string,
    isProfessorQueue: boolean,
    config: QueueConfig,
    transactionalEntityManager?: EntityManager,
  ): Promise<QueueModel> {
    let createdQueue = null;
    // if passing in a transaction manager, use it. Otherwise, create one and use that
    if (transactionalEntityManager) {
      createdQueue = await transactionalEntityManager
        .getRepository(QueueModel)
        .save({
          room,
          courseId,
          type,
          staffList: [],
          questions: [],
          allowQuestions: true,
          notes,
          isProfessorQueue,
          config,
        });

      // now for each tag defined in the config, create a QuestionType
      const questionTypes = config.tags ?? {};
      for (const [tagKey, tagValue] of Object.entries(questionTypes)) {
        await transactionalEntityManager
          .getRepository(QuestionTypeModel)
          .insert({
            cid: courseId,
            name: tagValue.display_name,
            color: tagValue.color_hex,
            queueId: createdQueue.id,
          });
      }
    } else {
      await this.dataSource.transaction(async (transactionalEntityManager) => {
        createdQueue = await transactionalEntityManager
          .getRepository(QueueModel)
          .save({
            room,
            courseId,
            type,
            staffList: [],
            questions: [],
            allowQuestions: true,
            notes,
            isProfessorQueue,
            config,
          });

        // now for each tag defined in the config, create a QuestionType
        const questionTypes = config.tags ?? {};
        for (const [tagKey, tagValue] of Object.entries(questionTypes)) {
          await transactionalEntityManager
            .getRepository(QuestionTypeModel)
            .insert({
              cid: courseId,
              name: tagValue.display_name,
              color: tagValue.color_hex,
              queueId: createdQueue.id,
            });
        }
      });
    }

    return createdQueue;
  }

  private generateRandomInviteCode(): string {
    return crypto.randomBytes(6).toString('hex');
  }
}
