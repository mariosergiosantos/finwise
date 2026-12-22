import { invoiceDueDate } from '../accounts/card-cycle';

/** Linha candidata: compra manual de cartao de credito com ciclo, ainda gravada na data da compra. */
export interface InvoiceCompetenceRow {
  id: string;
  description: string;
  accountId: string;
  transactionDate: string;
  billingDate: string;
  closingDay: number;
  dueDay: number;
}

export interface InvoiceCompetenceChange {
  id: string;
  description: string;
  accountId: string;
  from: { billingDate: string };
  to: { billingDate: string };
}

export interface InvoiceCompetencePlan {
  changes: InvoiceCompetenceChange[];
  unchanged: number;
  /** Quantas linhas cada mes de vencimento tinha antes e depois (AAAA-MM -> contagem). */
  byMonthBefore: Record<string, number>;
  byMonthAfter: Record<string, number>;
}

/**
 * Leva o vencimento (billingDate) de cada compra manual de cartao para o dia que o ciclo do
 * cartao fecha/vencera aquela compra (invoiceDueDate). A data da compra nao muda: so o mes em
 * que a compra entra na fatura. Linhas em que o vencimento ja esta certo ficam de fora.
 */
export function planInvoiceCompetenceBackfill(rows: InvoiceCompetenceRow[]): InvoiceCompetencePlan {
  const changes: InvoiceCompetenceChange[] = [];
  const byMonthBefore: Record<string, number> = {};
  const byMonthAfter: Record<string, number> = {};

  for (const row of rows) {
    const due = invoiceDueDate(row.transactionDate, row.closingDay, row.dueDay);
    byMonthBefore[row.billingDate.slice(0, 7)] = (byMonthBefore[row.billingDate.slice(0, 7)] ?? 0) + 1;
    byMonthAfter[due.slice(0, 7)] = (byMonthAfter[due.slice(0, 7)] ?? 0) + 1;
    if (due === row.billingDate) continue;
    changes.push({
      id: row.id,
      description: row.description,
      accountId: row.accountId,
      from: { billingDate: row.billingDate },
      to: { billingDate: due },
    });
  }

  // Chaves em ordem cronologica ajuda a leitura do relatorio (e o teste nao depende da ordem de insercao).
  return {
    changes,
    unchanged: rows.length - changes.length,
    byMonthBefore: sortKeys(byMonthBefore),
    byMonthAfter: sortKeys(byMonthAfter),
  };
}

export interface InvoiceCompetenceBackfillArgs {
  userId?: string;
  apply: boolean;
  undoFile?: string;
}

export const INVOICE_BACKFILL_HELP = `Competencia de fatura: grava o vencimento pelo ciclo do cartao nas compras manuais ainda na data da compra.

  npm run backfill:invoice-competence                         (dry-run, nao grava)
  npm run backfill:invoice-competence -- --user <id>          (dry-run de um usuario)
  npm run backfill:invoice-competence -- --user <id> --apply  (grava e gera backfill-invoice-competence-<ts>.json)
  npm run backfill:invoice-competence -- --undo <arquivo>     (desfaz o que o --apply gravou)

So entram contas de cartao de credito manuais (com fechamento e vencimento) e lancamentos manuais
sem bill_id e com billing_date = transaction_date. Cartao conectado, estorno (bill_id preenchido)
e contas sem ciclo ficam de fora.`;

export function parseInvoiceCompetenceArgs(argv: string[]): InvoiceCompetenceBackfillArgs {
  const args: InvoiceCompetenceBackfillArgs = { apply: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--apply') {
      args.apply = true;
    } else if (arg === '--user') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--user exige o id do usuario');
      args.userId = value;
      i += 1;
    } else if (arg === '--undo') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error('--undo exige o caminho do arquivo gerado pelo --apply');
      args.undoFile = value;
      i += 1;
    } else {
      throw new Error(`Argumento desconhecido: ${arg} (use --help para ver as opcoes)`);
    }
  }
  if (args.undoFile && (args.apply || args.userId)) {
    throw new Error('--undo nao combina com --apply nem --user');
  }
  return args;
}

export function parseInvoiceCompetenceUndoFile(raw: string): { changes: InvoiceCompetenceChange[] } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Arquivo de undo nao e JSON valido');
  }
  const changes = (parsed as { changes?: unknown } | null)?.changes;
  if (!Array.isArray(changes)) throw new Error('Arquivo de undo sem a lista changes');
  for (const change of changes) {
    const c = change as Partial<InvoiceCompetenceChange>;
    const from = c?.from?.billingDate;
    const to = c?.to?.billingDate;
    if (typeof c?.id !== 'string' || typeof from !== 'string' || typeof to !== 'string') {
      throw new Error('Arquivo de undo com linha invalida (esperado id, from.billingDate e to.billingDate)');
    }
  }
  return { changes: changes as InvoiceCompetenceChange[] };
}

export function formatInvoiceCompetenceReport(plan: InvoiceCompetencePlan, options: { apply: boolean }): string {
  const total = plan.changes.length + plan.unchanged;
  const lines: string[] = [];
  lines.push(`${options.apply ? 'Aplicado' : 'Simulacao (dry-run; use --apply para gravar)'}: competencia de fatura`);
  lines.push(`  linhas analisadas: ${total}`);
  lines.push(`  a corrigir agora: ${plan.changes.length}`);
  lines.push(`  ja certas: ${plan.unchanged}`);
  lines.push('  por mes de vencimento (antes -> depois; total geral constante):');
  const months = [...new Set([...Object.keys(plan.byMonthBefore), ...Object.keys(plan.byMonthAfter)])].sort();
  for (const month of months) {
    const before = plan.byMonthBefore[month] ?? 0;
    const after = plan.byMonthAfter[month] ?? 0;
    lines.push(`    ${month}: ${before} -> ${after}`);
  }
  for (const change of plan.changes.slice(0, 20)) {
    lines.push(`  ${change.id} ${change.description.slice(0, 40)}: ${change.from.billingDate} -> ${change.to.billingDate}`);
  }
  if (plan.changes.length > 20) lines.push(`  ... e mais ${plan.changes.length - 20} linhas`);
  return lines.join('\n');
}

function sortKeys(record: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => a.localeCompare(b)));
}
