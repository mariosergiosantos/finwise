const TIME_ZONE = 'America/Sao_Paulo';

function toDate(value: string | number | Date): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Valor monetario no padrao brasileiro ("R$ 1.234,50"). Aceita o codigo da moeda enviado
 * pelo produtor (ex.: "brl"); moeda invalida cai para BRL em vez de derrubar o envio.
 */
export function formatMoney(value: number, currency = 'BRL'): string {
  const code = currency.toUpperCase();
  try {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: code }).format(value);
  } catch {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
  }
}

/** "20/11/2026", no fuso de Brasilia. Entrada invalida volta como veio (nao esconde o dado). */
export function formatDate(value: string | number | Date): string {
  const date = toDate(value);
  if (!date) return String(value);
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: TIME_ZONE }).format(date);
}

/** "20/11/2026 12:30", no fuso de Brasilia. */
export function formatDateTime(value: string | number | Date): string {
  const date = toDate(value);
  if (!date) return String(value);
  return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: TIME_ZONE }).format(date);
}

/** "novembro de 2026". */
export function formatPeriod(month: number, year: number): string {
  const date = new Date(Date.UTC(year, month - 1, 15));
  if (Number.isNaN(date.getTime())) return `${String(month).padStart(2, '0')}/${year}`;
  return new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}
