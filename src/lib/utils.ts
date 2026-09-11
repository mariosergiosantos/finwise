import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

/**
 * Converte um valor monetário digitado em pt-BR para número.
 *
 * Aceita as duas formas que o usuário usa na prática: "1.250,50" (ponto como
 * separador de milhar) e "1250.50" (ponto como separador decimal). A presença
 * de vírgula é o que define o papel do ponto. Devolve `NaN` para entrada
 * inválida, como `parseFloat`.
 */
export function parseCurrencyInput(value: string): number {
  const trimmed = value.trim();
  if (!trimmed) return NaN;

  const normalized = trimmed.includes(",")
    ? trimmed.replace(/\./g, "").replace(",", ".")
    : trimmed;

  return parseFloat(normalized);
}

export function formatDate(dateStr: string) {
  if (!dateStr) return "-";
  const date = dateStr.includes("T") ? new Date(dateStr) : new Date(dateStr + "T12:00:00");
  if (isNaN(date.getTime())) return "Data Inválida";
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}
