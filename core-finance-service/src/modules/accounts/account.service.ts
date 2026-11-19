import { Prisma } from '@prisma/client';
import { resolveAccountBalance } from '../../lib/account-balance';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { asScope, ownedScopeWhere, scopeUserIds, type DataScope } from '../../lib/data-scope';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { assertInstitutionOwnedBy } from '../../lib/account-ownership';
import { countActiveAccounts } from '../../lib/plan-usage';
import { prisma } from '../../lib/prisma';
import { getPositionsGateway } from '../open-finance/positions-gateway';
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
}

export type UpdateAccountInput = Partial<CreateAccountInput> & { initialBalance?: number };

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

/** Quem sabe quantos investimentos estao atrelados a uma conta de investimento (wealth-service ou o proprio core). */
export interface InvestmentPositionsCounter {
  countPositionsByAccount(userId: string, accountId: string): Promise<number>;
}

export class AccountService {
  constructor(
    private readonly now: () => Date = () => new Date(),
    private readonly positions: InvestmentPositionsCounter | null = getPositionsGateway(),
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
  ): Promise<MappedAccount | LimitReachedResult> {
    const accountLimit = await billingFeatureGateClient.getFeatureLimit(userId, FEATURE_KEYS.ACCOUNTS_ACTIVE);

    if (accountLimit !== undefined && accountLimit !== null) {
      const currentCount = await countActiveAccounts(userId);

      if (currentCount >= accountLimit) {
        return {
          limitReached: true,
          current: currentCount,
          limit: accountLimit,
          featureKey: FEATURE_KEYS.ACCOUNTS_ACTIVE,
        };
      }
    }

    await assertInstitutionOwnedBy(userId, data.institutionId);

    const account = await prisma.account.create({
      include: institutionInclude,
      data: {
        userId,
        name: data.name,
        type: (data.type ?? 'other') as Prisma.AccountCreateInput['type'],
        institutionId: data.institutionId,
        color: data.color ?? null,
        // Toda conta nasce zerada.
        initialBalance: 0,
        sharedWithFamily: data.sharedWithFamily ?? false,
      },
    });

    return mapAccount(account);
  }

  async update(
    userId: string,
    id: string,
    data: UpdateAccountInput,
  ): Promise<MappedAccount | { notFound: true }> {
    await assertInstitutionOwnedBy(userId, data.institutionId);

    const existing = await prisma.account.findUnique({ where: { id, userId }, select: { source: true } });
    // Conectada: tipo, instituicao e saldo vem do banco. Nome, cor e compartilhamento sao do usuario.
    const fromBank = existing?.source === 'open_finance'
      ? { type: undefined, institutionId: undefined, initialBalance: undefined }
      : {};
    const editable = { ...data, ...fromBank };

    try {
      const account = await prisma.account.update({
        where: { id, userId },
        include: institutionInclude,
        data: {
          ...(editable.name !== undefined ? { name: editable.name } : {}),
          ...(editable.type !== undefined ? { type: editable.type as Prisma.AccountUpdateInput['type'] } : {}),
          ...(editable.institutionId !== undefined ? { institutionId: editable.institutionId } : {}),
          ...(editable.color !== undefined ? { color: editable.color } : {}),
          ...(editable.initialBalance !== undefined ? { initialBalance: editable.initialBalance } : {}),
          ...(editable.sharedWithFamily !== undefined ? { sharedWithFamily: editable.sharedWithFamily } : {}),
        },
      });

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

  async unarchive(userId: string, id: string): Promise<MappedAccount | { notFound: true }> {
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

    // As posicoes vivem em outro banco: sem a contagem, nao apaga as cegas (ficariam sem conta).
    if (account.type === 'investment' && this.positions) {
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
    const openTransactions: CardTransactionRow[] = range
      // totals-filter: nao-se-aplica (fatura em aberto: le excludedFromTotals no select e o filtro e feito em credit-card-overview.ts)
      ? await prisma.transaction.findMany({
          // Sem filtro de status: a fatura em aberto e feita justamente das compras pendentes.
          where: { userId: { in: userIds }, accountId: { in: connectedIds }, billingDate: range },
          select: { accountId: true, type: true, amount: true, description: true, excludedFromTotals: true, billingDate: true },
        })
      : [];

    return cards.map((card) =>
      buildCreditCardOverview(
        card,
        card.balance,
        billsByCard.get(card.id) ?? [],
        openTransactions.filter((transaction) => transaction.accountId === card.id),
        now,
      ),
    );
  }
}

export const accountService = new AccountService();
