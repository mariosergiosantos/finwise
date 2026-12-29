import { merchantKey } from '../../lib/merchant-key';

export interface PurchaseDateRow {
  id: string;
  accountId: string;
  externalId: string | null;
  description: string;
  amount: number;
  installmentNumber: number | null;
  installmentsTotal: number | null;
  /** YYYY-MM-DD */
  purchaseDate: string | null;
}

const samePurchaseKey = (row: PurchaseDateRow) =>
  [row.accountId, merchantKey(row.description), row.installmentsTotal, row.amount.toFixed(2)].join('|');

/**
 * Datas de compra a preencher no histórico: a que o banco informa para a linha ou, sem ela (parcela inserida pela
 * conciliação), a das outras parcelas da mesma compra, quando todas concordam. Nunca troca o que já está gravado.
 */
export function planPurchaseDates(
  rows: PurchaseDateRow[],
  bankDates: Map<string, string>,
): Array<{ id: string; purchaseDate: string }> {
  const known = rows.map((row) => ({
    row,
    date: row.purchaseDate ?? (row.externalId ? bankDates.get(row.externalId) : undefined),
  }));

  const siblings = new Map<string, Set<string>>();
  for (const { row, date } of known) {
    if (!date || !row.installmentsTotal) continue;
    const key = samePurchaseKey(row);
    siblings.set(key, (siblings.get(key) ?? new Set()).add(date));
  }

  return known.flatMap(({ row, date }) => {
    if (row.purchaseDate) return [];
    if (date) return [{ id: row.id, purchaseDate: date }];
    if (!row.installmentsTotal || row.installmentNumber === null) return [];
    const dates = siblings.get(samePurchaseKey(row));
    return dates?.size === 1 ? [{ id: row.id, purchaseDate: [...dates][0] }] : [];
  });
}
