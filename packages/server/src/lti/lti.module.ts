import { Module } from '@nestjs/common';
import { LtiController } from './lti.controller';
import { LtiService } from './lti.service';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { RedisProfileModule } from '../redisProfile/redis-profile.module';
import { MailModule } from '../mail/mail.module';
import { LtiAuthController } from './lti-auth.controller';
import { LoginModule } from '../login/login.module';
import { AuthModule } from '../auth/auth.module';
import { OrganizationModule } from '../organization/organization.module';
import { EmbeddableQuestionModule } from './embeddable-question/embeddable-question.module';
import { AutograderModule } from './autograder/autograder.module';

@Module({
  controllers: [LtiController, LtiAuthController],
  // AuthService and LoginService are provided by AuthModule and LoginModule
  // above. Re-providing them created a second AuthService instance, which
  // registered the same named cron job twice (Nest 12 throws on duplicates).
  providers: [LtiService],
  imports: [
    AuthModule,
    OrganizationModule,
    LoginModule,
    EmbeddableQuestionModule,
    AutograderModule,
    JwtModule.registerAsync({
      imports: [ConfigModule, RedisProfileModule, MailModule],
      inject: [ConfigService],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get('JWT_SECRET'),
      }),
    }),
  ],
})
export class LtiModule {}
