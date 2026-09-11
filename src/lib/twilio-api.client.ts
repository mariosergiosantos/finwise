import { env } from '../config/env';

export type TwilioMessageRequest = {
  to: string;
  from: string;
  body: string;
};

export type TwilioMessageResult = {
  sid: string;
  status: string;
};

type TwilioErrorBody = {
  message?: string;
  code?: number;
};

export async function sendTwilioMessage(input: TwilioMessageRequest): Promise<TwilioMessageResult> {
  const url = `${env.TWILIO_API_BASE_URL}/2010-04-01/Accounts/${env.TWILIO_ACCOUNT_SID}/Messages.json`;
  const auth = Buffer.from(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`).toString('base64');

  const body = new URLSearchParams();
  body.set('To', input.to);
  body.set('From', input.from);
  body.set('Body', input.body);

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: body.toString(),
  });

  if (!response.ok) {
    const rawText = await response.text();
    let message = rawText;

    try {
      const parsed = JSON.parse(rawText) as TwilioErrorBody;
      if (parsed?.message) {
        message = parsed.message;
      }
    } catch {
      // resposta nao era JSON parseavel — usa o texto cru como fallback.
    }

    throw new Error(message);
  }

  const result = (await response.json()) as TwilioMessageResult;
  return { sid: result.sid, status: result.status };
}
