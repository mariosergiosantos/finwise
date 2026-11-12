import { createHash, timingSafeEqual } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';
import { prisma } from '../../lib/prisma';

const HANDLED_EVENTS = new Set([
  'item/created',
  'item/updated',
  'item/error',
  'item/deleted',
  'transactions/created',
  'transactions/updated',
  'transactions/deleted',
]);

const UNIQUE_VIOLATION = 'P2002';

const notificationSchema = z.object({
  event: z.string(),
  eventId: z.string().min(1),
  clientId: z.string().optional(),
  itemId: z.string().optional(),
  accountId: z.string().optional(),
  transactionIds: z.array(z.string()).optional(),
  transactionsCreatedAtFrom: z.string().optional(),
});

export type WebhookOutcome = 'accepted' | 'ignored' | 'unauthorized';

function digest(value: string): Buffer {
  return createHash('sha256').update(value).digest();
}

export class OpenFinanceWebhookService {
  constructor(private readonly config: { clientId: string; secrets: string[] }) {}

  /**
   * So grava: o processamento fica para o worker, porque a Pluggy exige 2xx em ate 10 s.
   * Uma falha de banco sobe como 5xx de proposito, ja que 4xx nunca e reentregue.
   */
  async receive(providedSecret: string | undefined, body: unknown): Promise<WebhookOutcome> {
    if (!this.isAuthorized(providedSecret)) return 'unauthorized';

    const parsed = notificationSchema.safeParse(body);
    if (!parsed.success) return 'ignored';

    const { event, eventId, clientId, itemId, ...payload } = parsed.data;

    if (clientId && clientId !== this.config.clientId) return 'ignored';
    if (!HANDLED_EVENTS.has(event)) return 'ignored';

    try {
      await prisma.openFinanceWebhookEvent.create({
        data: { eventId, event, itemId, payload: payload as Prisma.InputJsonValue },
      });
    } catch (error) {
      const isDuplicate = error instanceof Prisma.PrismaClientKnownRequestError && error.code === UNIQUE_VIOLATION;
      if (!isDuplicate) throw error;
    }

    return 'accepted';
  }

  private isAuthorized(providedSecret: string | undefined): boolean {
    if (!providedSecret) return false;

    const provided = digest(providedSecret);
    return this.config.secrets.some((secret) => timingSafeEqual(provided, digest(secret)));
  }
}
