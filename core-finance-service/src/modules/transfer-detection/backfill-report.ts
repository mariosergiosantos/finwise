import { AUTO_DETECTION_WINDOW_DAYS } from './transfer-detection.constants';
import type { AccountType, ExclusionReason, TransactionType } from '@prisma/client';
import { CARD_PAYMENT_DESCRIPTION } from '../open-finance/open-finance.mappers';
import type { DetectionReport, ReportItem, ReportPair } from './transfer-detection.service';

export interface BackfillArgs {
  userId: string | null;
  apply: boolean;
  undoFile: string | null;
}

export const BACKFILL_HELP = `Uso: npm run backfill:transfers -- --user <id> [--apply | --undo <arquivo>]

  (padrão)         dry-run: detecta e imprime o relatório, sem gravar nada
  --dry-run        igual ao padrão
  --user <id>      usuário alvo (obrigatório com --apply e --undo)
  --apply          grava as marcações e escreve backfill-transfers-<timestamp>.json
  --undo <arquivo> desfaz as marcações listadas no arquivo gerado por --apply

ATENÇÃO: o --undo não registra descarte. O sync do Open Finance reexecuta a detecção
nos últimos ${AUTO_DETECTION_WINDOW_DAYS} dias, então os pares desse período podem ser marcados de novo no
próximo sync. A importação de arquivo só procura pares para as linhas que acabou de gravar
e não remarca os pares desfeitos.`;

export function parseBackfillArgs(argv: string[]): BackfillArgs {
  let userId: string | null = null;
  let apply = false;
  let undoFile: string | null = null;

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') continue;
    if (arg === '--apply') {
      apply = true;
    } else if (arg === '--user' || arg === '--undo') {
      const value = argv[i + 1];
      if (!value || value.startsWith('--')) throw new Error(`${arg} exige um valor`);
      if (arg === '--user') userId = value;
      else undoFile = value;
      i += 1;
    } else {
      throw new Error(`Argumento desconhecido: ${arg}`);
    }
  }

  if (apply && undoFile) throw new Error('--apply e --undo não podem ser usados juntos');
  if (apply && !userId) throw new Error('--apply exige --user <id>');
  if (undoFile && !userId) throw new Error('--undo exige --user <id>');
  return { userId, apply, undoFile };
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const DESCRIPTION_MAX = 40;

function money(value: number): string {
  // Intl usa espaço não separável entre R$ e o número; normaliza para facilitar leitura/teste.
  return brl.format(value).replace(/\u00a0/g, ' ');
}

function line(item: ReportItem): string {
  return `${item.date}  ${money(item.amount).padStart(16)}  ${item.description.slice(0, DESCRIPTION_MAX)}  [${item.accountName}]`;
}

function pairSection(title: string, pairs: ReportPair[]): string[] {
  const total = pairs.reduce((sum, pair) => sum + pair.expense.amount, 0);
  const out = [`${title} (${pairs.length}) - total ${money(total)}`];
  for (const pair of pairs) {
    const already = (id: string) => (pair.markId && pair.markId !== id ? '  (já fora dos totais)' : '');
    out.push(
      `  - ${pair.reason}`,
      `      saída:   ${line(pair.expense)}${already(pair.expense.id)}`,
      `      entrada: ${line(pair.income)}${already(pair.income.id)}`,
    );
  }
  return out;
}

export function formatReport(report: DetectionReport): string {
  const selfTotal = report.selfPix.reduce((sum, item) => sum + item.amount, 0);
  const out: string[] = [
    report.applied ? 'Detecção de transferências: APLICADO' : 'Detecção de transferências: DRY-RUN (nada foi gravado)',
    '',
    ...pairSection('Automáticos', report.autoPairs),
    '',
    ...pairSection('Sugestões', report.suggestedPairs),
    '',
    `PIX do titular (${report.selfPix.length}) - total ${money(selfTotal)}`,
    ...report.selfPix.map((item) => `  - ${line(item)}`),
    '',
    ...pairSection('Descartados (compra de cartão)', report.discardedCardPurchases),
    '',
    `Transações alteradas: ${report.changedTransactionIds.length}`,
  ];
  return out.join('\n');
}

export interface ReasonInput {
  transferGroupId: string | null;
  goalContributionId: string | null;
  description: string;
  type: TransactionType;
  accountType: AccountType;
}

// Aplicação/resgate de investimento pela descrição. O mapper do Open Finance só reconhece
// por operationType/categoryId (que não ficam na transação), então aqui a regex é conservadora:
// precisa começar por "aplicação"/"resgate" seguido de um produto de investimento.
const INVESTMENT_DESCRIPTION = /^(aplica[cç][aã]o|resgate)\s+(cdb|rdb|lci|lca|fundo|fundos|renda fixa|tesouro|financeira|aplic)/i;

/** Motivo de exclusão de linhas marcadas antes da feature; null deixa a linha sem motivo. */
export function classifyExclusionReason(tx: ReasonInput): ExclusionReason | null {
  if (tx.goalContributionId) return 'goal_contribution';
  if (tx.transferGroupId) return 'own_transfer';
  const description = tx.description.trim();
  if (tx.type === 'income' && (CARD_PAYMENT_DESCRIPTION.test(description) || tx.accountType === 'credit_card')) {
    return 'bill_payment';
  }
  if (INVESTMENT_DESCRIPTION.test(description)) return 'investment';
  return null;
}
