import { env } from '../config/env';
import { signInternalToken } from './internal-jwt';

const TIMEOUT_MS = 10_000;
const NOT_FOUND = 404;

/**
 * Revoga as conexoes bancarias ao excluir a conta: sem isso a sincronizacao seguiria viva.
 * Nao interrompe a exclusao, que e direito do titular; a falha fica em log para tratamento.
 * 404 e normal com OPEN_FINANCE_ENABLED=false, quando a rota nem existe.
 */
export async function revokeOpenFinanceConnections(userId: string): Promise<void> {
  try {
    const response = await fetch(new URL(`/internal/open-finance/users/${userId}`, env.CORE_FINANCE_SERVICE_URL), {
      method: 'DELETE',
      headers: { 'x-service-token': signInternalToken('core-finance-service') },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok && response.status !== NOT_FOUND) {
      console.error(`[revokeOpenFinanceConnections] core-finance respondeu ${response.status} para o usuario ${userId}`);
    }
  } catch (error) {
    console.error(
      `[revokeOpenFinanceConnections] falha ao revogar conexoes do usuario ${userId}:`,
      error instanceof Error ? error.message : error,
    );
  }
}
