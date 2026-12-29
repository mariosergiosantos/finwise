/**
 * Parcelas de cartao mes a mes. A maioria dos bancos so envia a parcela do mes, e nem o Open Finance nem o CSV
 * trazem id de compra: agrupa por conta, descricao, valor e prazo, repete o que ja veio e projeta o que falta.
 */
export interface InstallmentInput {
  accountId: string | null;
  description: string;
  amount: unknown;
  installmentNumber: number | null;
  installmentsTotal: number | null;
  /** Mes da fatura (AAAA-MM). */
  month: string;
  /** Mes que ela teria sem o ajuste da pessoa: e dele que se contam as que faltam. */
  calendarMonth?: string;
}

export interface ProjectedInstallment {
  accountId: string | null;
  month: string;
  amount: number;
  /** `false`: parcela que ja veio; `true`: calculada. */
  projected: boolean;
}

/** O banco costuma embutir "03/10" na descricao; sem id de compra, isso separaria as parcelas. */
function purchaseKey(row: InstallmentInput): string {
  const description = row.description.replace(/\s*\d{1,2}\/\d{1,2}\s*$/, '').trim().toLowerCase();
  return [row.accountId, description, row.installmentsTotal, Number(row.amount).toFixed(2)].join('|');
}

function shiftMonth(month: string, offset: number): string {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1 + offset, 1)).toISOString().slice(0, 7);
}

/** Uma entrada por parcela conhecida ou projetada. Sem o numero da parcela nao ha como saber quantas faltam. */
export function projectInstallments(rows: InstallmentInput[]): ProjectedInstallment[] {
  const purchases = new Map<string, InstallmentInput[]>();
  for (const row of rows) {
    const key = purchaseKey(row);
    purchases.set(key, [...(purchases.get(key) ?? []), row]);
  }

  const projected: ProjectedInstallment[] = [];
  for (const installments of purchases.values()) {
    const latest = installments.reduce((a, b) => ((b.installmentNumber ?? 0) > (a.installmentNumber ?? 0) ? b : a));
    const base = { accountId: latest.accountId, amount: Number(latest.amount) };
    projected.push(...installments.map((row) => ({ ...base, month: row.month, projected: false })));

    if (latest.installmentNumber === null) continue;
    const remaining = (latest.installmentsTotal ?? 0) - latest.installmentNumber;
    for (let offset = 1; offset <= remaining; offset += 1) {
      projected.push({ ...base, month: shiftMonth(latest.calendarMonth ?? latest.month, offset), projected: true });
    }
  }
  return projected;
}
