/**
 * Tipo local mínimo — este template não usa nenhum campo de `data` (o corpo
 * é fixo), mas mantém o parâmetro por consistência de assinatura com os
 * demais templates curtos. Definido localmente (em vez de importar de
 * `../payment-failed.template`) para não acoplar a compilação deste arquivo
 * a arquivos de outra feature (billing) ainda não commitados.
 */
type PaymentFailedShortTemplateData = Record<string, unknown>;

export function paymentFailedShortTemplate(_data: PaymentFailedShortTemplateData): { body: string } {
  return {
    body: 'FinWise: falha ao cobrar sua assinatura. Atualize seu metodo de pagamento para evitar interrupcao do acesso.',
  };
}
