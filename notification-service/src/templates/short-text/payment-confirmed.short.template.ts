/**
 * Tipo local mínimo com apenas os campos que este template de texto curto
 * realmente usa. Definido localmente (em vez de importar de
 * `../payment-confirmed.template`) para não acoplar a compilação deste
 * arquivo a arquivos de outra feature (billing) ainda não commitados.
 */
type PaymentConfirmedShortTemplateData = {
  amount: number;
  currency: string;
  periodEnd: string;
  [key: string]: unknown;
};

function formatAmount(amount: number, currency: string): string {
  return `${currency} ${amount.toFixed(2)}`;
}

export function paymentConfirmedShortTemplate(data: PaymentConfirmedShortTemplateData): { body: string } {
  return {
    body: `FinWise: pagamento de ${formatAmount(data.amount, data.currency)} confirmado. Acesso garantido ate ${data.periodEnd}.`,
  };
}
