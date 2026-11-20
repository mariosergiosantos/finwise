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

/**
 * A data de hoje (AAAA-MM-DD) no relógio de quem está usando o app. `new Date().toISOString()`
 * usa UTC: às 21h em Brasília já é o dia seguinte, e a data padrão dos formulários saía com um
 * dia a mais.
 */
export function todayLocal(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

export function formatDate(dateStr: string) {
  if (!dateStr) return "-";
  // A API devolve campos de "só o dia" (transactionDate, startDate...) como datetime ISO —
  // em geral meia-noite UTC. `new Date(isoCompleto)` guarda o instante exato e, ao formatar
  // em fuso negativo (Brasil, UTC-3), a conversão pra hora local volta um dia. Como aqui só
  // importa o dia calendário, pegamos só o prefixo AAAA-MM-DD (com ou sem horário) e
  // montamos meio-dia SEM fuso (sem "Z"): o Date resultante já nasce no horário local, então
  // não há conversão de fuso na hora de formatar.
  const date = new Date(`${dateStr.slice(0, 10)}T12:00:00`);
  if (isNaN(date.getTime())) return "Data Inválida";
  return date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
}

/** O usuário pediu menos movimento nas preferências do sistema (`prefers-reduced-motion`). */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Rola até uma seção da página; sem animação quando o usuário pediu menos movimento. */
export function scrollToSection(id: string): void {
  document.getElementById(id)?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
}
