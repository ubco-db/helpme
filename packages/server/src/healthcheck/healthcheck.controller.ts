import { Controller, Get } from '@nestjs/common';

@Controller('healthcheck')
export class HealthcheckController {
  @Get('/')
  health(): string {
    return 'healthy';
  }
}
