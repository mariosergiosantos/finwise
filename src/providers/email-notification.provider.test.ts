const sendMail = jest.fn();

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({ sendMail })),
}));

import nodemailer from 'nodemailer';
import { buildSmtpAuth, EmailNotificationProvider } from './email-notification.provider';

describe('EmailNotificationProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    sendMail.mockResolvedValue({ messageId: 'smtp-message-id' });
  });

  it('sends e-mail through SMTP', async () => {
    const provider = new EmailNotificationProvider();

    const result = await provider.send({
      id: 'n1',
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Subject',
      body: 'Body',
    });

    expect(nodemailer.createTransport).toHaveBeenCalledWith(expect.objectContaining({
      host: 'localhost',
      port: 1025,
      secure: false,
    }));
    expect(sendMail).toHaveBeenCalledWith({
      from: 'FinWise <no-reply@finwise.local>',
      to: 'user@test.com',
      subject: 'Subject',
      text: 'Body',
    });
    expect(result).toEqual({ provider: 'smtp', messageId: 'smtp-message-id' });
  });

  it('builds SMTP auth only when credentials are configured', () => {
    expect(buildSmtpAuth('', '')).toBeUndefined();
    expect(buildSmtpAuth('smtp-user', 'smtp-pass')).toEqual({
      user: 'smtp-user',
      pass: 'smtp-pass',
    });
  });
});
