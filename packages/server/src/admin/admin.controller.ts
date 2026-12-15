import { Controller, Get, UseGuards } from '@nestjs/common';
import { AdminService } from './admin.service';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { AdminRoleGuard } from '../guards/admin-role.guard';
import { EmailVerifiedGuard } from '../guards/email-verified.guard';
import { CronJob } from 'cron';
import { SchedulerRegistry } from '@nestjs/schedule';

@Controller('admin')
@UseGuards(JwtAuthGuard, EmailVerifiedGuard, AdminRoleGuard)
export class AdminController {
  constructor(
    private adminService: AdminService,
    private schedulerRegistry: SchedulerRegistry,
  ) {}

  /**
   * Gets all cron jobs for the system.
   */
  @Get('cronjobs')
  async getAllCronJobs(): Promise<any[] | CronJob[]> {
    const jobs = this.schedulerRegistry.getCronJobs();
    const jobsArray = Array.from(jobs.entries()).map(([key, job]) => {
      // cron v4 renamed the `running` flag to `isActive`.
      const nextDates = job.isActive ? job.nextDates(10) : [];
      return {
        id: key,
        cronTime: job.cronTime.source,
        running: job.isActive,
        nextDates: nextDates,
        lastExecution: job.lastExecution,
        runOnce: job.runOnce,
      };
    });
    return jobsArray;
  }
}
