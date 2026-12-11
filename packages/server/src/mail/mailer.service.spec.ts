import * as nodemailer from 'nodemailer';
import { MailerInstance } from './mailer.service';

const sendMail = jest.fn().mockResolvedValue({
  messageId: 'message-id',
  accepted: ['student@ubc.ca'],
  rejected: [],
});

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({ sendMail })),
}));

describe('MailerInstance', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('passes the transport config and default sender to nodemailer', () => {
    new MailerInstance({
      service: 'gmail',
      auth: { user: 'support@ubc.ca', pass: 'password' },
    });

    expect(nodemailer.createTransport).toHaveBeenCalledWith(
      expect.objectContaining({ service: 'gmail' }),
      {
        from: {
          name: '"HelpMe Support"',
          address: 'support@ubc.ca',
        },
      },
    );
  });

  it('maps the nodemailer result into SentEmailResponse', async () => {
    const instance = new MailerInstance({
      service: 'gmail',
      auth: { user: 'support@ubc.ca', pass: 'password' },
    });

    await expect(
      instance.sendMail({
        to: 'student@ubc.ca',
        subject: 'Test',
        html: '<p>Hello</p>',
      }),
    ).resolves.toEqual({
      messageId: 'message-id',
      accepted: ['student@ubc.ca'],
      rejected: [],
    });
  });
});
