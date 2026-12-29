import { COUNTED_IN_TOTALS, resolveAccountBalance } from '../../lib/account-balance';
import { randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { assertAccountsOwnedBy } from '../../lib/account-ownership';
import { assertCategoryOwnedBy } from '../../lib/category-ownership';
import { asScope, ownedScopeWhere, type DataScope } from '../../lib/data-scope';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { countActiveGoals } from '../../lib/plan-usage';
import { netAmount } from '../../lib/net-amount';
import { prisma } from '../../lib/prisma';
import { todayInBrazil } from '../../lib/recurrence';
import { transferLeg } from '../transactions/transfer-legs';
import { GoalAlertService } from './goal-alert.service';
import { goalDatesInOrder } from './goal.schema';

type GoalRecord = Awaited<ReturnType<typeof prisma.goal.findMany>>[number];
type ContributionRecord = Awaited<ReturnType<typeof prisma.goalContribution.findMany>>[number];

export interface MappedGoal {
  id: string;
  userId: string;
  name: string;
  description: string | null;
  type: string;
  targetAmount: number;
  startDate: Date;
  targetDate: Date | null;
  accountId: string | null;
  categoryId: string | null;
  color: string | null;
  icon: string | null;
  status: string;
  sharedWithFamily: boolean;
  completedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface GoalWithProgress extends MappedGoal {
  currentAmount: number;
  percentage: number;
  remainingAmount: number;
  daysRemaining: number | null;
  isOverdue: boolean;
  linkedAccountBalance?: number;
}

export interface MappedContribution {
  id: string;
  userId: string;
  goalId: string;
  amount: number;
  note: string | null;
  contributedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface GoalsSummary {
  totalGoals: number;
  activeCount: number;
  completedCount: number;
  totalCurrentAmount: number;
  totalTargetAmount: number;
  goals: GoalWithProgress[];
}

export interface LimitReachedResult {
  limitReached: true;
  current: number;
  limit: number;
  featureKey: string;
}

export interface CreateGoalInput {
  name: string;
  description?: string | null;
  type?: string;
  targetAmount: number;
  startDate?: Date;
  targetDate?: Date | null;
  accountId?: string | null;
  categoryId?: string | null;
  color?: string | null;
  icon?: string | null;
  sharedWithFamily?: boolean;
}

export type UpdateGoalInput = Partial<CreateGoalInput>;

export interface CreateGoalContributionInput {
  amount: number;
  note?: string | null;
  contributedAt?: Date;
  /** Conta de onde saiu o dinheiro; sem ela o aporte so soma no progresso da meta. */
  fromAccountId?: string | null;
}

/** Resultado de um aporte que nao pode ser registrado com a conta informada. */
export type ContributionAccountProblem = { invalidAccount: true } | { connectedAccount: true } | { investmentAccount: true };

const MANUAL_TYPES = new Set(['savings', 'debt_payoff']);
const DERIVED_TYPES = new Set(['spending_limit', 'income']);

function isManualType(type: string): boolean {
  return MANUAL_TYPES.has(type);
}

function isDerivedType(type: string): boolean {
  return DERIVED_TYPES.has(type);
}

function mapGoal(goal: GoalRecord): MappedGoal {
  return { ...goal, targetAmount: Number(goal.targetAmount) };
}

function mapContribution(contribution: ContributionRecord): MappedContribution {
  return { ...contribution, amount: Number(contribution.amount) };
}

export class GoalService {
  private readonly goalAlertService = new GoalAlertService();

  async list(userIdOrScope: string | DataScope, status: string | undefined, includeArchived: boolean): Promise<GoalWithProgress[]> {
    const scope = asScope(userIdOrScope);
    const goals = await prisma.goal.findMany({
      where: {
        ...ownedScopeWhere(scope),
        ...(status ? { status: status as Prisma.GoalWhereInput['status'] } : includeArchived ? {} : { status: { not: 'archived' } }),
      },
      orderBy: { createdAt: 'desc' },
    });

    return this.attachProgressByOwner(scope, goals);
  }

  async getSummary(userIdOrScope: string | DataScope): Promise<GoalsSummary> {
    const scope = asScope(userIdOrScope);
    const goals = await prisma.goal.findMany({
      where: { ...ownedScopeWhere(scope), status: { not: 'archived' } },
      orderBy: { createdAt: 'desc' },
    });

    const withProgress = await this.attachProgressByOwner(scope, goals);
    const activeGoals = withProgress.filter((goal) => goal.status === 'active');
    const completedGoals = withProgress.filter((goal) => goal.status === 'completed');

    return {
      totalGoals: withProgress.length,
      activeCount: activeGoals.length,
      completedCount: completedGoals.length,
      totalCurrentAmount: activeGoals.reduce((sum, goal) => sum + goal.currentAmount, 0),
      totalTargetAmount: activeGoals.reduce((sum, goal) => sum + goal.targetAmount, 0),
      goals: withProgress,
    };
  }

  async getById(
    userIdOrScope: string | DataScope,
    id: string,
  ): Promise<(GoalWithProgress & { contributions: MappedContribution[] }) | { notFound: true }> {
    const scope = asScope(userIdOrScope);
    const goal = await prisma.goal.findFirst({ where: { id, ...ownedScopeWhere(scope) } });

    if (!goal) {
      return { notFound: true };
    }

    const [withProgress] = await this.attachProgressByOwner(scope, [goal]);
    const contributions = await prisma.goalContribution.findMany({
      where: { userId: goal.userId, goalId: id },
      orderBy: { contributedAt: 'desc' },
    });

    return { ...withProgress, contributions: contributions.map(mapContribution) };
  }

  async create(userId: string, data: CreateGoalInput): Promise<GoalWithProgress | LimitReachedResult | { invalidDates: true }> {
    await assertAccountsOwnedBy(userId, [data.accountId]);
    await assertCategoryOwnedBy(userId, [data.categoryId]);

    // Sem startDate o inicio e hoje no Brasil (o CURRENT_DATE do banco e UTC e, a noite, ja seria amanha).
    const startDate = data.startDate ?? todayInBrazil();
    if (!goalDatesInOrder(startDate, data.targetDate)) return { invalidDates: true };

    const limitReached = await this.activeGoalsLimitReached(userId);
    if (limitReached) return limitReached;

    const goal = await prisma.goal.create({
      data: {
        userId,
        name: data.name,
        description: data.description ?? null,
        type: (data.type ?? 'savings') as Prisma.GoalCreateInput['type'],
        targetAmount: data.targetAmount,
        startDate,
        targetDate: data.targetDate ?? null,
        accountId: data.accountId ?? null,
        categoryId: data.categoryId ?? null,
        color: data.color ?? null,
        icon: data.icon ?? null,
        sharedWithFamily: data.sharedWithFamily ?? false,
      },
    });

    const [withProgress] = await this.attachProgress(userId, [goal]);
    return withProgress;
  }

  async update(
    userId: string,
    id: string,
    data: UpdateGoalInput,
  ): Promise<GoalWithProgress | { notFound: true } | { invalidDates: true }> {
    await assertAccountsOwnedBy(userId, [data.accountId]);
    await assertCategoryOwnedBy(userId, [data.categoryId]);

    const datesCheck = await this.checkDates(userId, id, data);
    if (datesCheck) return datesCheck;

    try {
      const goal = await prisma.goal.update({
        where: { id, userId },
        data: {
          ...(data.name !== undefined ? { name: data.name } : {}),
          ...(data.description !== undefined ? { description: data.description } : {}),
          ...(data.type !== undefined ? { type: data.type as Prisma.GoalUpdateInput['type'] } : {}),
          ...(data.targetAmount !== undefined ? { targetAmount: data.targetAmount } : {}),
          ...(data.startDate !== undefined ? { startDate: data.startDate } : {}),
          ...(data.targetDate !== undefined ? { targetDate: data.targetDate } : {}),
          ...(data.accountId !== undefined ? { accountId: data.accountId } : {}),
          ...(data.categoryId !== undefined ? { categoryId: data.categoryId } : {}),
          ...(data.color !== undefined ? { color: data.color } : {}),
          ...(data.icon !== undefined ? { icon: data.icon } : {}),
          ...(data.sharedWithFamily !== undefined ? { sharedWithFamily: data.sharedWithFamily } : {}),
        },
      });

      const [withProgress] = await this.attachProgress(userId, [goal]);
      return withProgress;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return { notFound: true };
      }
      throw error;
    }
  }

  /**
   * Data alvo >= inicio, conferida so quando startDate ou targetDate mudam de fato: o hub reenvia a data
   * alvo em todo PUT, e uma meta antiga fora de ordem nao pode ficar sem edicao. A data que nao mudou vem
   * do que esta gravado.
   */
  private async checkDates(
    userId: string,
    id: string,
    data: UpdateGoalInput,
  ): Promise<{ notFound: true } | { invalidDates: true } | null> {
    if (data.startDate === undefined && data.targetDate === undefined) return null;

    const existing = await prisma.goal.findFirst({ where: { id, userId }, select: { startDate: true, targetDate: true } });
    if (!existing) return { notFound: true };

    const time = (date: Date | null | undefined) => date?.getTime() ?? null;
    const startChanged = data.startDate !== undefined && time(data.startDate) !== time(existing.startDate);
    const targetChanged = data.targetDate !== undefined && time(data.targetDate) !== time(existing.targetDate);
    if (!startChanged && !targetChanged) return null;

    const startDate = data.startDate ?? existing.startDate;
    const targetDate = data.targetDate !== undefined ? data.targetDate : existing.targetDate;
    return goalDatesInOrder(startDate, targetDate) ? null : { invalidDates: true };
  }

  async complete(userId: string, id: string): Promise<MappedGoal | { notFound: true }> {
    try {
      const existing = await prisma.goal.findUnique({ where: { id, userId } });
      if (!existing) {
        return { notFound: true };
      }

      const goal = await prisma.goal.update({
        where: { id, userId },
        data: { status: 'completed', completedAt: new Date() },
      });

      if (existing.status !== 'completed') {
        await this.goalAlertService.notifyGoalReached(userId, goal);
      }

      return mapGoal(goal);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return { notFound: true };
      }
      throw error;
    }
  }

  async archive(userId: string, id: string): Promise<MappedGoal | { notFound: true }> {
    try {
      const goal = await prisma.goal.update({ where: { id, userId }, data: { status: 'archived' } });
      return mapGoal(goal);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return { notFound: true };
      }
      throw error;
    }
  }

  /** Limite `goals_active` do plano: o mesmo ao criar e ao desarquivar. */
  private async activeGoalsLimitReached(userId: string): Promise<LimitReachedResult | null> {
    const goalLimit = await billingFeatureGateClient.getFeatureLimit(userId, FEATURE_KEYS.GOALS_ACTIVE);
    if (goalLimit === undefined || goalLimit === null) return null;

    const currentCount = await countActiveGoals(userId);
    if (currentCount < goalLimit) return null;

    return {
      limitReached: true,
      current: currentCount,
      limit: goalLimit,
      featureKey: FEATURE_KEYS.GOALS_ACTIVE,
    };
  }

  /**
   * Tira a meta do arquivo. A que ja tinha sido concluida (`completedAt` nunca e limpo) volta como
   * concluida; as demais voltam ativas e ocupam o limite do plano como criar (BIL-05). Meta que nao
   * esta arquivada fica como esta.
   */
  async unarchive(userId: string, id: string): Promise<MappedGoal | { notFound: true } | LimitReachedResult> {
    const existing = await prisma.goal.findUnique({ where: { id, userId } });
    if (!existing) return { notFound: true };
    if (existing.status !== 'archived') return mapGoal(existing);

    const status = existing.completedAt ? 'completed' : 'active';
    if (status === 'active') {
      const limitReached = await this.activeGoalsLimitReached(userId);
      if (limitReached) return limitReached;
    }

    try {
      const goal = await prisma.goal.update({ where: { id, userId }, data: { status } });
      return mapGoal(goal);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return { notFound: true };
      }
      throw error;
    }
  }

  async delete(userId: string, id: string): Promise<{ ok: true } | { notFound: true }> {
    try {
      await prisma.goal.delete({ where: { id, userId } });
      return { ok: true };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2025') {
        return { notFound: true };
      }
      throw error;
    }
  }

  async addContribution(
    userId: string,
    goalId: string,
    data: CreateGoalContributionInput,
  ): Promise<
    | { contribution: MappedContribution; goal: GoalWithProgress; transferGroupId?: string }
    | { notFound: true }
    | { conflict: true }
    | ContributionAccountProblem
  > {
    const goal = await prisma.goal.findUnique({ where: { id: goalId, userId } });

    if (!goal) {
      return { notFound: true };
    }

    if (isDerivedType(goal.type)) {
      return { conflict: true };
    }

    // Aporte com conta de origem: alem de somar na meta, move o dinheiro (ver `moneyMovement`).
    let movement: Awaited<ReturnType<GoalService['moneyMovement']>> | null = null;
    if (data.fromAccountId) {
      const problem = await this.checkContributionAccounts(userId, goal.accountId, data.fromAccountId);
      if (problem) return problem;
    }

    const contributionData = {
      userId,
      goalId,
      amount: data.amount,
      note: data.note ?? null,
      ...(data.contributedAt !== undefined ? { contributedAt: data.contributedAt } : {}),
    };

    let contribution: ContributionRecord;
    if (data.fromAccountId) {
      // O aporte e as transacoes nascem juntos: ou o progresso e o saldo andam, ou nenhum dos dois.
      const contributionId = randomUUID();
      const date = data.contributedAt ?? todayInBrazil();
      movement = this.moneyMovement(userId, goal, data.amount, date, data.fromAccountId, contributionId);
      const [created] = await prisma.$transaction([
        prisma.goalContribution.create({ data: { ...contributionData, id: contributionId, contributedAt: date } }),
        ...movement.legs.map((leg) => prisma.transaction.create({ data: leg })),
      ]);
      contribution = created;
    } else {
      contribution = await prisma.goalContribution.create({ data: contributionData });
    }

    const sums = await this.sumContributions(userId, [goalId]);
    const currentAmount = sums.get(goalId) ?? 0;
    const targetAmount = Number(goal.targetAmount);

    let updatedGoal = goal;
    const wasActive = goal.status === 'active';
    const isNowComplete = currentAmount >= targetAmount;

    if (wasActive && isNowComplete) {
      updatedGoal = await prisma.goal.update({
        where: { id: goalId, userId },
        data: { status: 'completed', completedAt: new Date() },
      });

      await this.goalAlertService.notifyGoalReached(userId, updatedGoal);
    }

    const [withProgress] = await this.attachProgress(userId, [updatedGoal]);
    return {
      contribution: mapContribution(contribution),
      goal: withProgress,
      ...(movement ? { transferGroupId: movement.transferGroupId } : {}),
    };
  }

  /**
   * As contas do aporte precisam ser da pessoa, diferentes entre si, nao conectadas ao banco e, na origem, nao de investimentos:
   * conta conectada usa o saldo do banco (que ja contem o movimento), e um lancamento manual nao
   * mudaria o saldo mostrado e a proxima sincronizacao o duplicaria (mesma regra da transferencia).
   */
  private async checkContributionAccounts(
    userId: string,
    goalAccountId: string | null,
    fromAccountId: string,
  ): Promise<ContributionAccountProblem | null> {
    await assertAccountsOwnedBy(userId, [fromAccountId]);

    if (goalAccountId && goalAccountId === fromAccountId) {
      return { invalidAccount: true };
    }

    const ids = [fromAccountId, ...(goalAccountId ? [goalAccountId] : [])];
    const accounts = await prisma.account.findMany({ where: { userId, id: { in: ids } }, select: { id: true, source: true, type: true } });
    if (accounts.some((account) => account.source === 'open_finance')) {
      return { connectedAccount: true };
    }

    // O caixa da corretora nao e origem de aporte em meta: o dinheiro ja entrou no "Futuro" da Analise ao ser
    // transferido para a corretora, e o aporte da meta o contaria de novo (o aporte do investimento, esse sim, sai
    // do caixa e se anula). A conta de investimentos continua valendo como DESTINO da meta.
    if (accounts.some((account) => account.id === fromAccountId && account.type === 'investment')) {
      return { investmentAccount: true };
    }

    return null;
  }

  /**
   * Meta com conta vinculada: transferencia da conta de origem para ela (duas pontas). Meta sem
   * conta: so a saida da conta de origem, que e dinheiro separado, nao gasto. Nos dois casos as
   * pontas ficam fora dos totais e nao consomem o limite de transacoes do plano (tem
   * `transferGroupId`, que `countMonthlyTransactions` ignora).
   */
  private moneyMovement(
    userId: string,
    goal: GoalRecord,
    amount: number,
    date: Date,
    fromAccountId: string,
    goalContributionId: string,
  ) {
    const transferGroupId = randomUUID();
    const shared = { userId, amount, date, transferGroupId, goalContributionId };
    const legs = [
      transferLeg(shared, { type: 'expense', accountId: fromAccountId, description: `Aporte na meta ${goal.name}` }),
      ...(goal.accountId
        ? [transferLeg(shared, { type: 'income', accountId: goal.accountId, description: `Aporte recebido: meta ${goal.name}` })]
        : []),
    ];

    return { transferGroupId, legs };
  }

  async deleteContribution(
    userId: string,
    goalId: string,
    contributionId: string,
  ): Promise<{ ok: true } | { notFound: true }> {
    const existing = await prisma.goalContribution.findUnique({
      where: { id: contributionId, userId, goalId },
    });

    if (!existing) {
      return { notFound: true };
    }

    // As transacoes que o aporte gerou saem junto: senao o saldo das contas ficaria com um
    // movimento que a meta ja nao conta.
    await prisma.$transaction([
      prisma.transaction.deleteMany({ where: { userId, goalContributionId: contributionId } }),
      prisma.goalContribution.delete({ where: { id: contributionId, userId } }),
    ]);
    await this.reopenIfBelowTarget(userId, goalId, Number(existing.amount));
    return { ok: true };
  }

  /**
   * Desfaz a conclusao automatica quando a exclusao de um aporte derruba a meta abaixo do alvo
   * (PLAN-01): volta para ativa e limpa `completedAt`. So reabre se a exclusao foi o que cruzou o
   * alvo; meta concluida a mao que ja estava abaixo dele fica como esta. Chamado depois que o
   * aporte (e suas pontas) ja foi apagado, por `deleteContribution` e por `TransactionService.delete`.
   *
   * Heuristica, sem marca de "concluida a mao" no banco: `current + removedAmount >= target` so
   * diz que o aporte removido cobria a diferenca. Meta concluida a mao quando faltava pouco e que
   * depois recebeu aportes pode, ao ter um desses aportes excluido, reabrir mesmo sem a conclusao
   * ter sido automatica. O custo e baixo (a pessoa conclui de novo); distinguir exigiria uma coluna.
   */
  async reopenIfBelowTarget(userId: string, goalId: string, removedAmount: number): Promise<void> {
    const goal = await prisma.goal.findUnique({ where: { id: goalId, userId } });
    if (!goal || goal.status !== 'completed' || !isManualType(goal.type)) return;

    const current = (await this.sumContributions(userId, [goalId])).get(goalId) ?? 0;
    const target = Number(goal.targetAmount);
    if (current >= target || current + removedAmount < target) return;

    await prisma.goal.update({ where: { id: goalId, userId }, data: { status: 'active', completedAt: null } });
  }

  /**
   * Na visao familiar as metas podem ser de varios donos: o progresso de cada uma e
   * calculado com os dados do proprio dono. Compartilhar a meta compartilha o progresso
   * dela (inclusive o derivado de uma conta privada vinculada) — e essa a informacao que
   * o dono escolheu expor. O saldo completo da conta vinculada, porem, so aparece para
   * outros membros quando a conta tambem esta compartilhada com a familia.
   */
  private async attachProgressByOwner(scope: DataScope, goals: GoalRecord[]): Promise<GoalWithProgress[]> {
    if (scope.mode === 'self') {
      return this.attachProgress(scope.requesterId, goals);
    }

    const byOwner = new Map<string, GoalRecord[]>();
    for (const goal of goals) {
      byOwner.set(goal.userId, [...(byOwner.get(goal.userId) ?? []), goal]);
    }

    const foreignAccountIds = goals
      .filter((goal) => goal.userId !== scope.requesterId && goal.accountId)
      .map((goal) => goal.accountId as string);
    const sharedAccounts = foreignAccountIds.length === 0
      ? []
      : await prisma.account.findMany({
          where: { id: { in: foreignAccountIds }, sharedWithFamily: true },
          select: { id: true },
        });
    const sharedAccountIds = new Set(sharedAccounts.map((account) => account.id));

    const progressById = new Map<string, GoalWithProgress>();
    for (const [ownerId, ownerGoals] of byOwner) {
      for (const goal of await this.attachProgress(ownerId, ownerGoals)) {
        const hideBalance = ownerId !== scope.requesterId && goal.accountId && !sharedAccountIds.has(goal.accountId);
        if (hideBalance) {
          delete goal.linkedAccountBalance;
        }
        progressById.set(goal.id, goal);
      }
    }

    return goals.map((goal) => progressById.get(goal.id) as GoalWithProgress);
  }

  private async attachProgress(userId: string, goals: GoalRecord[]): Promise<GoalWithProgress[]> {
    const manualGoals = goals.filter((goal) => isManualType(goal.type));
    const derivedGoals = goals.filter((goal) => isDerivedType(goal.type));

    const manualSums = await this.sumContributions(userId, manualGoals.map((goal) => goal.id));

    const linkedAccountIds = [...new Set(
      goals.filter((goal) => isManualType(goal.type) && goal.accountId).map((goal) => goal.accountId as string),
    )];
    const accountBalances = await this.computeAccountBalances(userId, linkedAccountIds);

    const derivedAmounts = new Map<string, number>();
    for (const goal of derivedGoals) {
      derivedAmounts.set(goal.id, await this.computeDerivedAmount(userId, goal));
    }

    return goals.map((goal) => {
      const currentAmount = isManualType(goal.type)
        ? manualSums.get(goal.id) ?? 0
        : derivedAmounts.get(goal.id) ?? 0;
      const linkedAccountBalance = goal.accountId ? accountBalances.get(goal.accountId) : undefined;

      return this.buildProgress(goal, currentAmount, linkedAccountBalance);
    });
  }

  private buildProgress(goal: GoalRecord, currentAmount: number, linkedAccountBalance?: number): GoalWithProgress {
    const targetAmount = Number(goal.targetAmount);
    const percentage = targetAmount > 0 ? Math.round((currentAmount / targetAmount) * 10000) / 100 : 0;
    const remainingAmount = targetAmount - currentAmount;
    // Prazo e dia civil (`@db.Date`, meia-noite UTC): compara com o dia de hoje em Brasilia, nao com o
    // instante atual, senao a meta "vence" as 21h da vespera e conta dia fracionado (PLAN-03).
    const today = todayInBrazil();
    const daysRemaining = goal.targetDate ? Math.round((goal.targetDate.getTime() - today.getTime()) / 86_400_000) : null;
    const isOverdue = goal.status === 'active' && daysRemaining !== null && daysRemaining < 0;

    return {
      ...mapGoal(goal),
      currentAmount,
      percentage,
      remainingAmount,
      daysRemaining,
      isOverdue,
      ...(linkedAccountBalance !== undefined ? { linkedAccountBalance } : {}),
    };
  }

  private async sumContributions(userId: string, goalIds: string[]): Promise<Map<string, number>> {
    if (goalIds.length === 0) return new Map();

    const rows = await prisma.goalContribution.groupBy({
      by: ['goalId'],
      where: { userId, goalId: { in: goalIds } },
      _sum: { amount: true },
    });

    return new Map(rows.map((row) => [row.goalId, Number(row._sum.amount ?? 0)]));
  }

  private async computeAccountBalances(userId: string, accountIds: string[]): Promise<Map<string, number>> {
    if (accountIds.length === 0) return new Map();

    const accounts = await prisma.account.findMany({ where: { userId, id: { in: accountIds } } });
    // totals-filter: nao-se-aplica (saldo da conta: todo movimento move o saldo)
    const transactions = await prisma.transaction.findMany({
      where: { userId, status: 'confirmed', accountId: { in: accountIds } },
      select: { accountId: true, type: true, amount: true },
    });

    const netByAccount = new Map<string, number>();
    for (const transaction of transactions) {
      if (!transaction.accountId) continue;
      const amount = Number(transaction.amount);
      const delta = transaction.type === 'income' ? amount : -amount;
      netByAccount.set(transaction.accountId, (netByAccount.get(transaction.accountId) ?? 0) + delta);
    }

    const balances = new Map<string, number>();
    for (const account of accounts) {
      balances.set(account.id, resolveAccountBalance(account, netByAccount.get(account.id) ?? 0));
    }

    return balances;
  }

  private async computeDerivedAmount(userId: string, goal: GoalRecord): Promise<number> {
    const transactionType = goal.type === 'income' ? 'income' : 'expense';
    const endDate = goal.targetDate ?? new Date();

    const rows = await prisma.transaction.findMany({
      where: {
        userId,
        type: transactionType as Prisma.TransactionWhereInput['type'],
        status: 'confirmed',
        ...COUNTED_IN_TOTALS,
        transactionDate: { gte: goal.startDate, lte: endDate },
        ...(goal.categoryId ? { categoryId: goal.categoryId } : {}),
        ...(goal.accountId ? { accountId: goal.accountId } : {}),
      },
      select: { amount: true, offsetAmount: true },
    });

    return rows.reduce((sum, row) => sum + netAmount(row), 0);
  }
}

export const goalService = new GoalService();
