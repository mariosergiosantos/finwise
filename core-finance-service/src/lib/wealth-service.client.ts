import { getLogContext } from './logger-instance';
import { signInternalToken } from './internal-jwt';
import type { PluggyInvestment, PluggyLoan } from './pluggy.client';

const WEALTH_AUDIENCE = 'wealth-service';
const TIMEOUT_MS = 15_000;
const POSITIONS_PATH = '/internal/open-finance/positions';
const INDEXED_RATE_TYPES = new Set(['CDI', 'SELIC', 'IPCA', 'IGPM', 'DOLAR', 'EURO']);

const INVESTMENT_TYPES: Record<string, string> = {
  FIXED_INCOME: 'fixed_income',
  MUTUAL_FUND: 'funds',
  EQUITY: 'variable_income',
  ETF: 'variable_income',
  SECURITY: 'private_pension',
};

function dateOnly(value?: string | null): string | null {
  return value ? value.slice(0, 10) : null;
}

function resolveRate(investment: PluggyInvestment): { rate: number | null; rateType: string | null } {
  const { rate, rateType, fixedAnnualRate } = investment;
  const isIndexed = Boolean(rateType && INDEXED_RATE_TYPES.has(rateType));

  if (rate != null && isIndexed) {
    return { rate, rateType: fixedAnnualRate ? 'hibrido' : 'posfixado' };
  }

  if (fixedAnnualRate != null) {
    return { rate: fixedAnnualRate, rateType: 'prefixado' };
  }

  return { rate: rate ?? null, rateType: null };
}

export function mapInvestment(investment: PluggyInvestment) {
  return {
    externalId: investment.id,
    name: investment.name,
    type: INVESTMENT_TYPES[investment.type] ?? 'others',
    issuer: investment.issuer ?? null,
    amount: investment.amountOriginal ?? investment.amount ?? investment.balance,
    currentValue: investment.balance,
    quantity: investment.quantity ?? null,
    unitValue: investment.value ?? null,
    startDate: dateOnly(investment.issueDate ?? investment.date),
    endDate: dateOnly(investment.dueDate),
    status: investment.status === 'TOTAL_WITHDRAWAL' ? 'redeemed' : 'active',
    ...resolveRate(investment),
  };
}

function financingType(loan: PluggyLoan): string {
  const type = loan.type ?? '';

  if (type.includes('HABITACIONAL') || type.includes('IMOBILIARIO')) return 'real_estate';
  if (type.includes('VEICULOS')) return 'vehicle';
  return loan.kind === 'LOAN' ? 'personal' : 'other';
}

/** A API nao informa o valor da parcela: usa o ultimo pago ou, sem ele, saldo ÷ parcelas restantes. */
function monthlyPayment(loan: PluggyLoan, outstanding: number): number {
  const lastPayment = [...(loan.payments?.releases ?? [])]
    .sort((a, b) => String(a.paidDate).localeCompare(String(b.paidDate)))
    .at(-1)?.paidAmount;

  if (lastPayment) return lastPayment;

  const remaining = loan.installments?.dueInstallments;
  return remaining ? Math.round((outstanding / remaining) * 100) / 100 : 0;
}

export function mapFinancing(loan: PluggyLoan) {
  const outstanding = loan.payments?.contractOutstandingBalance ?? 0;

  return {
    externalId: loan.id,
    name: loan.productName,
    type: financingType(loan),
    totalAmount: loan.contractAmount ?? outstanding,
    outstandingAmount: outstanding,
    monthlyPayment: monthlyPayment(loan, outstanding),
    cet: loan.CET ?? null,
    installmentsTotal: loan.installments?.totalNumberOfInstallments ?? 0,
    installmentsPaid: loan.installments?.paidInstallments ?? 0,
    startDate: dateOnly(loan.contractDate),
    endDate: dateOnly(loan.dueDate),
    status: loan.payments && outstanding === 0 ? 'paid_off' : 'active',
  };
}

export class WealthServiceClient {
  constructor(private readonly baseUrl: string) {}

  async syncPositions(
    userId: string,
    connectionId: string,
    institution: string,
    investments: PluggyInvestment[],
    loans: PluggyLoan[],
  ): Promise<void> {
    await this.send(POSITIONS_PATH, 'POST', {
      userId,
      connectionId,
      institution,
      investments: investments.map(mapInvestment),
      financings: loans.map(mapFinancing),
    });
  }

  async deletePositions(userId: string, connectionId: string): Promise<void> {
    const params = new URLSearchParams({ userId, connectionId });
    await this.send(`${POSITIONS_PATH}?${params.toString()}`, 'DELETE');
  }

  async detachPositions(userId: string, connectionId: string): Promise<void> {
    await this.send(`${POSITIONS_PATH}/detach`, 'POST', { userId, connectionId });
  }

  private async send(path: string, method: string, body?: unknown): Promise<void> {
    const response = await fetch(new URL(path, this.baseUrl), {
      method,
      headers: {
        'Content-Type': 'application/json',
        'x-service-token': signInternalToken(WEALTH_AUDIENCE),
        'x-correlation-id': getLogContext().correlationId,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`wealth-service ${method} ${POSITIONS_PATH} respondeu ${response.status}`);
    }
  }
}
