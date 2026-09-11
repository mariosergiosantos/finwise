import { createNotificationBodySchema } from './notifications.schema';

describe('createNotificationBodySchema', () => {
  it('requires subject for EMAIL notifications', () => {
    const result = createNotificationBodySchema.safeParse({
      channel: 'EMAIL',
      recipient: 'user@test.com',
      body: 'Body',
    });

    expect(result.success).toBe(false);
  });

  it('accepts EMAIL notifications with subject', () => {
    const result = createNotificationBodySchema.safeParse({
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Subject',
      body: 'Body',
    });

    expect(result.success).toBe(true);
  });

  it('accepts SMS notifications with a valid E.164 recipient', () => {
    const result = createNotificationBodySchema.safeParse({
      channel: 'SMS',
      recipient: '+5511999999999',
      body: 'Body',
    });

    expect(result.success).toBe(true);
  });

  it('rejects SMS notifications with a non-E.164 recipient', () => {
    const result = createNotificationBodySchema.safeParse({
      channel: 'SMS',
      recipient: '11999999999',
      body: 'Body',
    });

    expect(result.success).toBe(false);
  });

  it('accepts WHATSAPP notifications with a valid E.164 recipient', () => {
    const result = createNotificationBodySchema.safeParse({
      channel: 'WHATSAPP',
      recipient: '+5511999999999',
      body: 'Body',
    });

    expect(result.success).toBe(true);
  });

  it('rejects WHATSAPP notifications with a non-E.164 recipient', () => {
    const result = createNotificationBodySchema.safeParse({
      channel: 'WHATSAPP',
      recipient: 'not-a-phone-number',
      body: 'Body',
    });

    expect(result.success).toBe(false);
  });

  it('does not require E.164 recipient for EMAIL', () => {
    const result = createNotificationBodySchema.safeParse({
      channel: 'EMAIL',
      recipient: 'user@test.com',
      subject: 'Subject',
      body: 'Body',
    });

    expect(result.success).toBe(true);
  });
});
