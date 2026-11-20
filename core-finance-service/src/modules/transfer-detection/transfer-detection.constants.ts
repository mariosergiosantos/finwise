/**
 * Janela, em dias, da detecao automatica apos sync, webhook e importacao.
 *
 * 7 dias nao bastava: o credito de fatura do cartao (ex.: XP) fica `pending` por semanas e so entra
 * quando confirma; com a janela curta o par nunca era visto confirmado e o pagamento seguia contado
 * como despesa. Janela maior so aumenta a ambiguidade (o que e mais seguro): travas, recusas e
 * sugestoes pendentes continuam valendo.
 */
export const AUTO_DETECTION_WINDOW_DAYS = 40;
