import { prisma } from '../../lib/prisma';
import { resolveImportedInstallment } from './installment-import';

export interface ImportDuplicateItem {
  description: string;
  amount: number;
  type: 'income' | 'expense';
  /** YYYY-MM-DD ou YYYY-MM-DDTHH:mm (a hora e ignorada: duplicata e por dia) */
  transactionDate: string;
}

/** Minusculas, sem acentos nem pontuacao, espacos colapsados: "PAO de Acucar *Loja-12" == "pao de acucar loja 12". */
export function normalizeForDuplicate(description: string): string {
  return description
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const toCents = (value: number | string): number => Math.round(Number(value) * 100);
const day = (date: Date): string => date.toISOString().slice(0, 10);
const key = (date: string, cents: number, type: string, description: string): string =>
  `${date}|${cents}|${type}|${normalizeForDuplicate(description)}`;

/**
 * Quais linhas de um arquivo a pessoa ja tem lancadas: mesma conta, dia, valor, tipo e descricao
 * (normalizada). Conta ocorrencias: com uma compra existente, so uma de duas linhas iguais do arquivo e
 * duplicata (duas compras iguais no mesmo dia sao legitimas). Devolve um booleano por linha, na ordem.
 */
export async function findImportDuplicates(
  userId: string,
  accountId: string | null,
  items: ImportDuplicateItem[],
  billingDate?: string,
): Promise<boolean[]> {
  if (items.length === 0) return [];

  // Parcela de compra antiga e gravada no mes da fatura (ver installment-import): e por essa data que ela
  // existe no banco. A data do arquivo segue valendo como segunda chance, para o que foi gravado antes disso.
  const storedDates = items.map((item) =>
    resolveImportedInstallment(item.description, item.transactionDate.slice(0, 10), billingDate).transactionDate.slice(0, 10),
  );
  const sourceDates = items.map((item) => item.transactionDate.slice(0, 10));
  const dates = [...sourceDates, ...storedDates].sort();
  // totals-filter: nao-se-aplica (duplicata: qualquer lancamento existente conta, inclusive os fora dos totais)
  const rows = await prisma.transaction.findMany({
    where: {
      userId,
      accountId,
      transactionDate: { gte: new Date(`${dates[0]}T00:00:00.000Z`), lte: new Date(`${dates[dates.length - 1]}T23:59:59.999Z`) },
    },
    select: { description: true, amount: true, type: true, transactionDate: true },
  });

  const remaining = new Map<string, number>();
  for (const row of rows) {
    const k = key(day(row.transactionDate), toCents(row.amount.toString()), row.type, row.description);
    remaining.set(k, (remaining.get(k) ?? 0) + 1);
  }

  return items.map((item, index) => {
    const cents = toCents(item.amount);
    const candidates = [storedDates[index], sourceDates[index]].map((date) => key(date, cents, item.type, item.description));
    const found = candidates.find((candidate) => (remaining.get(candidate) ?? 0) > 0);
    if (found === undefined) return false;
    remaining.set(found, (remaining.get(found) ?? 0) - 1);
    return true;
  });
}
