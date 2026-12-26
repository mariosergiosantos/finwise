import type { AccountType, ExclusionReason, TransactionType } from '@prisma/client';
import type { ExistingCategory } from '../../lib/ai-service.client';
import type { PluggyTransaction } from '../../lib/pluggy.client';
import { exclusionReasonFor, isAutomaticSweep } from '../open-finance/open-finance.mappers';
import { resolvePluggyCategory } from '../open-finance/pluggy-category-map';

/** Lancamento hoje fora dos totais, candidato a voltar a contar. */
export type InvestmentBackfillRow = {
  id: string;
  description: string;
  type: TransactionType;
  exclusionReason: ExclusionReason | null;
  transferGroupId: string | null;
  pairedTransactionId: string | null;
  investmentMovementId: string | null;
  accountType: AccountType | null;
  externalId: string | null;
  categoryLockedAt: Date | null;
  categorySource: string | null;
};

export type InvestmentChange = {
  id: string;
  /** `null` = mantem a categoria atual (escolhida pela pessoa ou por uma regra dela). */
  category: { categoryId: string; subCategoryId: string | null } | null;
};

const GENERIC_INVESTMENT = '03000000';

/** `categoryId` da Pluggy quando o lancamento e de investimento e deve voltar a contar; senao `null`. */
function investmentCategoryId(row: InvestmentBackfillRow, bank: PluggyTransaction | undefined): string | null {
  if (row.investmentMovementId) return row.accountType === 'investment' ? null : GENERIC_INVESTMENT;
  if (row.transferGroupId || row.pairedTransactionId || isAutomaticSweep(row.description)) return null;
  if (row.exclusionReason !== null && row.exclusionReason !== 'investment') return null;
  if (!bank) return row.exclusionReason === 'investment' ? GENERIC_INVESTMENT : null;
  if (exclusionReasonFor(bank) !== null) return null;
  if (bank.categoryId?.startsWith('03')) return bank.categoryId;
  return bank.operationType === 'RESGATE_APLIC_FINANCEIRA' ? GENERIC_INVESTMENT : null;
}

export function planInvestmentInclusion(
  rows: InvestmentBackfillRow[],
  bankRows: Map<string, PluggyTransaction>,
  categories: ExistingCategory[],
): InvestmentChange[] {
  return rows.flatMap((row) => {
    const bank = row.externalId ? bankRows.get(row.externalId) : undefined;
    const pluggyCategoryId = investmentCategoryId(row, bank);
    if (!pluggyCategoryId) return [];

    const keep = row.categoryLockedAt !== null || row.categorySource === 'rule';
    const category = keep
      ? null
      : resolvePluggyCategory(pluggyCategoryId, categories, {
          type: row.type === 'income' ? 'CREDIT' : 'DEBIT',
          description: row.description,
        });
    return [{ id: row.id, category }];
  });
}
