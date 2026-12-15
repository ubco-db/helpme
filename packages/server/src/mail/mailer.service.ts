import * as nodemailer from 'nodemailer';
import type { SendMailOptions } from 'nodemailer';
import SMTPTransport from 'nodemailer/lib/smtp-transport';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SentEmailResponse } from '@koh/common';

export interface SendMailParams extends SendMailOptions {
  transporterName?: string;
}

type MailerConfig = (SMTPTransport | SMTPTransport.Options) & {
  service?: string;
  name?: string;
};

@Injectable()
export class MailerService {
  private mailerInstances: Record<string, MailerInstance> = {};

  constructor(configService: ConfigService) {
    this.registerMailer({
      name: 'default',
      service: 'gmail',
      auth: {
        user: configService.get<string>('GMAIL_USER'),
        pass: configService.get<string>('GMAIL_PASSWORD'),
      },
    });
  }

  registerMailer(config: MailerConfig): string {
    if (!this.mailerInstances[config.name ?? config.service]) {
      this.mailerInstances[config.name ?? config.service] = new MailerInstance(
        config,
      );
    }
    return config.name ?? config.service;
  }

  async sendMail(options: SendMailParams): Promise<SentEmailResponse> {
    const name = options.transporterName ?? 'default';
    if (!this.mailerInstances[name]) {
      throw new ReferenceError(`Transporter object undefined`);
    }
    return await this.mailerInstances[name].sendMail(options);
  }
}

export class MailerInstance {
  public name: string;
  private readonly transporter: nodemailer.Transporter;
  constructor(transport: MailerConfig) {
    this.name = transport.service ?? transport.name;
    const auth = transport.auth;
    const user =
      auth && typeof auth === 'object' ? (auth.user ?? undefined) : undefined;
    this.transporter = nodemailer.createTransport(transport, {
      from: {
        name: '"HelpMe Support"',
        address: user,
      },
    });
  }

  async sendMail(options: SendMailParams): Promise<SentEmailResponse> {
    const info = await this.transporter.sendMail(options);
    return {
      messageId: info.messageId,
      accepted: info.accepted ?? [],
      rejected: info.rejected ?? [],
    };
  }
}
