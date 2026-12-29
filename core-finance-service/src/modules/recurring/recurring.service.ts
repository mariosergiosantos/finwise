import { Prisma } from '@prisma/client';
import type { z } from 'zod';
import { assertAccountsAcceptManualEntries, assertAccountsOwnedBy } from '../../lib/account-ownership';
import { billingFeatureGateClient } from '../../lib/billing-service.client';
import { assertCategoryOwnedBy } from '../../lib/category-ownership';
import { FEATURE_KEYS } from '../../lib/feature-keys';
import { createServiceLogger } from '../../lib/logger-instance';
import { merchantKey } from '../../lib/merchant-key';
import { countTransactionsInMonth } from '../../lib/plan-usage';
import { prisma } from '../../lib/prisma';
import {
  firstOccurrenceOnOrAfter,
  monthsBetween,
  occurrenceDate,
  occurrenceMonthsOnCreate,
  parseDateOnly,
  todayInBrazil,
} from '../../lib/recurrence';
import { cardBilling, installmentBilling, loadCardCycles } from '../accounts/card-billing';
import type { CardCycle } from '../accounts/card-cycle';
import { BudgetAlertService } from '../budgets/budget-alert.service';
import type { createRecurringSchema } from './recurring.schema';

const logger = createServiceLogger('RecurringService');

/** Teto de regras ativas por usuario: protege o job de uma conta que gera regras sem parar. */
export const MAX_ACTIVE_RULES = 50;
/** A primeira data pode estar no passado (ex.: compra parcelada de meses atras), mas nao muito. */
export const MAX_MONTHS_IN_PAST = 12;
/** E no futuro, ate dois anos. */
export const MAX_MONTHS_AHEAD = 24;
/** Ocorrencias geradas de uma vez por regra: cobre o maior parcelamento (60) sem laco infinito. */
export const MAX_PER_RUN = 60;

export interface RecurringLimitReached {
  limitReached: true;
  current: number;
  limit: number;
  remaining: number;
  featureKey: string;
}

type RecurringRule = Awaited<ReturnType<typeof prisma.recurringTransaction.findFirstOrThrow>>;

function toView(rule: RecurringRule & { category?: { name: string } | null; account?: { name: string } | null }) {
  return {
    id: rule.id,
    description: rule.description,
    amount: Number(rule.amount),
    type: rule.type,
    categoryId: rule.categoryId,
    subCategoryId: rule.subCategoryId,
    accountId: rule.accountId,
    category: rule.category?.name ?? null,
    account: rule.account?.name ?? null,
    startDate: rule.startDate,
    dayOfMonth: rule.dayOfMonth,
    totalInstallments: rule.totalInstallments,
    generated: rule.nextOccurrence,
    nextDueDate: rule.nextDueDate,
    active: rule.active,
  };
}

function badRequest(message: string): Error {
  return Object.assign(new Error(message), { statusCode: 400 });
}

/**
 * Lancamentos fixos (aluguel, salario, assinatura) e parcelados ("10x de R$ 100"). Antes tudo
 * tinha que ser digitado todo mes: o produto so *detectava* assinaturas recorrentes.
 *
 * Uma regra mensal gera uma transacao por mes quando a data chega (nunca no futuro: o saldo das
 * contas soma tudo o que esta confirmado). Parcelado = regra com `totalInstallments`; ela se
 * encerra sozinha na ultima parcela.
 */
export class RecurringService {
  constructor(private readonly budgetAlerts = new BudgetAlertService()) {}

  async list(userId: string) {
    const rules = await prisma.recurringTransaction.findMany({
      where: { userId },
      orderBy: [{ active: 'desc' }, { nextDueDate: 'asc' }],
      include: { category: { select: { name: true } }, account: { select: { name: true } } },
    });

    return rules.map(toView);
  }

  async create(userId: string, input: z.infer<typeof createRecurringSchema>, now: Date = new Date()): Promise<(ReturnType<typeof toView> & { generatedNow: number }) | RecurringLimitReached> {
    await assertCategoryOwnedBy(userId, [input.categoryId, input.subCategoryId]);
    await assertAccountsOwnedBy(userId, [input.accountId]);
    await assertAccountsAcceptManualEntries(userId, [input.accountId]);

    const today = todayInBrazil(now);
    const startDate = parseDateOnly(input.startDate);
    const offset = monthsBetween(today, startDate);

    if (offset < -MAX_MONTHS_IN_PAST) {
      throw badRequest(`A primeira data pode ser de no maximo ${MAX_MONTHS_IN_PAST} meses atras.`);
    }
    if (offset > MAX_MONTHS_AHEAD) {
      throw badRequest(`A primeira data pode ser de no maximo ${MAX_MONTHS_AHEAD} meses a frente.`);
    }

    const activeRules = await prisma.recurringTransaction.count({ where: { userId, active: true } });
    if (activeRules >= MAX_ACTIVE_RULES) {
      throw badRequest(`Voce atingiu o limite de ${MAX_ACTIVE_RULES} lancamentos fixos ativos.`);
    }

    // As ocorrencias que saem agora contam na cota mensal do plano, como um lancamento manual:
    // sem isto, a regra retroativa (ate 12 meses) furava o limite do plano gratuito.
    const quota = await this.checkMonthlyQuota(userId, startDate, today, input.totalInstallments ?? null);
    if (quota) return quota;

    const rule = await prisma.recurringTransaction.create({
      data: {
        userId,
        description: input.description,
        amount: input.amount,
        type: input.type,
        categoryId: input.categoryId,
        subCategoryId: input.subCategoryId ?? null,
        accountId: input.accountId ?? null,
        startDate,
        dayOfMonth: startDate.getUTCDate(),
        totalInstallments: input.totalInstallments ?? null,
        nextOccurrence: 0,
        nextDueDate: startDate,
      },
    });

    // Se a primeira data ja chegou (ou passou), a(s) ocorrencia(s) saem agora: a pessoa ve o
    // lancamento na hora, sem esperar o job.
    const generatedNow = await this.generateDue(rule, today);

    return { ...toView((await this.findOwned(userId, rule.id)) ?? rule), generatedNow };
  }

  /**
   * Confere, mes a mes, se as ocorrencias que a regra lanca na hora cabem na cota do plano. As
   * ocorrencias futuras geradas pelo job NAO sao barradas: sao compromissos ja assumidos (aluguel,
   * salario) e sumir com elas seria pior que passar do limite.
   */
  private async checkMonthlyQuota(
    userId: string,
    startDate: Date,
    today: Date,
    totalInstallments: number | null,
  ): Promise<RecurringLimitReached | null> {
    const limit = await billingFeatureGateClient.getFeatureLimit(userId, FEATURE_KEYS.TRANSACTIONS_PER_MONTH);
    if (limit === undefined || limit === null) return null;

    for (const { year, month, count } of occurrenceMonthsOnCreate(startDate, startDate.getUTCDate(), totalInstallments, today, MAX_PER_RUN)) {
      const current = await countTransactionsInMonth(userId, { year, month });
      if (current + count > limit) {
        return {
          limitReached: true,
          current,
          limit,
          remaining: Math.max(limit - current, 0),
          featureKey: FEATURE_KEYS.TRANSACTIONS_PER_MONTH,
        };
      }
    }

    return null;
  }

  /** Pausa ou retoma um lancamento fixo. Parcelamento nao pausa: e uma compra ja feita. */
  async setActive(
    userId: string,
    id: string,
    active: boolean,
    now: Date = new Date(),
  ): Promise<{ rule: ReturnType<typeof toView> } | { notFound: true } | { installments: true }> {
    const rule = await this.findOwned(userId, id);
    if (!rule) return { notFound: true };
    if (rule.totalInstallments !== null) return { installments: true };

    if (rule.active === active) return { rule: toView(rule) };

    if (!active) {
      const paused = await prisma.recurringTransaction.update({ where: { id }, data: { active: false } });
      return { rule: toView(paused) };
    }

    // Conta conectada ao banco nao aceita lancamento manual (TX-06): retomar geraria duplicata do sync.
    await assertAccountsAcceptManualEntries(userId, [rule.accountId]);

    // Ao retomar, os meses em que ficou pausada nao viram um monte de lancamentos de uma vez:
    // a regra volta na proxima data que ainda nao passou.
    const index = firstOccurrenceOnOrAfter(rule.startDate, rule.dayOfMonth, rule.nextOccurrence, todayInBrazil(now));
    const resumed = await prisma.recurringTransaction.update({
      where: { id },
      data: {
        active: true,
        nextOccurrence: index,
        nextDueDate: occurrenceDate(rule.startDate, rule.dayOfMonth, index),
      },
    });

    return { rule: toView(resumed) };
  }

  /** Exclui a regra; o que ja foi lancado continua nas transacoes. */
  async delete(userId: string, id: string): Promise<{ ok: true } | { notFound: true }> {
    const { count } = await prisma.recurringTransaction.deleteMany({ where: { id, userId } });
    return count === 0 ? { notFound: true } : { ok: true };
  }

  /** Rodada do job: gera o que venceu em todas as regras ativas. Nunca lanca. */
  async runDue(now: Date = new Date()): Promise<{ rules: number; generated: number }> {
    const today = todayInBrazil(now);
    const due = await prisma.recurringTransaction.findMany({
      where: { active: true, nextDueDate: { lte: today } },
      orderBy: { nextDueDate: 'asc' },
      take: 500,
    });

    let generated = 0;
    for (const rule of due) {
      try {
        generated += await this.generateDue(rule, today);
      } catch (error) {
        logger.error({ ruleId: rule.id, error: error instanceof Error ? error.message : String(error) }, 'Falha ao gerar lancamentos de uma regra');
      }
    }

    return { rules: due.length, generated };
  }

  /**
   * Gera as ocorrencias vencidas de uma regra (ate `today`), uma por vez. Cada ocorrencia
   * "reivindica" a regra com `updateMany` condicionado ao indice esperado e cria a transacao na
   * mesma transacao do banco: com varias replicas rodando o job, so uma gera cada mes, e nunca
   * fica regra avancada sem transacao nem transacao sem a regra avancada.
   */
  async generateDue(rule: RecurringRule, today: Date): Promise<number> {
    let current = rule;
    let created = 0;

    if (current.active && current.nextDueDate.getTime() <= today.getTime() && (await this.pauseIfConnectedAccount(current))) {
      return 0;
    }

    if (!current.active || current.nextDueDate.getTime() > today.getTime()) return 0;
    const cycle = (await loadCardCycles(current.userId, [current.accountId])).get(current.accountId ?? '');

    while (current.active && current.nextDueDate.getTime() <= today.getTime() && created < MAX_PER_RUN) {
      const next = await this.generateNext(current, cycle);
      if (!next) break;

      current = next;
      created += 1;
    }

    return created;
  }

  /**
   * Regra que ja existia numa conta que depois foi conectada ao banco: o sync traz os mesmos lancamentos,
   * entao gerar a ocorrencia duplicaria (TX-06). Pausa a regra (`active: false`) em vez de gerar; se a
   * conta voltar a ser manual, a pessoa retoma. Log so com o id da regra.
   */
  private async pauseIfConnectedAccount(rule: RecurringRule): Promise<boolean> {
    if (!rule.accountId) return false;

    const connected = await prisma.account.findFirst({
      where: { id: rule.accountId, userId: rule.userId, source: 'open_finance' },
      select: { id: true },
    });
    if (!connected) return false;

    await prisma.recurringTransaction.update({ where: { id: rule.id }, data: { active: false } });
    logger.warn({ ruleId: rule.id }, 'Regra recorrente pausada: a conta agora e sincronizada com o banco');
    return true;
  }

  private async generateNext(rule: RecurringRule, cycle: CardCycle | undefined): Promise<RecurringRule | null> {
    const index = rule.nextOccurrence;
    const date = occurrenceDate(rule.startDate, rule.dayOfMonth, index);
    const finished = rule.totalInstallments !== null && index + 1 >= rule.totalInstallments;
    const nextDueDate = occurrenceDate(rule.startDate, rule.dayOfMonth, index + 1);

    const billing = rule.totalInstallments !== null
      ? installmentBilling(cycle, rule.startDate, date, index + 1)
      : cardBilling(cycle, { purchaseDate: date.toISOString().slice(0, 10) });

    // Mesma ordem da criacao manual: o alerta compara o gasto do mes ANTES desta transacao.
    try {
      await this.budgetAlerts.checkCreate(rule.userId, {
        categoryId: rule.categoryId,
        transactionDate: date,
        billingMonth: billing.billingMonth,
        amount: Number(rule.amount),
        type: rule.type,
      });
    } catch (error) {
      logger.warn({ ruleId: rule.id, error: error instanceof Error ? error.message : String(error) }, 'Alerta de orcamento falhou; lancamento segue');
    }

    try {
      return await prisma.$transaction(async (tx) => {
        const { count } = await tx.recurringTransaction.updateMany({
          where: { id: rule.id, nextOccurrence: index, active: true },
          data: { nextOccurrence: index + 1, nextDueDate, ...(finished ? { active: false } : {}) },
        });
        if (count === 0) return null;

        await tx.transaction.create({
          data: {
            userId: rule.userId,
            description: rule.description,
            amount: rule.amount,
            type: rule.type,
            categoryId: rule.categoryId,
            subCategoryId: rule.subCategoryId,
            accountId: rule.accountId,
            transactionDate: date,
            ...billing,
            status: 'confirmed',
            merchantKey: merchantKey(rule.description),
            ...(rule.categoryId ? { categorySource: 'user' as const } : {}),
            ...(rule.totalInstallments !== null
              ? { installmentNumber: index + 1, installmentsTotal: rule.totalInstallments, purchaseDate: rule.startDate }
              : {}),
            recurringTransactionId: rule.id,
          },
        });

        return { ...rule, nextOccurrence: index + 1, nextDueDate, active: finished ? false : rule.active };
      });
    } catch (error) {
      // Ja existe a ocorrencia desta data (outra replica foi mais rapida): nada a fazer.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return null;
      throw error;
    }
  }

  private findOwned(userId: string, id: string) {
    return prisma.recurringTransaction.findFirst({
      where: { id, userId },
      include: { category: { select: { name: true } }, account: { select: { name: true } } },
    });
  }
}

export const recurringService = new RecurringService();
