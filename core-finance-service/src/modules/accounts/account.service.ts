import { Prisma } from '@prisma/client';
import { resolveAccountBalance } from '../../lib/account-balance';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { asScope, ownedScopeWhere, scopeUserIds, type DataScope } from '../../lib/data-scope';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { assertInstitutionOwnedBy } from '../../lib/account-ownership';
import { countActiveAccounts } from '../../lib/plan-usage';
import { prisma } from '../../lib/prisma';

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
  totalBalance: number;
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
  institutionId?: string | null;
  color?: string | null;
  initialBalance?: number;
  sharedWithFamily?: boolean;
}

export type UpdateAccountInput = Partial<CreateAccountInput>;

function optionalNumber(value: Prisma.Decimal | null | undefined): number | null {
  return value === null || value === undefined ? null : Number(value);
}

function mapAccount({ externalId: _externalId, ...account }: AccountRecord): MappedAccount {
  return {
    ...account,
    institutionName: account.institution?.name ?? account.institutionName,
    initialBalance: Number(account.initialBalance),
    providerBalance: optionalNumber(account.providerBalance),
    creditLimit: optionalNumber(account.creditLimit),
    availableCreditLimit: optionalNumber(account.availableCreditLimit),
  };
}

export class AccountService {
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
        institutionId: data.institutionId ?? null,
        color: data.color ?? null,
        initialBalance: data.initialBalance ?? 0,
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
  ): Promise<{ ok: true } | { notFound: true } | { conflict: true } | { readOnly: true }> {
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

    const totalBalance = accountsWithBalance.reduce((sum, account) => sum + account.balance, 0);

    return { totalBalance, accounts: accountsWithBalance };
  }
}

export const accountService = new AccountService();
