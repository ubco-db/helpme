import { LMSIntegrationController } from './lmsIntegration.controller';
import { Module } from '@nestjs/common';
import { LMSIntegrationService } from './lmsIntegration.service';
import { LMSIntegrationAdapter } from './lmsIntegration.adapter';
import { ChatbotModule } from '../chatbot/chatbot.module';
import { ChatbotApiService } from '../chatbot/chatbot-api.service';
import { SyncLMSCommand } from './sync_lms.command';
import { CacheModule } from '@nestjs/cache-manager';
import { OrganizationService } from '../organization/organization.service';

@Module({
  imports: [ChatbotModule, CacheModule.register()],
  controllers: [LMSIntegrationController],
  providers: [
    LMSIntegrationService,
    LMSIntegrationAdapter,
    ChatbotApiService,
    OrganizationService,
    SyncLMSCommand,
  ],
  exports: [LMSIntegrationService],
})
export class LmsIntegrationModule {}
