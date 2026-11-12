type NumericLike = number | string | { toString(): string };

type BalanceSource = {
  initialBalance: NumericLike;
  providerBalance?: NumericLike | null;
  type: string;
};

/**
 * Filtro das consultas que somam dinheiro. Pagamento de fatura, transferencia entre contas
 * proprias e aplicacao nao sao gasto: a listagem de transacoes continua mostrando tudo.
 */
export const COUNTED_IN_TOTALS = { excludedFromTotals: false } as const;

/**
 * Conta conectada usa o saldo do banco: o historico sincronizado cobre ate 12 meses, entao
 * somar transacoes daria um valor errado. No cartao o valor e o limite utilizado, que e
 * divida; o sinal e normalizado porque documentacao e Sandbox da Pluggy divergem.
 */
export function resolveAccountBalance(account: BalanceSource, netTransactions: number): number {
  if (account.providerBalance === null || account.providerBalance === undefined) {
    return Number(account.initialBalance) + netTransactions;
  }

  const providerBalance = Number(account.providerBalance);
  return account.type === 'credit_card' ? -Math.abs(providerBalance) : providerBalance;
}
