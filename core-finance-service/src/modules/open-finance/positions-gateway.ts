import { env } from '../../config/env';
import type { PluggyInvestment, PluggyLoan } from '../../lib/pluggy.client';
import { WealthServiceClient } from '../../lib/wealth-service.client';
import { localPositionsGateway } from './open-finance.positions.service';

/**
 * Onde moram as posicoes de Open Finance (investimentos e financiamentos). Hoje o wealth-service
 * (`WealthServiceClient`, modo `remote`); depois do cutover, as tabelas do proprio core
 * (`LocalPositionsGateway`, modo `local`). Ver WEALTH_POSITIONS_MODE.
 */
export interface PositionsGateway {
  syncPositions(
    userId: string,
    connectionId: string,
    institution: string,
    investments: PluggyInvestment[],
    loans: PluggyLoan[],
    institutionId?: string,
    accountId?: string,
  ): Promise<void>;
  deletePositions(userId: string, connectionId: string): Promise<void>;
  detachPositions(userId: string, connectionId: string): Promise<void>;
  /** Quantas posicoes (de qualquer status) estao atreladas a esta conta de investimento. */
  countPositionsByAccount(userId: string, accountId: string): Promise<number>;
}

/** `null` so em modo `remote` sem WEALTH_SERVICE_URL (dev sem o wealth): quem consome pula a etapa, como antes. */
export function getPositionsGateway(): PositionsGateway | null {
  if (env.WEALTH_POSITIONS_MODE === 'local') return localPositionsGateway;

  return env.WEALTH_SERVICE_URL ? new WealthServiceClient(env.WEALTH_SERVICE_URL) : null;
}
