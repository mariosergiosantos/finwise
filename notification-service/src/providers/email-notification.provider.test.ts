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

  it('anexa o logo inline (cid) quando o HTML do template o referencia', async () => {
    const provider = new EmailNotificationProvider();

    await provider.send({
      id: 'n-logo',
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'x',
      body: 'x',
      templateKey: 'welcome',
      templateData: { displayName: 'Maria', email: 'maria@test.com' },
    });

    const sent = sendMail.mock.calls[0][0] as { html: string; attachments: Array<Record<string, unknown>> };
    expect(sent.html).toContain('src="cid:finwise-logo"');
    expect(sent.attachments).toHaveLength(1);
    expect(sent.attachments[0]).toMatchObject({ cid: 'finwise-logo', contentType: 'image/png', contentDisposition: 'inline' });
    // PNG de verdade (assinatura 89 50 4E 47), nao um base64 truncado.
    expect((sent.attachments[0].content as Buffer).subarray(0, 4).toString('hex')).toBe('89504e47');
  });

  it('nao anexa nada quando o e-mail e texto cru, sem template', async () => {
    const provider = new EmailNotificationProvider();

    await provider.send({ id: 'n-raw', channel: 'EMAIL', recipient: 'user@test.com', subject: 'S', body: 'B' });

    expect(sendMail.mock.calls[0][0]).not.toHaveProperty('attachments');
  });

  it('renders html and text from a known templateKey, ignoring raw subject/body', async () => {
    const provider = new EmailNotificationProvider();

    await provider.send({
      id: 'n2',
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Ignored subject',
      body: 'Ignored body',
      templateKey: 'welcome',
      templateData: { displayName: 'Maria', email: 'maria@test.com' },
    });

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({
        from: 'FinWise <no-reply@finwise.local>',
        to: 'user@test.com',
        subject: 'Bem-vindo(a) ao FinWise!',
        html: expect.stringContaining('Maria'),
        text: expect.stringContaining('Maria'),
      }),
    );
  });

  it('falls back to raw subject/body when templateKey is unknown', async () => {
    const provider = new EmailNotificationProvider();

    await provider.send({
      id: 'n3',
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Raw subject',
      body: 'Raw body',
      templateKey: 'does-not-exist',
    });

    expect(sendMail).toHaveBeenCalledWith({
      from: 'FinWise <no-reply@finwise.local>',
      to: 'user@test.com',
      subject: 'Raw subject',
      text: 'Raw body',
    });
  });

  it('builds SMTP auth only when credentials are configured', () => {
    expect(buildSmtpAuth('', '')).toBeUndefined();
    expect(buildSmtpAuth('smtp-user', 'smtp-pass')).toEqual({
      user: 'smtp-user',
      pass: 'smtp-pass',
    });
  });
});
