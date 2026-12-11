import { Module } from '@nestjs/common';
import { QueueModule } from '../queue/queue.module';
import { LoginModule } from '../login/login.module';
import { CalendarService } from './calendar.service';
import { CalendarController } from './calendar.controller';
import { QuestionService } from '../question/question.service';
import { NotificationService } from '../notification/notification.service';
import { QueueChatService } from 'queueChats/queue-chats.service';
import { QueueStaffService } from 'queue/queue-staff/queue-staff.service';

@Module({
  controllers: [CalendarController],
  // ScheduleModule.forRoot() is global and imported once by AppModule; a second
  // forRoot() here creates a separate SchedulerRegistry under Nest 12.
  imports: [QueueModule, LoginModule],
  providers: [
    CalendarService,
    QuestionService,
    NotificationService,
    QueueChatService,
    QueueStaffService,
  ],
})
export class CalendarModule {}
