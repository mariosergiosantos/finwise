import type { PluggyInvestment, PluggyLoan } from '../../lib/pluggy.client';

/**
 * Onde moram as posicoes de Open Finance (investimentos e financiamentos): as tabelas do proprio core.
 * A unica implementacao de producao e o `localPositionsGateway` (`open-finance.positions.service.ts`);
 * a interface existe para o sync e o servico do Open Finance receberem um duplo nos testes.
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
