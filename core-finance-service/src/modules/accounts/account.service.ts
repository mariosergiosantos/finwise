import { Prisma } from '@prisma/client';
import { resolveAccountBalance } from '../../lib/account-balance';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { asScope, ownedScopeWhere, scopeUserIds, type DataScope } from '../../lib/data-scope';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { assertInstitutionOwnedBy } from '../../lib/account-ownership';
import { countActiveAccounts } from '../../lib/plan-usage';
import { prisma } from '../../lib/prisma';
import { localPositionsGateway } from '../open-finance/open-finance.positions.service';
import { recalculateCardBilling, releaseBillingLocks } from './billing-recalculation';
import { effectiveCycle, type CardCycleSource } from './card-cycle';
import { statementDate } from '../transactions/invoice-month';
import {
  buildCreditCardOverview,
  monthsRange,
  openBillMonth,
  type CardBillRow,
  type CardTransactionRow,
  type CreditCardOverview,
} from './credit-card-overview';

const institutionInclude = {
  institution: { select: { id: true, name: true, sigla: true, color: true } },
} satisfies Prisma.AccountInclude;

type AccountRecord = Prisma.AccountGetPayload<{ include: typeof institutionInclude }>;

export interface MappedAccount {
  id: string;
  userId: string;
  name: string;
  type: string;
  institutionId: string | null;
  // Derivado da instituicao (ou do texto legado) para manter compatibilidade com clientes antigos.
  institutionName: string | null;
  institution: { id: string; name: string; sigla: string; color: string } | null;
  color: string | null;
  initialBalance: number;
  sharedWithFamily: boolean;
  archivedAt: Date | null;
  source: string;
  connectionId: string | null;
  providerBalance: number | null;
  providerBalanceAt: Date | null;
  creditLimit: number | null;
  availableCreditLimit: number | null;
  closeDate: Date | null;
  dueDate: Date | null;
  /** Ciclo do cartao manual: dia do mes (1-31) em que a fatura fecha e vence. */
  closingDay: number | null;
  dueDay: number | null;
  lastFour: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AccountBalance extends MappedAccount {
  balance: number;
}

export interface AccountsSummary {
  /** Dinheiro em conta: nao inclui cartao de credito, que e divida. */
  totalBalance: number;
  /** Total em aberto nos cartoes (>= 0). Entra como divida no patrimonio. */
  creditCardDebt: number;
  creditCards: CreditCardOverview[];
  /** Todas as contas ativas, cartoes inclusive, com o saldo resolvido. */
  accounts: AccountBalance[];
}

export interface LimitReachedResult {
  limitReached: true;
  current: number;
  limit: number;
  featureKey: string;
}

export interface CreateAccountInput {
  name: string;
  type?: string;
  institutionId: string;
  color?: string | null;
  sharedWithFamily?: boolean;
  /** Saldo atual informado no cadastro: vira uma transacao de ajuste, nao saldo inicial. */
  openingBalance?: number;
  /** Cartao manual: dia do mes em que a fatura fecha e vence (vem juntos) e limite. */
  closingDay?: number;
  dueDay?: number;
  creditLimit?: number;
}

export type UpdateAccountInput = Partial<Omit<CreateAccountInput, 'openingBalance' | 'closingDay' | 'dueDay' | 'creditLimit'>> & {
  initialBalance?: number;
  /** null limpa o ciclo / o limite. */
  closingDay?: number | null;
  dueDay?: number | null;
  creditLimit?: number | null;
};

export interface InvalidOpeningBalanceResult {
  invalidOpeningBalance: true;
}

export type AdjustBalanceInput = { balance: number; date?: string };

export type AdjustBalanceResult =
  | { adjusted: boolean; balance: number; transactionId: string | null }
  | { notFound: true }
  | { notAdjustable: 'connected' | 'credit_card' | 'archived' };

const BALANCE_ADJUSTMENT_DESCRIPTION = 'Ajuste de saldo';

// Muitas linhas num cartao antigo: o padrao de 5s da transacao interativa e curto.
const RECALCULATION_TIMEOUT_MS = 30_000;

type StoredCard = CardCycleSource & { type?: string };

/** O ciclo que vale para a conta, ou null quando ela nao e cartao. */
const cardCycleOf = (account: StoredCard) => (account.type === 'credit_card' ? effectiveCycle(account) : null);

/**
 * A transacao que acerta o saldo: confirmada e fora dos totais (nao e receita nem gasto), mas move
 * o saldo da conta. A diferenca vem em centavos para nao acumular erro de ponto flutuante.
 */
function balanceAdjustment(userId: string, deltaCents: number, date: Date) {
  return {
    userId,
    type: deltaCents > 0 ? ('income' as const) : ('expense' as const),
    amount: Math.abs(deltaCents) / 100,
    description: BALANCE_ADJUSTMENT_DESCRIPTION,
    status: 'confirmed' as const,
    transactionDate: date,
    billingDate: date,
    excludedFromTotals: true,
    exclusionReason: 'balance_adjustment' as const,
  };
}

function optionalNumber(value: Prisma.Decimal | null | undefined): number | null {
  return value === null || value === undefined ? null : Number(value);
}

// externalId e holderName (nome civil do titular, dado pessoal) ficam so no backend:
// a visao familiar entregaria o nome ao membro com quem a conta e compartilhada.
function mapAccount({ externalId: _externalId, holderName: _holderName, ...account }: AccountRecord): MappedAccount {
  return {
    ...account,
    institutionName: account.institution?.name ?? account.institutionName,
    initialBalance: Number(account.initialBalance),
    providerBalance: optionalNumber(account.providerBalance),
    creditLimit: optionalNumber(account.creditLimit),
    availableCreditLimit: optionalNumber(account.availableCreditLimit),
  };
}

// Soma em centavos: varios saldos em float acumulam erro (0.1 + 0.2).
function sumCents(values: number[]): number {
  return values.reduce((sum, value) => sum + Math.round(value * 100), 0) / 100;
}

/** Quem sabe quantos investimentos estao atrelados a uma conta de investimento. */
export interface InvestmentPositionsCounter {
  countPositionsByAccount(userId: string, accountId: string): Promise<number>;
}

export class AccountService {
  constructor(
    private readonly now: () => Date = () => new Date(),
    private readonly positions: InvestmentPositionsCounter = localPositionsGateway,
  ) {}

  async list(userIdOrScope: string | DataScope, includeArchived: boolean): Promise<MappedAccount[]> {
    const accounts = await prisma.account.findMany({
      where: { ...ownedScopeWhere(asScope(userIdOrScope)), ...(includeArchived ? {} : { archivedAt: null }) },
      include: institutionInclude,
      orderBy: { name: 'asc' },
    });

    return accounts.map(mapAccount);
  }

  async create(
    userId: string,
    data: CreateAccountInput,
  ): Promise<MappedAccount | LimitReachedResult | InvalidOpeningBalanceResult> {
    // Cartao guarda divida, nao saldo: o ajuste de saldo nao se aplica.
    if (data.openingBalance && (data.type ?? 'other') === 'credit_card') {
      return { invalidOpeningBalance: true };
    }

    const limitReached = await this.activeAccountsLimitReached(userId);
    if (limitReached) return limitReached;

    await assertInstitutionOwnedBy(userId, data.institutionId);

    const openingCents = Math.round((data.openingBalance ?? 0) * 100);

    const account = await prisma.account.create({
      include: institutionInclude,
      data: {
        userId,
        name: data.name,
        type: (data.type ?? 'other') as Prisma.AccountCreateInput['type'],
        institutionId: data.institutionId,
        color: data.color ?? null,
        // Toda conta nasce zerada; o saldo informado entra como ajuste (transacao), na mesma criacao.
        initialBalance: 0,
        sharedWithFamily: data.sharedWithFamily ?? false,
        // Ciclo e limite so fazem sentido num cartao; em outra conta seriam lixo.
        ...((data.type ?? 'other') === 'credit_card'
          ? {
              ...(data.closingDay !== undefined ? { closingDay: data.closingDay, dueDay: data.dueDay } : {}),
              ...(data.creditLimit !== undefined ? { creditLimit: data.creditLimit } : {}),
            }
          : {}),
        ...(openingCents !== 0
          ? { transactions: { create: balanceAdjustment(userId, openingCents, this.today()) } }
          : {}),
      },
    });

    return mapAccount(account);
  }

  private today(): Date {
    return new Date(this.now().toISOString().slice(0, 10));
  }

  /**
   * Acerta o saldo de uma conta manual para o valor que a pessoa informa, lancando a diferenca como
   * um ajuste fora dos totais. Conta conectada (o saldo vem do banco), cartao e arquivada nao.
   */
  async adjustBalance(userId: string, id: string, input: AdjustBalanceInput): Promise<AdjustBalanceResult> {
    const account = await prisma.account.findUnique({ where: { id, userId }, include: institutionInclude });
    if (!account) return { notFound: true };
    if (account.source === 'open_finance') return { notAdjustable: 'connected' };
    if (account.type === 'credit_card') return { notAdjustable: 'credit_card' };
    if (account.archivedAt) return { notAdjustable: 'archived' };

    // Ler, calcular a diferenca e criar e um check-then-act: dois ajustes simultaneos calculavam o mesmo
    // delta e lancavam em dobro. O lock por conta (liberado no fim do $transaction) serializa os dois (TX-09).
    return prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`balance-adjustment:${id}`}))`;

      // totals-filter: nao-se-aplica (saldo da conta: todo movimento move o saldo, o ajuste anterior inclusive)
      const transactions = await tx.transaction.findMany({
        where: { userId, accountId: id, status: 'confirmed' },
        select: { type: true, amount: true },
      });

      const currentCents = transactions.reduce(
        (sum, transaction) => sum + (transaction.type === 'income' ? 1 : -1) * Math.round(Number(transaction.amount) * 100),
        Math.round(Number(account.initialBalance) * 100),
      );
      const targetCents = Math.round(input.balance * 100);
      const deltaCents = targetCents - currentCents;

      if (deltaCents === 0) return { adjusted: false as const, balance: targetCents / 100, transactionId: null };

      const date = input.date ? new Date(input.date) : this.today();
      const created = await tx.transaction.create({
        data: { ...balanceAdjustment(userId, deltaCents, date), accountId: id },
      });

      return { adjusted: true as const, balance: targetCents / 100, transactionId: created.id };
    });
  }

  async update(
    userId: string,
    id: string,
    data: UpdateAccountInput,
  ): Promise<MappedAccount | { notFound: true } | { hasInvestments: true } | { investmentsUnavailable: true }> {
    await assertInstitutionOwnedBy(userId, data.institutionId);

    const existing = await prisma.account.findUnique({
      where: { id, userId },
      select: { source: true, type: true, closingDay: true, dueDay: true, closeDate: true, dueDate: true },
    });

    // Conta `investment` com posicoes nao deixa de ser `investment`: o `delete` so confere as posicoes
    // quando o tipo atual e esse, entao trocar o tipo contornava a trava e soltava as posicoes (WEA-02).
    // Sem a contagem (consulta falhou), nao troca as cegas.
    if (existing?.type === 'investment' && data.type !== undefined && data.type !== 'investment' && existing.source !== 'open_finance') {
      try {
        if ((await this.positions.countPositionsByAccount(userId, id)) > 0) return { hasInvestments: true };
      } catch (error) {
        console.warn(`[accounts] nao foi possivel contar os investimentos da conta ${id}:`, error);
        return { investmentsUnavailable: true };
      }
    }
    // Conectada: tipo, instituicao, saldo, limite e datas da fatura vem do banco. Nome, cor, compartilhamento e o
    // ciclo (dias de fechamento e vencimento, que o banco nem sempre manda) sao do usuario.
    const fromBank = existing?.source === 'open_finance'
      ? { type: undefined, institutionId: undefined, initialBalance: undefined, creditLimit: undefined }
      : {};
    // Ciclo e limite so existem em cartao: em outra conta o campo e ignorado.
    const isCard = (editable_type: string | undefined) => (editable_type ?? existing?.type) === 'credit_card';
    const editable = { ...data, ...fromBank };

    const update = {
      where: { id, userId },
      include: institutionInclude,
      data: {
        ...(editable.name !== undefined ? { name: editable.name } : {}),
        ...(editable.type !== undefined ? { type: editable.type as Prisma.AccountUpdateInput['type'] } : {}),
        ...(editable.institutionId !== undefined ? { institutionId: editable.institutionId } : {}),
        ...(editable.color !== undefined ? { color: editable.color } : {}),
        ...(editable.initialBalance !== undefined ? { initialBalance: editable.initialBalance } : {}),
        ...(editable.sharedWithFamily !== undefined ? { sharedWithFamily: editable.sharedWithFamily } : {}),
        ...(isCard(editable.type) && editable.closingDay !== undefined ? { closingDay: editable.closingDay, dueDay: editable.dueDay } : {}),
        ...(isCard(editable.type) && editable.creditLimit !== undefined ? { creditLimit: editable.creditLimit } : {}),
      },
    } satisfies Prisma.AccountUpdateArgs;

    // O historico so e recalculado quando o que a pessoa informou (ou o tipo da conta) muda de fato: o hub
    // reenvia o ciclo em toda edicao.
    const changed = (key: 'type' | 'closingDay' | 'dueDay') =>
      update.data[key] !== undefined && update.data[key] !== existing?.[key];
    const recalculates = existing !== null
      && existing !== undefined
      && (changed('closingDay') || changed('dueDay') || changed('type'))
      && (existing.type === 'credit_card' || update.data.type === 'credit_card');

    try {
      const account = recalculates
        ? await prisma.$transaction(async (tx) => {
          const saved = await tx.account.update(update);
          if (existing?.type === 'credit_card' && update.data.type !== undefined && update.data.type !== 'credit_card') {
            await releaseBillingLocks(tx, userId, id);
          }
          await recalculateCardBilling(tx, { userId, accountId: id, previous: cardCycleOf(existing), cycle: cardCycleOf(saved) });
          return saved;
        }, { timeout: RECALCULATION_TIMEOUT_MS })
        : await prisma.account.update(update);

      return mapAccount(account);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return { notFound: true };
      }
      throw error;
    }
  }

  async archive(userId: string, id: string): Promise<MappedAccount | { notFound: true }> {
    try {
      const account = await prisma.account.update({
        where: { id, userId },
        include: institutionInclude,
        data: { archivedAt: new Date() },
      });

      return mapAccount(account);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return { notFound: true };
      }
      throw error;
    }
  }

  /** Limite `accounts_active` do plano: o mesmo ao criar e ao desarquivar. */
  private async activeAccountsLimitReached(userId: string): Promise<LimitReachedResult | null> {
    const accountLimit = await billingFeatureGateClient.getFeatureLimit(userId, FEATURE_KEYS.ACCOUNTS_ACTIVE);
    if (accountLimit === undefined || accountLimit === null) return null;

    const currentCount = await countActiveAccounts(userId);
    if (currentCount < accountLimit) return null;

    return {
      limitReached: true,
      current: currentCount,
      limit: accountLimit,
      featureKey: FEATURE_KEYS.ACCOUNTS_ACTIVE,
    };
  }

  async unarchive(userId: string, id: string): Promise<MappedAccount | { notFound: true } | LimitReachedResult> {
    const existing = await prisma.account.findUnique({ where: { id, userId }, select: { archivedAt: true } });
    if (!existing) return { notFound: true };

    // Desarquivar volta a conta para as ativas: ocupa o limite do plano como criar (BIL-05).
    if (existing.archivedAt) {
      const limitReached = await this.activeAccountsLimitReached(userId);
      if (limitReached) return limitReached;
    }

    try {
      const account = await prisma.account.update({
        where: { id, userId },
        include: institutionInclude,
        data: { archivedAt: null },
      });

      return mapAccount(account);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return { notFound: true };
      }
      throw error;
    }
  }

  async delete(
    userId: string,
    id: string,
  ): Promise<
    { ok: true } | { notFound: true } | { conflict: true } | { readOnly: true } | { hasInvestments: true } | { investmentsUnavailable: true }
  > {
    const account = await prisma.account.findUnique({ where: { id, userId } });

    if (!account) {
      return { notFound: true };
    }

    if (account.source === 'open_finance') {
      return { readOnly: true };
    }

    const linkedTransactions = await prisma.transaction.count({ where: { accountId: id, userId } });

    if (linkedTransactions > 0) {
      return { conflict: true };
    }

    // Sem a contagem de posicoes (consulta falhou), nao apaga as cegas: ficariam sem conta.
    if (account.type === 'investment') {
      try {
        if ((await this.positions.countPositionsByAccount(userId, id)) > 0) return { hasInvestments: true };
      } catch (error) {
        console.warn(`[accounts] nao foi possivel contar os investimentos da conta ${id}:`, error);
        return { investmentsUnavailable: true };
      }
    }

    try {
      await prisma.account.delete({ where: { id, userId } });
      return { ok: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return { notFound: true };
      }
      throw error;
    }
  }

  async getSummary(userIdOrScope: string | DataScope): Promise<AccountsSummary> {
    const scope = asScope(userIdOrScope);
    const accounts = await prisma.account.findMany({
      where: { ...ownedScopeWhere(scope), archivedAt: null },
      include: institutionInclude,
      orderBy: { name: 'asc' },
    });

    // totals-filter: nao-se-aplica (saldo da conta: todo movimento move o saldo)
    const transactions = await prisma.transaction.findMany({
      where: {
        userId: { in: scopeUserIds(scope) },
        status: 'confirmed',
        accountId: { in: accounts.map((account) => account.id) },
      },
      select: { accountId: true, type: true, amount: true },
    });

    const netByAccount = new Map<string, number>();

    for (const transaction of transactions) {
      if (!transaction.accountId) continue;

      const amount = Number(transaction.amount);
      const delta = transaction.type === 'income' ? amount : -amount;
      netByAccount.set(transaction.accountId, (netByAccount.get(transaction.accountId) ?? 0) + delta);
    }

    const accountsWithBalance: AccountBalance[] = accounts.map((account) => {
      const mapped = mapAccount(account);
      const balance = resolveAccountBalance(mapped, netByAccount.get(account.id) ?? 0);
      return { ...mapped, balance };
    });

    const cards = accountsWithBalance.filter((account) => account.type === 'credit_card');
    const totalBalance = sumCents(
      accountsWithBalance.filter((account) => account.type !== 'credit_card').map((account) => account.balance),
    );
    const creditCards = await this.buildCreditCards(scope, cards);
    const creditCardDebt = sumCents(creditCards.map((card) => card.outstanding));

    return { totalBalance, creditCardDebt, creditCards, accounts: accountsWithBalance };
  }

  /** Faturas e compras do ciclo aberto so dos cartoes conectados: uma consulta de cada. */
  private async buildCreditCards(scope: DataScope, cards: AccountBalance[]): Promise<CreditCardOverview[]> {
    if (cards.length === 0) return [];

    const now = this.now();
    const connectedIds = cards.filter((card) => card.source === 'open_finance').map((card) => card.id);
    const userIds = scopeUserIds(scope);

    const bills: CardBillRow[] = connectedIds.length
      ? await prisma.creditCardBill.findMany({
          where: { userId: { in: userIds }, accountId: { in: connectedIds } },
          orderBy: { dueDate: 'desc' },
          select: { accountId: true, dueDate: true, totalAmount: true },
        })
      : [];

    const billsByCard = new Map<string, CardBillRow[]>();
    for (const bill of bills) billsByCard.set(bill.accountId, [...(billsByCard.get(bill.accountId) ?? []), bill]);

    const openMonths = connectedIds.map((id) => openBillMonth(billsByCard.get(id)?.[0]?.dueDate ?? null, now));
    const range = monthsRange(openMonths);
    const openTransactions: Array<CardTransactionRow & { billingMonth?: Date | null; billingMonthLockedAt?: Date | null }> = range
      // totals-filter: nao-se-aplica (fatura em aberto: le excludedFromTotals no select e o filtro e feito em credit-card-overview.ts)
      ? await prisma.transaction.findMany({
          // Sem filtro de status: a fatura em aberto e feita justamente das compras pendentes.
          where: {
            userId: { in: userIds },
            accountId: { in: connectedIds },
            OR: [{ billingMonthLockedAt: null, billingDate: range }, { billingMonthLockedAt: { not: null }, billingMonth: range }],
          },
          select: {
            accountId: true, type: true, amount: true, description: true, excludedFromTotals: true,
            billingDate: true, billingMonth: true, billingMonthLockedAt: true,
          },
        })
      : [];

    return cards.map((card) =>
      buildCreditCardOverview(
        card,
        card.balance,
        billsByCard.get(card.id) ?? [],
        openTransactions
          .filter((transaction) => transaction.accountId === card.id)
          .map((transaction) => ({ ...transaction, billingDate: statementDate(transaction) })),
        now,
      ),
    );
  }
}

export const accountService = new AccountService();
