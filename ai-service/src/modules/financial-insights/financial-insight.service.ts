import { aiAdapter } from '../../lib/ai-adapter';
import type { InsightSignal, InsightsContext } from '../../lib/core-finance-service.client';
import { prisma } from '../../lib/prisma';
import { InvalidAiResponseError } from './financial-insight.errors';
import { buildInsightsPrompt } from './financial-insight.prompt';
import { financialInsightItemSchema, type FinancialInsightItem } from './financial-insight.schema';
import { resolveInsightType } from './financial-insight.type';

const MAX_INSIGHTS = 5;
// Com sinais, só 1 dica geral (sem sinal). Sem sinais (usuário novo), o prompt pede 2 ou 3
// dicas de primeiros passos, todas sem sinal.
const MAX_GENERAL_WITH_SIGNALS = 1;
const MAX_GENERAL_FIRST_STEPS = 3;

// Dica geral não tem sinal, então não tem facts para citar: qualquer número nela é inventado.
const NUMBER_PATTERN = /\d|R\$/;

const ORDER_BY = [{ priority: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }] as const;

interface DiscardCounts {
  invalidos: number;
  sinalDesconhecido: number;
  sinalRepetido: number;
  geralExcedente: number;
  geralComNumero: number;
  excedente: number;
}

interface ValidatedInsight {
  item: FinancialInsightItem;
  signal: InsightSignal | null;
}

export class FinancialInsightsService {
  async generate(userId: string, context: InsightsContext) {
    // Lidos antes do deleteMany: o prompt pede para não repetir os títulos da geração anterior.
    const current = await prisma.financialInsight.findMany({ where: { userId }, select: { title: true } });
    const previousTitles = current.map((row) => row.title);

    const prompt = buildInsightsPrompt({ context, previousTitles });
    const { text: responseText, provider, durationMs } = await aiAdapter.generate(prompt, { format: 'json' });

    const parsed = parseAiInsights(responseText);
    const { insights, discarded } = validateAgainstSignals(parsed.items, context.signals);
    discarded.invalidos = parsed.invalid;

    // Só contagens: nunca o prompt nem a resposta crua da IA (regra de segurança do AGENTS.md).
    console.info(
      `[FinancialInsights] Gerado | provider=${provider} durationMs=${durationMs} userId=${userId} ` +
        `sinais=${context.signals.length} itens=${insights.length} ${formatDiscards(discarded)}`,
    );

    if (insights.length === 0) {
      throw new InvalidAiResponseError('nenhum item válido após a validação contra os sinais');
    }

    await prisma.financialInsight.deleteMany({ where: { userId } });

    await prisma.financialInsight.createMany({
      data: insights.map(({ item, signal }) => ({
        userId,
        title: capitalize(item.title),
        description: capitalize(item.description),
        action: item.action ? capitalize(item.action) : null,
        // Anual (o Dashboard mostra "/ano"), sempre a partir do sinal; nunca do modelo.
        savingsAmount: round2((signal?.estimatedMonthlySavings ?? 0) * 12),
        type: resolveInsightType(item.type, signal),
        priority: item.priority,
        signalKind: signal?.kind ?? null,
        target: signal?.target ?? null,
      })),
    });

    return this.getRecent(userId);
  }

  async getRecent(userId: string) {
    return prisma.financialInsight.findMany({
      where: { userId },
      orderBy: [...ORDER_BY],
    });
  }
}

/**
 * JSON de IA não é confiável: extrai o array e valida item a item, descartando o que
 * não cumpre o contrato. Falha (InvalidAiResponseError) só quando nem há array.
 */
function parseAiInsights(responseText: string): { items: FinancialInsightItem[]; invalid: number } {
  const jsonContent = responseText.replace(/```json|```/g, '').trim();
  const jsonStart = jsonContent.indexOf('[');
  const jsonEnd = jsonContent.lastIndexOf(']');

  if (jsonStart === -1 || jsonEnd === -1) {
    throw new InvalidAiResponseError('resposta sem array JSON');
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonContent.substring(jsonStart, jsonEnd + 1));
  } catch {
    throw new InvalidAiResponseError('array JSON malformado');
  }

  if (!Array.isArray(parsed)) {
    throw new InvalidAiResponseError('resposta não é um array');
  }

  const items = parsed.flatMap((item) => {
    const result = financialInsightItemSchema.safeParse(item);
    return result.success ? [result.data] : [];
  });

  return { items, invalid: parsed.length - items.length };
}

/**
 * Confere cada item contra os sinais do contexto: signalId inexistente é alucinação e sai;
 * no máximo 1 item por sinal; dica geral (signalId null) com número sai, e há limite de dicas
 * gerais; no máximo MAX_INSIGHTS. O tipo final é derivado do sinal na gravação.
 */
function validateAgainstSignals(
  items: FinancialInsightItem[],
  signals: InsightSignal[],
): { insights: ValidatedInsight[]; discarded: DiscardCounts } {
  const signalsById = new Map(signals.map((signal) => [signal.id, signal]));
  const maxGeneral = signals.length === 0 ? MAX_GENERAL_FIRST_STEPS : MAX_GENERAL_WITH_SIGNALS;
  const discarded: DiscardCounts = {
    invalidos: 0,
    sinalDesconhecido: 0,
    sinalRepetido: 0,
    geralExcedente: 0,
    geralComNumero: 0,
    excedente: 0,
  };
  const usedSignals = new Set<string>();
  const insights: ValidatedInsight[] = [];
  let generalCount = 0;

  for (const item of items) {
    if (item.signalId === null) {
      if (hasNumber(item)) {
        discarded.geralComNumero++;
        continue;
      }
      if (generalCount >= maxGeneral) {
        discarded.geralExcedente++;
        continue;
      }
      generalCount++;
      insights.push({ item, signal: null });
      continue;
    }

    const signal = signalsById.get(item.signalId);
    if (!signal) {
      discarded.sinalDesconhecido++;
      continue;
    }
    if (usedSignals.has(signal.id)) {
      discarded.sinalRepetido++;
      continue;
    }
    usedSignals.add(signal.id);
    insights.push({ item, signal });
  }

  discarded.excedente = Math.max(0, insights.length - MAX_INSIGHTS);
  return { insights: insights.slice(0, MAX_INSIGHTS), discarded };
}

function hasNumber(item: FinancialInsightItem): boolean {
  return [item.title, item.description, item.action ?? ''].some((text) => NUMBER_PATTERN.test(text));
}

function formatDiscards(discarded: DiscardCounts): string {
  return Object.entries(discarded)
    .map(([reason, count]) => `${reason}=${count}`)
    .join(' ');
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export const financialInsightsService = new FinancialInsightsService();

/** O modelo as vezes comeca a frase em minuscula ("revise o..."): so a primeira letra muda. */
function capitalize(text: string): string {
  return text.charAt(0).toLocaleUpperCase('pt-BR') + text.slice(1);
}
