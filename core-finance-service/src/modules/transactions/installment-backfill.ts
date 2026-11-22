import { resolveImportedInstallment } from './installment-import';

/** Linha importada de fatura, ainda sem numero de parcela gravado (datas YYYY-MM-DD). */
export interface InstallmentBackfillRow {
  id: string;
  description: string;
  transactionDate: string;
  billingDate: string;
}

interface InstallmentState {
  transactionDate: string;
  installmentNumber: number | null;
  installmentsTotal: number | null;
}

export interface InstallmentChange {
  id: string;
  description: string;
  from: InstallmentState;
  to: InstallmentState;
}

export interface InstallmentBackfillPlan {
  changes: InstallmentChange[];
  /** Linhas que mudam de data (parcela 2 em diante). */
  moved: number;
  /** Linhas que so ganham numero e total da parcela. */
  numbersOnly: number;
}

/**
 * Parcelas ja gravadas por importacao de fatura com a data da compra original: leva cada uma para o mes da fatura
 * (mesma regra do importador, ver `resolveImportedInstallment`) e grava numero e total. So entra linha cuja
 * cobranca cai num mes depois da data: e o sinal de que o mes da fatura foi escolhido na importacao. Importacao
 * sem isso (cobranca igual a data) fica de fora, porque o mes da fatura nao e conhecido.
 */
export function planInstallmentBackfill(rows: InstallmentBackfillRow[]): InstallmentBackfillPlan {
  const changes: InstallmentChange[] = [];
  let moved = 0;
  let numbersOnly = 0;

  for (const row of rows) {
    if (row.billingDate.slice(0, 7) <= row.transactionDate.slice(0, 7)) continue;

    const resolved = resolveImportedInstallment(row.description, row.transactionDate, row.billingDate);
    if (resolved.installmentNumber === null) continue;

    changes.push({
      id: row.id,
      description: row.description,
      from: { transactionDate: row.transactionDate, installmentNumber: null, installmentsTotal: null },
      to: resolved,
    });
    if (resolved.transactionDate === row.transactionDate) numbersOnly += 1;
    else moved += 1;
  }

  return { changes, moved, numbersOnly };
}

export interface InstallmentBackfillArgs {
  userId: string | undefined;
  apply: boolean;
  undoFile: string | undefined;
}

export const BACKFILL_HELP = `Parcelas de fatura importada: leva a parcela da data da compra para o mes da fatura.

  npm run backfill:installments -- --user <id>                (simulacao, nao grava)
  npm run backfill:installments -- --user <id> --apply        (grava + backfill-installments-<ts>.json)
  npm run backfill:installments -- --undo <arquivo>           (desfaz o que o --apply gravou)

Sem --user vale para todos os usuarios.`;

export function parseInstallmentBackfillArgs(argv: string[]): InstallmentBackfillArgs {
  const args: InstallmentBackfillArgs = { userId: undefined, apply: false, undoFile: undefined };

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

export function parseInstallmentUndoFile(raw: string): { changes: InstallmentChange[] } {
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
  return { changes: file.changes as InstallmentChange[] };
}

const SAMPLE_SIZE = 10;

export function formatInstallmentBackfillReport(plan: InstallmentBackfillPlan, options: { apply: boolean }): string {
  if (plan.changes.length === 0) return 'Nada a ajustar: nenhuma parcela importada fora do mes da fatura.';

  const lines = [
    options.apply ? 'Backfill de parcelas (gravou):' : 'Backfill de parcelas (simulacao, nada foi gravado):',
    `${plan.changes.length} linhas: ${plan.moved} mudam de data e ${plan.numbersOnly} so ganham numero e total da parcela.`,
    '',
  ];
  for (const change of plan.changes.slice(0, SAMPLE_SIZE)) {
    const { from, to } = change;
    lines.push(
      `  ${change.description}  ${from.transactionDate} -> ${to.transactionDate}  (${to.installmentNumber}/${to.installmentsTotal})`,
    );
  }
  if (plan.changes.length > SAMPLE_SIZE) lines.push(`  ... e mais ${plan.changes.length - SAMPLE_SIZE}`);
  if (!options.apply) lines.push('', 'Para gravar, rode de novo com --apply.');
  return lines.join('\n');
}
