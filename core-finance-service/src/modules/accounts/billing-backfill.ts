/**
 * Preenche o mês da fatura do histórico dos cartões que já têm ciclo, com o mesmo recalculador que roda ao
 * salvar o ciclo. Usado por `scripts/backfill-billing-month.ts`.
 */
import { prisma } from '../../lib/prisma';
import { loadRecalculationRows, planCardRecalculation, type BillingChange } from './billing-recalculation';
import { effectiveCycle } from './card-cycle';

/** Uma linha mudada, com as datas em `AAAA-MM-DD`: é o que o arquivo de desfazer guarda. */
export interface BillingBackfillChange {
  id: string;
  from: { billingDate: string; billingMonth: string | null };
  to: { billingDate: string; billingMonth: string | null };
}

export interface BillingBackfillArgs {
  userId: string | undefined;
  apply: boolean;
  undoFile: string | undefined;
}

export const BILLING_BACKFILL_HELP = `Mes da fatura do historico dos cartoes com ciclo.

  npm run backfill:billing-month -- --user <id>                (simulacao, nao grava)
  npm run backfill:billing-month -- --user <id> --apply        (grava + backfill-billing-month-<ts>.json)
  npm run backfill:billing-month -- --undo <arquivo>           (desfaz o que o --apply gravou)

Sem --user vale para todos os usuarios.`;

export function parseBillingBackfillArgs(argv: string[]): BillingBackfillArgs {
  const args: BillingBackfillArgs = { userId: undefined, apply: false, undoFile: undefined };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    if (flag === '--apply') {
      args.apply = true;
    } else if (flag === '--user' || flag === '--undo') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`${flag} precisa de um valor.`);
      if (flag === '--user') args.userId = value;
      else args.undoFile = value;
      i += 1;
    } else {
      throw new Error(`Argumento desconhecido: ${flag}`);
    }
  }

  return args;
}

export function parseBillingUndoFile(raw: string): { changes: BillingBackfillChange[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Arquivo de desfazer invalido (nao e JSON).');
  }
  const file = parsed as { version?: unknown; changes?: unknown } | null;
  if (!file || file.version !== 1 || !Array.isArray(file.changes)) {
    throw new Error('Arquivo de desfazer invalido (versao ou lista de mudancas ausente).');
  }
  return { changes: file.changes as BillingBackfillChange[] };
}

const day = (date: Date | null): string | null => date?.toISOString().slice(0, 10) ?? null;
const utcDate = (ymd: string) => new Date(`${ymd}T00:00:00.000Z`);
const columns = (state: BillingBackfillChange['from']) => ({
  billingDate: utcDate(state.billingDate),
  billingMonth: state.billingMonth ? utcDate(state.billingMonth) : null,
});

function serialize({ id, from, to }: BillingChange): BillingBackfillChange {
  return {
    id,
    from: { billingDate: day(from.billingDate) as string, billingMonth: day(from.billingMonth) },
    to: { billingDate: day(to.billingDate) as string, billingMonth: day(to.billingMonth) },
  };
}

/** O que mudaria, sem gravar. Cartão sem ciclo fica de fora. */
export async function planBillingBackfill(userId?: string): Promise<BillingBackfillChange[]> {
  const cards = await prisma.account.findMany({
    where: { type: 'credit_card', ...(userId ? { userId } : {}) },
    select: { id: true, userId: true, closingDay: true, dueDay: true, closeDate: true, dueDate: true },
    orderBy: { id: 'asc' },
  });

  const changes: BillingBackfillChange[] = [];
  for (const card of cards) {
    const cycle = effectiveCycle(card);
    if (!cycle) continue;
    // O backfill preenche historico: linha com o mes escolhido pela pessoa fica de fora.
    const rows = (await loadRecalculationRows(prisma, card.userId, card.id)).filter((row) => !row.billingMonthLockedAt);
    changes.push(...planCardRecalculation({ previous: cycle, cycle, rows }).map(serialize));
  }
  return changes;
}

/** Grava e devolve só o que de fato gravou: linha mexida depois do plano fica como está. */
async function write(changes: BillingBackfillChange[], direction: 'apply' | 'undo'): Promise<BillingBackfillChange[]> {
  const written: BillingBackfillChange[] = [];
  for (const change of changes) {
    const [expected, next] = direction === 'apply' ? [change.from, change.to] : [change.to, change.from];
    const { count } = await prisma.transaction.updateMany({
      where: { id: change.id, billingMonthLockedAt: null, ...columns(expected) },
      data: columns(next),
    });
    if (count > 0) written.push(change);
  }
  return written;
}

export const applyBillingBackfill = (changes: BillingBackfillChange[]) => write(changes, 'apply');
export const undoBillingBackfill = (changes: BillingBackfillChange[]) => write(changes, 'undo');

const SAMPLE_SIZE = 10;

/** Só ids e datas: descrições e valores não saem no relatório. */
export function formatBillingBackfillReport(changes: BillingBackfillChange[], options: { apply: boolean }): string {
  if (changes.length === 0) return 'Nada a ajustar: o historico dos cartoes ja tem o mes da fatura.';

  const lines = [
    options.apply ? 'Backfill do mes da fatura (gravou):' : 'Backfill do mes da fatura (simulacao, nada foi gravado):',
    `${changes.length} linhas.`,
    '',
    ...changes.slice(0, SAMPLE_SIZE).map(({ id, from, to }) =>
      `  ${id}  fatura ${from.billingMonth ?? '-'} -> ${to.billingMonth ?? '-'}  vencimento ${from.billingDate} -> ${to.billingDate}`),
  ];
  if (changes.length > SAMPLE_SIZE) lines.push(`  ... e mais ${changes.length - SAMPLE_SIZE}`);
  if (!options.apply) lines.push('', 'Para gravar, rode de novo com --apply.');
  return lines.join('\n');
}
