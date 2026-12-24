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
 * Aceita "1.250,50", "R$ 99,90", "12,5%" e "1250.50". Com vírgula, ela é o decimal e o ponto é
 * milhar. Sem vírgula, o ponto seguido de exatamente 3 dígitos ("1.250", "1.234.567") é milhar:
 * quem digita assim em pt-BR quer mil duzentos e cinquenta, não um e vinte e cinco. Outro ponto
 * ("1.5", "12.50") é decimal. Devolve `NaN` para vazio ou para qualquer sobra que não seja número,
 * em vez de aproveitar só o prefixo como o `parseFloat` faz ("10abc" virava 10).
 */
export function parseCurrencyInput(value: string): number {
  const cleaned = value
    .replace(/R\$/gi, "")
    .replace(/%/g, "")
    .replace(/\s/g, "");
  if (!cleaned) return NaN;

  let normalized: string;
  if (cleaned.includes(",")) {
    normalized = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (/^-?[1-9]\d{0,2}(\.\d{3})+$/.test(cleaned)) {
    normalized = cleaned.replace(/\./g, "");
  } else {
    normalized = cleaned;
  }

  return /^-?\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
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

/**
 * Devolve "HH:MM" (24h, relogio local) de um timestamp ISO, ex.: `createdAt`.
 * Retorna vazio quando o texto nao tem componente de tempo ("2026-04-30"), para nao
 * converter 00:00 UTC em 21:00 do dia anterior em UTC-3.
 */
export function formatTime(value?: string | null): string {
  if (!value || !value.includes("T")) return "";
  const date = new Date(value);
  if (isNaN(date.getTime())) return "";
  return date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

/** O usuário pediu menos movimento [PERSON_NAME] preferências do sistema (`prefers-reduced-motion`). */
export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Rola até uma seção da página; sem animação quando o usuário pediu menos movimento. */
export function scrollToSection(id: string): void {
  document.getElementById(id)?.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth" });
}
