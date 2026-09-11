import { InvoiceStatus, PlanType, SubscriptionStatus } from '@prisma/client';
import { prisma } from '../../lib/prisma';
import type { MetricsResponse } from './internal-admin-metrics.schema';

const CHURN_PERIOD_DAYS = 30;

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

function breakdownByPlanType(subscriptions: Array<{ plan: { type: PlanType } }>) {
  let pro = 0;
  let family = 0;
  for (const sub of subscriptions) {
    if (sub.plan.type === PlanType.PRO) pro += 1;
    else if (sub.plan.type === PlanType.FAMILY) family += 1;
  }
  return { total: subscriptions.length, pro, family };
}

function buildMonthlyBuckets(months: number, now: Date): string[] {
  const buckets: string[] = [];
  for (let i = months - 1; i >= 0; i -= 1) {
    buckets.push(monthKey(new Date(now.getFullYear(), now.getMonth() - i, 1)));
  }
  return buckets;
}

export class InternalAdminMetricsService {
  async getMetrics(months: number): Promise<MetricsResponse> {
    const now = new Date();
    const churnWindowStart = new Date(now.getTime() - CHURN_PERIOD_DAYS * 24 * 60 * 60 * 1000);
    const buckets = buildMonthlyBuckets(months, now);
    const revenueRangeStart = new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);

    const [activeSubscriptions, trialSubscriptions, canceledCount, paidInvoices] = await Promise.all([
      prisma.userSubscription.findMany({
        where: { status: SubscriptionStatus.ACTIVE, plan: { type: { not: PlanType.FREE } } },
        include: { plan: true },
      }),
      prisma.userSubscription.findMany({
        where: { status: SubscriptionStatus.TRIAL, plan: { type: { not: PlanType.FREE } } },
        include: { plan: true },
      }),
      prisma.paymentEvent.count({
        where: { type: 'subscription.canceled', createdAt: { gte: churnWindowStart } },
      }),
      prisma.invoice.findMany({
        where: { status: InvoiceStatus.PAID, paidAt: { gte: revenueRangeStart } },
        select: { amount: true, paidAt: true },
      }),
    ]);

    const mrr = round2(activeSubscriptions.reduce((sum, sub) => sum + Number(sub.plan.price), 0));
    const activeSubscribers = breakdownByPlanType(activeSubscriptions);
    const trialSubscribers = breakdownByPlanType(trialSubscriptions);
    // Universo de dados independente do PaymentEvent usado em canceledCount — nunca soma ao churn realizado.
    const scheduledCancellations = activeSubscriptions.filter((sub) => sub.cancelAtPeriodEnd).length;

    const ratePercent = activeSubscribers.total > 0
      ? round2((canceledCount / activeSubscribers.total) * 100)
      : null;

    const arpu = activeSubscribers.total > 0 ? round2(mrr / activeSubscribers.total) : null;

    // LTV = ARPU / taxa de churn mensal. Sem base de assinantes ou sem cancelamento no período, não há
    // taxa de churn para dividir — reportar null ("N/A") em vez de um LTV "infinito" falsamente otimista.
    const churnRateDecimal = ratePercent !== null ? ratePercent / 100 : null;
    const ltv = arpu !== null && churnRateDecimal !== null && churnRateDecimal > 0
      ? round2(arpu / churnRateDecimal)
      : null;

    const revenueByBucket = new Map<string, { totalPaid: number; invoiceCount: number }>();
    for (const bucket of buckets) revenueByBucket.set(bucket, { totalPaid: 0, invoiceCount: 0 });

    for (const invoice of paidInvoices) {
      if (!invoice.paidAt) continue;
      const bucket = revenueByBucket.get(monthKey(invoice.paidAt));
      if (!bucket) continue;
      bucket.totalPaid += Number(invoice.amount);
      bucket.invoiceCount += 1;
    }

    const revenueByMonth = buckets.map((month) => {
      const bucket = revenueByBucket.get(month)!;
      return { month, totalPaid: round2(bucket.totalPaid), invoiceCount: bucket.invoiceCount };
    });

    return {
      snapshot: {
        mrr,
        activeSubscribers,
        trialSubscribers,
        churn: {
          periodDays: CHURN_PERIOD_DAYS,
          canceledCount,
          scheduledCancellations,
          ratePercent,
        },
        arpu,
        ltv,
      },
      revenueByMonth,
      generatedAt: now.toISOString(),
    };
  }
}

export const internalAdminMetricsService = new InternalAdminMetricsService();
