import { prisma } from '../../lib/prisma';
import type { InboxEvent } from './open-finance.sync.service';

const BATCH_SIZE = 20;
const MAX_ATTEMPTS = 10;
const MAX_BACKOFF_MS = 6 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

type ClaimedEvent = InboxEvent & { id: string; attempts: number };
type EventHandler = { handleEvent(event: InboxEvent): Promise<void> };

/**
 * SKIP LOCKED deixa varias replicas consumirem sem pegar o mesmo evento. O next_attempt_at
 * futuro funciona como lease: se o processo morrer no meio, o evento volta a ser elegivel.
 */
function claimEvents(): Promise<ClaimedEvent[]> {
  return prisma.$queryRaw<ClaimedEvent[]>`
    UPDATE "open_finance_webhook_events"
    SET "status" = 'processing',
        "attempts" = "attempts" + 1,
        "next_attempt_at" = NOW() + INTERVAL '10 minutes'
    WHERE "id" IN (
      SELECT "id" FROM "open_finance_webhook_events"
      WHERE "status" IN ('pending', 'processing') AND "next_attempt_at" <= NOW()
      ORDER BY "created_at"
      LIMIT ${BATCH_SIZE}
      FOR UPDATE SKIP LOCKED
    )
    RETURNING "id", "event", "item_id" AS "itemId", "payload", "attempts"
  `;
}

function failureData(attempts: number, now: Date) {
  if (attempts >= MAX_ATTEMPTS) {
    return { status: 'failed' as const };
  }

  const backoff = Math.min(2 ** attempts * MINUTE_MS, MAX_BACKOFF_MS);
  return { status: 'pending' as const, nextAttemptAt: new Date(now.getTime() + backoff) };
}

export async function processPendingEvents(handler: EventHandler, now: () => Date = () => new Date()): Promise<number> {
  const events = await claimEvents();

  for (const { id, attempts, ...event } of events) {
    try {
      await handler.handleEvent(event);
      await prisma.openFinanceWebhookEvent.update({
        where: { id },
        data: { status: 'processed', processedAt: now() },
      });
    } catch (error) {
      // Sem detalhes do evento no log: so tipo e id.
      console.warn(`[OpenFinanceInbox] falha em ${event.event} (${id}):`, error instanceof Error ? error.message : error);
      await prisma.openFinanceWebhookEvent.update({ where: { id }, data: failureData(attempts, now()) });
    }
  }

  return events.length;
}
