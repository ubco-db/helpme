import { DynamicModule, Module } from '@nestjs/common';
import { ChatbotDataSourceService } from './chatbot-datasource.service';
import * as options from '../../../chatbot_ormconfig';
import type { DataSourceOptions } from 'typeorm';

@Module({
  providers: [
    {
      provide: ChatbotDataSourceService,
      useFactory: () => {
        return new ChatbotDataSourceService(
          options as Extract<DataSourceOptions, { type: 'postgres' }>,
        );
      },
    },
  ],
  exports: [ChatbotDataSourceService],
})
export class ChatbotDataSourceModule {
  static forRoot(
    connectionOptions: Extract<DataSourceOptions, { type: 'postgres' }>,
  ): DynamicModule {
    return {
      module: ChatbotDataSourceModule,
      providers: [
        {
          provide: ChatbotDataSourceService,
          useFactory: () => {
            return new ChatbotDataSourceService(connectionOptions);
          },
        },
      ],
      exports: [ChatbotDataSourceService],
    };
  }
}
