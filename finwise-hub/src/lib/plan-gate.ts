import { ApiError } from "@/lib/api";

/** Status que o backend usa quando a funcionalidade não faz parte do plano do usuário. */
const PAYMENT_REQUIRED = 402;
/** Mesmo limite do retry padrão do TanStack Query. */
const MAX_RETRIES = 3;

export function isUpgradeRequiredError(error: unknown): boolean {
  return error instanceof ApiError && error.status === PAYMENT_REQUIRED;
}

/**
 * `retry` para queries de funcionalidade paga. Um 402 é permanente até o usuário trocar de
 * plano: tentar de novo só prende a tela em "carregando" por vários segundos, em vez de
 * mostrar o convite de upgrade. Os demais erros seguem o padrão (até 3 tentativas).
 */
export function retryUnlessUpgradeRequired(failureCount: number, error: unknown): boolean {
  return !isUpgradeRequiredError(error) && failureCount < MAX_RETRIES;
}
