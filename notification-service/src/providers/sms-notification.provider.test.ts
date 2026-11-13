const sendTwilioMessage = jest.fn();

jest.mock('../lib/twilio-api.client', () => ({
  sendTwilioMessage: (...args: unknown[]) => sendTwilioMessage(...args),
}));

jest.mock('../config/env', () => ({
  env: {
    TWILIO_SMS_FROM: '+15559998888',
  },
}));

import { SmsNotificationProvider } from './sms-notification.provider';

describe('SmsNotificationProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('has the expected channel and provider name', () => {
    const provider = new SmsNotificationProvider();
    expect(provider.channel).toBe('SMS');
    expect(provider.name).toBe('twilio-sms');
  });

  it('sends the raw body via Twilio when there is no templateKey', async () => {
    sendTwilioMessage.mockResolvedValue({ sid: 'SM1', status: 'queued' });
    const provider = new SmsNotificationProvider();

    const result = await provider.send({
      id: 'n1',
      channel: 'SMS',
      recipient: '+15550001111',
      body: 'Corpo cru da notificacao.',
    });

    expect(sendTwilioMessage).toHaveBeenCalledWith({
      to: '+15550001111',
      from: '+15559998888',
      body: 'Corpo cru da notificacao.',
    });
    expect(result).toEqual({
      provider: 'twilio-sms',
      messageId: 'SM1',
      metadata: { status: 'queued' },
    });
  });

  it('renders a known templateKey via the short-text registry, ignoring the raw body', async () => {
    sendTwilioMessage.mockResolvedValue({ sid: 'SM2', status: 'queued' });
    const provider = new SmsNotificationProvider();

    await provider.send({
      id: 'n2',
      channel: 'SMS',
      recipient: '+15550001111',
      body: 'Ignored raw body',
      templateKey: 'welcome',
      templateData: { displayName: 'Maria', email: 'maria@test.com' },
    });

    expect(sendTwilioMessage).toHaveBeenCalledWith({
      to: '+15550001111',
      from: '+15559998888',
      body: expect.stringContaining('Maria'),
    });
  });

  it('falls back to the raw body when templateKey is unknown', async () => {
    sendTwilioMessage.mockResolvedValue({ sid: 'SM3', status: 'queued' });
    const provider = new SmsNotificationProvider();

    await provider.send({
      id: 'n3',
      channel: 'SMS',
      recipient: '+15550001111',
      body: 'Raw fallback body',
      templateKey: 'does-not-exist',
    });

    expect(sendTwilioMessage).toHaveBeenCalledWith({
      to: '+15550001111',
      from: '+15559998888',
      body: 'Raw fallback body',
    });
  });

  it('propagates errors thrown by the Twilio client', async () => {
    sendTwilioMessage.mockRejectedValue(new Error('Twilio down'));
    const provider = new SmsNotificationProvider();

    await expect(provider.send({
      id: 'n4',
      channel: 'SMS',
      recipient: '+15550001111',
      body: 'Body',
    })).rejects.toThrow('Twilio down');
  });

  it('envia o SMS sem acentos para não cair em UCS-2 (70 caracteres por segmento)', async () => {
    sendTwilioMessage.mockResolvedValue({ sid: 'SM3', status: 'queued' });
    const provider = new SmsNotificationProvider();

    await provider.send({
      id: 'n3',
      channel: 'SMS',
      recipient: '+15550001111',
      body: 'x',
      templateKey: 'goal-reached',
      templateData: { goalName: 'Reserva de emergência', targetAmount: 1500 },
    });

    const sent = sendTwilioMessage.mock.calls[0][0] as { body: string };
    expect(sent.body).toContain('Voce atingiu');
    expect(sent.body).toContain('emergencia');
    // Só ASCII: qualquer outro caractere (acento, espaço do R$) joga o SMS para UCS-2.
    // eslint-disable-next-line no-control-regex
    expect(/^[\x00-\x7F]*$/.test(sent.body)).toBe(true);
  });
});
