type Money = number | string | { toString(): string };

/**
 * Quanto um lancamento conta nos totais: o valor menos o que um estorno ou uma devolucao anulou. Saldo de conta,
 * fatura e conciliacao usam o valor cheio (o dinheiro de fato saiu e voltou).
 */
export function netAmount(row: { amount: Money; offsetAmount: Money }): number {
  // `?? 0`: dubles de teste e linhas anteriores a coluna.
  return Math.round((Number(row.amount) - Number(row.offsetAmount ?? 0)) * 100) / 100;
}
