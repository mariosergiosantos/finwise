/** Minusculas, sem acento, espacos colapsados: base de toda regra de texto de extrato. */
export function normalizeText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** Sobre o texto normalizado: pega estorno/estornado, reembolso/reembolsado, devolucao/devolvido. */
export const REFUND_TEXT = /estorn|reembols|devol/;
