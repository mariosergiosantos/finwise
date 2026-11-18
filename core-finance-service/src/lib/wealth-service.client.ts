import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';
import { mapFinancing, mapInvestment } from '../modules/open-finance/open-finance.position-mappers';
import type { PositionsGateway } from '../modules/open-finance/positions-gateway';
import type { PluggyInvestment, PluggyLoan } from './pluggy.client';

const WEALTH_AUDIENCE = 'wealth-service';
const TIMEOUT_MS = 15_000;
// Chamadas feitas dentro da requisicao do usuario (renomear, contar posicoes): esperam pouco.
const INTERACTIVE_TIMEOUT_MS = 3_000;
const POSITIONS_PATH = '/internal/open-finance/positions';
const INSTITUTIONS_PATH = '/internal/institutions';
const INVESTMENTS_PATH = '/internal/investments';

export class WealthServiceClient implements PositionsGateway {
  constructor(private readonly baseUrl: string) {}

  async syncPositions(
    userId: string,
    connectionId: string,
    institution: string,
    investments: PluggyInvestment[],
    loans: PluggyLoan[],
    institutionId?: string,
    accountId?: string,
  ): Promise<void> {
    await this.send(POSITIONS_PATH, 'POST', {
      userId,
      connectionId,
      institution,
      ...(institutionId ? { institutionId } : {}),
      ...(accountId ? { accountId } : {}),
      investments: investments.map(mapInvestment),
      financings: loans.map(mapFinancing),
    });
  }

  /** Atualiza a copia do nome nas posicoes vinculadas a esta instituicao. */
  async renameInstitution(userId: string, institutionId: string, name: string): Promise<void> {
    await this.send(`${INSTITUTIONS_PATH}/${institutionId}`, 'PATCH', { userId, name }, INTERACTIVE_TIMEOUT_MS);
  }

  /** Quantas posicoes (de qualquer status) estao atreladas a esta conta de investimento. */
  async countPositionsByAccount(userId: string, accountId: string): Promise<number> {
    const params = new URLSearchParams({ userId, accountId });
    const response = await this.send(`${INVESTMENTS_PATH}/count?${params.toString()}`, 'GET', undefined, INTERACTIVE_TIMEOUT_MS);
    const body = (await response.json()) as { count?: unknown };

    if (typeof body.count !== 'number') {
      throw new Error('wealth-service respondeu sem a contagem de posicoes');
    }
    return body.count;
  }

  async deletePositions(userId: string, connectionId: string): Promise<void> {
    const params = new URLSearchParams({ userId, connectionId });
    await this.send(`${POSITIONS_PATH}?${params.toString()}`, 'DELETE');
  }

  async detachPositions(userId: string, connectionId: string): Promise<void> {
    await this.send(`${POSITIONS_PATH}/detach`, 'POST', { userId, connectionId });
  }

  private async send(path: string, method: string, body?: unknown, timeoutMs = TIMEOUT_MS): Promise<Response> {
    const response = await fetch(new URL(path, this.baseUrl), {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-service-token': signInternalToken(WEALTH_AUDIENCE),
        'x-correlation-id': getLogContext().correlationId,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`wealth-service ${method} ${path.split('?')[0]} respondeu ${response.status}`);
    }

    return response;
  }
}
