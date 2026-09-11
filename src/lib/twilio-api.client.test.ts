jest.mock('../config/env', () => ({
  env: {
    TWILIO_API_BASE_URL: 'https://twilio.test',
    TWILIO_ACCOUNT_SID: 'ACtestsid',
    TWILIO_AUTH_TOKEN: 'test-auth-token',
  },
}));

import { sendTwilioMessage } from './twilio-api.client';

describe('sendTwilioMessage', () => {
  const originalFetch = global.fetch;

  beforeEach(() => {
    global.fetch = jest.fn();
  });

  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('posts to the correct Twilio Messages.json URL with Basic Auth and form-encoded body', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({ sid: 'SM123', status: 'queued' }),
    });

    const result = await sendTwilioMessage({
      to: '+15550001111',
      from: '+15559998888',
      body: 'Ola, teste!',
    });

    expect(global.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = (global.fetch as jest.Mock).mock.calls[0];

    expect(url).toBe('https://twilio.test/2010-04-01/Accounts/ACtestsid/Messages.json');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded');

    const expectedAuth = `Basic ${Buffer.from('ACtestsid:test-auth-token').toString('base64')}`;
    expect(init.headers.Authorization).toBe(expectedAuth);

    const bodyParams = new URLSearchParams(init.body);
    expect(bodyParams.get('To')).toBe('+15550001111');
    expect(bodyParams.get('From')).toBe('+15559998888');
    expect(bodyParams.get('Body')).toBe('Ola, teste!');

    expect(result).toEqual({ sid: 'SM123', status: 'queued' });
  });

  it('encodes special characters in the body correctly', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      json: async () => ({ sid: 'SM124', status: 'queued' }),
    });

    await sendTwilioMessage({
      to: '+15550001111',
      from: '+15559998888',
      body: 'Ola & bem-vindo! 100% grátis + confirmação',
    });

    const [, init] = (global.fetch as jest.Mock).mock.calls[0];
    const bodyParams = new URLSearchParams(init.body);
    expect(bodyParams.get('Body')).toBe('Ola & bem-vindo! 100% grátis + confirmação');
  });

  it('throws an Error using the Twilio JSON error message on non-2xx responses', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      text: async () => JSON.stringify({ message: 'The From phone number is not valid.', code: 21212 }),
    });

    await expect(sendTwilioMessage({
      to: '+15550001111',
      from: 'invalid',
      body: 'oi',
    })).rejects.toThrow('The From phone number is not valid.');
  });

  it('falls back to the raw response text when the error body is not valid JSON', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: false,
      text: async () => 'Internal Server Error',
    });

    await expect(sendTwilioMessage({
      to: '+15550001111',
      from: '+15559998888',
      body: 'oi',
    })).rejects.toThrow('Internal Server Error');
  });
});
