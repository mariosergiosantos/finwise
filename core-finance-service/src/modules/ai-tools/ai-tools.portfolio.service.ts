import { ownedScopeWhere, type DataScope } from '../../lib/data-scope';
import { prisma } from '../../lib/prisma';
import { financingService, type FinancingService } from '../financings/financing.service';
import { investmentService, type InvestmentService } from '../investments/investment.service';
import type { FinancingsArgs, InvestmentsArgs } from './ai-tools.schema';
import { aiText, dayOf, ownerLabeler, round1, withOwner } from './ai-tools.service';

/**
 * Consultas de leitura do patrimonio (investimentos e financiamentos) para o chat com os dados. Os
 * numeros (totais, rentabilidade, percentuais) sao calculados aqui; a IA so redige a resposta. O
 * escopo (self, family, membro) vem ja resolvido e todo acesso passa por `ownedScopeWhere`.
 */
const HOLDINGS_LIMIT = 10;
const FINANCINGS_LIMIT = 25;

const round2 = (value: number): number => Math.round(value * 100) / 100;

export interface PortfolioAiToolsDeps {
  investments: Pick<InvestmentService, 'summary'>;
  financings: Pick<FinancingService, 'summary'>;
}

export class PortfolioAiToolsService {
  private readonly deps: PortfolioAiToolsDeps;

  constructor(deps?: Partial<PortfolioAiToolsDeps>) {
    this.deps = {
      investments: deps?.investments ?? investmentService,
      financings: deps?.financings ?? financingService,
    };
  }

  async investments(scope: DataScope, args: InvestmentsArgs) {
    const [summary, holdings] = await Promise.all([
      this.deps.investments.summary(scope),
      prisma.investment.findMany({
        where: { ...ownedScopeWhere(scope), status: 'active' },
        orderBy: { currentValue: 'desc' },
        take: HOLDINGS_LIMIT,
        select: { userId: true, name: true, type: true, institution: true, amount: true, currentValue: true, startDate: true, endDate: true, rate: true, rateType: true },
      }),
    ]);
    const owner = ownerLabeler(scope);

    const groups = args.groupBy === 'type' ? summary.byType : summary.byInstitution;
    const allocation = Object.entries(groups)
      .map(([name, value]) => ({
        name: aiText(name),
        invested: round2(value.invested),
        current: round2(value.current),
        percentOfPortfolio: summary.totalCurrentValue > 0 ? round1((value.current / summary.totalCurrentValue) * 100) : 0,
      }))
      .sort((a, b) => b.current - a.current);

    return {
      scopeMode: scope.mode,
      totals: {
        invested: summary.totalInvested,
        currentValue: summary.totalCurrentValue,
        returns: summary.totalReturns,
        returnPercent: summary.returnPercentage,
        count: summary.count,
      },
      groupBy: args.groupBy,
      allocation,
      holdings: {
        showing: holdings.length,
        truncated: summary.count > holdings.length,
        items: holdings.map((item) => {
          const invested = Number(item.amount);
          const current = Number(item.currentValue ?? item.amount);

          return {
            name: aiText(item.name),
            type: item.type,
            institution: item.institution ? aiText(item.institution) : null,
            invested,
            current,
            returns: round2(current - invested),
            returnPercent: invested > 0 ? round2(((current - invested) / invested) * 100) : 0,
            startDate: dayOf(item.startDate),
            maturityDate: dayOf(item.endDate),
            rate: item.rate === null || item.rate === undefined ? null : Number(item.rate),
            rateType: item.rateType ?? null,
            ...withOwner(owner(item.userId)),
          };
        }),
      },
    };
  }

  async financings(scope: DataScope, args: FinancingsArgs) {
    const [summary, rows] = await Promise.all([
      this.deps.financings.summary(scope),
      prisma.financing.findMany({
        where: { ...ownedScopeWhere(scope), status: args.status },
        orderBy: { outstandingAmount: 'desc' },
        take: FINANCINGS_LIMIT,
        select: {
          userId: true, name: true, type: true, institution: true, totalAmount: true, outstandingAmount: true, monthlyPayment: true,
          interestRate: true, installmentsTotal: true, installmentsPaid: true, startDate: true, endDate: true, status: true,
        },
      }),
    ]);
    const owner = ownerLabeler(scope);

    return {
      scopeMode: scope.mode,
      status: args.status,
      // Os totais consideram so os financiamentos ativos (como a tela de financiamentos).
      totals: {
        totalDebt: summary.totalDebt,
        monthlyPayments: summary.totalMonthlyPayment,
        originalAmount: summary.totalOriginalAmount,
        totalPaid: summary.totalPaid,
        installmentsRemaining: summary.totalInstallmentsRemaining,
        activeCount: summary.count,
      },
      financings: rows.map((item) => ({
        name: aiText(item.name),
        type: item.type,
        institution: item.institution ? aiText(item.institution) : null,
        status: item.status,
        totalAmount: Number(item.totalAmount),
        outstandingAmount: Number(item.outstandingAmount),
        monthlyPayment: Number(item.monthlyPayment),
        interestRate: item.interestRate === null || item.interestRate === undefined ? null : Number(item.interestRate),
        installments: {
          total: item.installmentsTotal,
          paid: item.installmentsPaid,
          remaining: Math.max(0, item.installmentsTotal - item.installmentsPaid),
        },
        percentPaid: item.installmentsTotal > 0 ? round1((item.installmentsPaid / item.installmentsTotal) * 100) : 0,
        startDate: dayOf(item.startDate),
        endDate: dayOf(item.endDate),
        ...withOwner(owner(item.userId)),
      })),
    };
  }
}

export const portfolioAiToolsService = new PortfolioAiToolsService();
