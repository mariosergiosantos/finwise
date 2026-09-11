const sendTwilioMessage = jest.fn();

jest.mock('../lib/twilio-api.client', () => ({
  sendTwilioMessage: (...args: unknown[]) => sendTwilioMessage(...args),
}));

jest.mock('../config/env', () => ({
  env: {
    TWILIO_WHATSAPP_FROM: '+15559998888',
  },
}));

import { WhatsappNotificationProvider } from './whatsapp-notification.provider';

describe('WhatsappNotificationProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('has the expected channel and provider name', () => {
    const provider = new WhatsappNotificationProvider();
    expect(provider.channel).toBe('WHATSAPP');
    expect(provider.name).toBe('twilio-whatsapp');
  });

  it('sends the raw body via Twilio with the whatsapp: prefix on to/from when there is no templateKey', async () => {
    sendTwilioMessage.mockResolvedValue({ sid: 'WA1', status: 'queued' });
    const provider = new WhatsappNotificationProvider();

    const result = await provider.send({
      id: 'n1',
      channel: 'WHATSAPP',
      recipient: '+15550001111',
      body: 'Corpo cru da notificacao.',
    });

    expect(sendTwilioMessage).toHaveBeenCalledWith({
      to: 'whatsapp:+15550001111',
      from: 'whatsapp:+15559998888',
      body: 'Corpo cru da notificacao.',
    });
    expect(result).toEqual({
      provider: 'twilio-whatsapp',
      messageId: 'WA1',
      metadata: { status: 'queued' },
    });
  });

  it('renders a known templateKey via the short-text registry, ignoring the raw body', async () => {
    sendTwilioMessage.mockResolvedValue({ sid: 'WA2', status: 'queued' });
    const provider = new WhatsappNotificationProvider();

    await provider.send({
      id: 'n2',
      channel: 'WHATSAPP',
      recipient: '+15550001111',
      body: 'Ignored raw body',
      templateKey: 'goal-reached',
      templateData: { goalName: 'Viagem', targetAmount: 3000 },
    });

    expect(sendTwilioMessage).toHaveBeenCalledWith({
      to: 'whatsapp:+15550001111',
      from: 'whatsapp:+15559998888',
      body: expect.stringContaining('Viagem'),
    });
  });

  it('falls back to the raw body when templateKey is unknown', async () => {
    sendTwilioMessage.mockResolvedValue({ sid: 'WA3', status: 'queued' });
    const provider = new WhatsappNotificationProvider();

    await provider.send({
      id: 'n3',
      channel: 'WHATSAPP',
      recipient: '+15550001111',
      body: 'Raw fallback body',
      templateKey: 'does-not-exist',
    });

    expect(sendTwilioMessage).toHaveBeenCalledWith({
      to: 'whatsapp:+15550001111',
      from: 'whatsapp:+15559998888',
      body: 'Raw fallback body',
    });
  });

  it('propagates errors thrown by the Twilio client', async () => {
    sendTwilioMessage.mockRejectedValue(new Error('Twilio down'));
    const provider = new WhatsappNotificationProvider();

    await expect(provider.send({
      id: 'n4',
      channel: 'WHATSAPP',
      recipient: '+15550001111',
      body: 'Body',
    })).rejects.toThrow('Twilio down');
  });
});
