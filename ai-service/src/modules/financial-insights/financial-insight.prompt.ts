import type { InsightsContext } from '../../lib/core-finance-service.client';
import { signalHasSavings } from './financial-insight.type';

/**
 * Prompt dos insights do Dashboard. Princípio (docs/superpowers/plans/2026-11-18-insights-mais-valor.md):
 * todo número vem pronto do core-finance nos `facts` dos sinais; o modelo só escolhe, prioriza e
 * redige. A economia em R$ (`estimatedMonthlySavings`) nem vai para o modelo: o service a copia do sinal.
 */

/**
 * - signals: há sinais calculados; o modelo escolhe entre eles.
 * - first_steps: sem sinais porque o usuário tem poucos dados de fato (menos de 2 meses de
 *   histórico ou nenhuma transação no mês, ou sem summary para saber).
 * - maintenance: sem sinais, mas com histórico: está tudo em ordem, só dicas de manutenção.
 */
export type InsightsPromptMode = 'signals' | 'first_steps' | 'maintenance';

const MIN_MONTHS_OF_HISTORY = 2;
const MANY_SIGNALS = 5;

export function selectInsightsPromptMode(context: InsightsContext): InsightsPromptMode {
  if (context.signals.length > 0) return 'signals';

  const { summary } = context;
  const monthsOfHistory = summary?.monthsOfHistory;
  const fewData =
    monthsOfHistory === undefined ||
    monthsOfHistory === null ||
    monthsOfHistory < MIN_MONTHS_OF_HISTORY ||
    summary?.transactionCount === 0;
  return fewData ? 'first_steps' : 'maintenance';
}

export interface BuildInsightsPromptInput {
  context: InsightsContext;
  previousTitles: string[];
}

const ROLE = [
  'Você é um consultor financeiro brasileiro. Fale com o usuário por "você", de forma direta, sem julgamento e sem moralismo.',
  'Não indique produto financeiro, banco ou corretora específicos; use só termos genéricos, como "aplicação de liquidez diária" ou "reserva de emergência".',
].join('\n');

const OUTPUT_FORMAT = [
  'Formato de saída: responda SOMENTE um array JSON, sem texto antes ou depois e sem markdown, neste formato:',
  '[{ "signalId": "id do sinal" ou null, "title": "até 60 caracteres", "description": "até 220 caracteres", "action": "até 140 caracteres", "type": "saving" | "alert" | "tip" | "achievement", "priority": 1 | 2 | 3 }]',
  'Tipo: risco → "alert"; economia possível → "saving"; reforço positivo → "achievement"; o resto → "tip".',
  '"priority": 1 é o mais importante, 3 o menos importante.',
].join('\n');

function periodLines(context: InsightsContext): string[] {
  const { period } = context;
  if (!period) return [];

  const lines = [`Período analisado: ${period.label}.`];
  if (period.focus === 'current_month') {
    lines.push('O mês ainda está em andamento: os valores são parciais e não representam o mês inteiro.');
  }
  return lines;
}

function compactSignals(context: InsightsContext): string {
  return JSON.stringify(
    // hasSavings diz se há economia concreta, sem passar o valor (o service o copia do sinal).
    context.signals.map((signal) => ({
      id: signal.id,
      kind: signal.kind,
      severity: signal.severity,
      hasSavings: signalHasSavings(signal),
      facts: signal.facts,
      target: signal.target,
    })),
  );
}

function previousTitlesRule(previousTitles: string[]): string[] {
  if (previousTitles.length === 0) return [];
  return [
    `- Títulos dos insights anteriores: ${JSON.stringify(previousTitles)}. Evite repetir esses títulos quando houver outro sinal de peso parecido.`,
  ];
}

function buildFirstStepsPrompt(context: InsightsContext): string {
  return [
    ROLE,
    '',
    ...periodLines(context),
    'O usuário ainda tem poucos dados registrados, então não há sinais calculados sobre as finanças dele.',
    '',
    'Regras:',
    '- Gere 2 ou 3 dicas de primeiros passos no app: categorizar as transações, criar um orçamento para os gastos do mês e criar uma meta financeira.',
    '- Todas as dicas têm "signalId": null, "type": "tip" e são sem números (nenhum valor em reais, percentual ou quantidade).',
    '- "action" é uma ação concreta e verificável dentro do app.',
    '',
    OUTPUT_FORMAT,
  ].join('\n');
}

function buildMaintenancePrompt(context: InsightsContext): string {
  return [
    ROLE,
    '',
    ...periodLines(context),
    'Neste período o sistema não encontrou nenhum ponto de atenção nas finanças do usuário: está tudo em ordem.',
    '',
    'Regras:',
    '- Gere 2 ou 3 dicas de manutenção para manter as finanças em ordem, como revisar os orçamentos do mês, acompanhar o progresso das metas e manter a reserva de emergência.',
    '- Todas as dicas têm "signalId": null, "type": "tip" e são sem números (nenhum valor em reais, percentual ou quantidade).',
    '- Não diga que faltam dados nem que o usuário precisa registrar mais informações.',
    '- "action" é uma ação concreta e verificável dentro do app.',
    '',
    OUTPUT_FORMAT,
  ].join('\n');
}

function insightCountRule(signalCount: number): string {
  return signalCount >= MANY_SIGNALS
    ? '- Devolva 4 ou 5 insights a partir dos sinais.'
    : '- Escolha de 3 a 5 insights a partir dos sinais. Se houver poucos sinais, use os que existem, sem forçar.';
}

function buildSignalsPrompt(context: InsightsContext, previousTitles: string[]): string {
  const summary = context.summary ? [`Resumo do período (JSON): ${JSON.stringify(context.summary)}`] : [];

  return [
    ROLE,
    '',
    ...periodLines(context),
    ...summary,
    `Sinais calculados pelo sistema (JSON): ${compactSignals(context)}`,
    '',
    'Regras:',
    insightCountRule(context.signals.length),
    '- Os sinais já vêm em ordem de relevância: comece pelos primeiros e não pule um sinal para escolher outro mais abaixo.',
    '- Todo sinal com severity "high" vira um insight (até o limite de 5).',
    '- Priorize risco (severity "high"), depois economia possível (sinais com "hasSavings": true), depois reforço positivo.',
    '- No máximo 1 insight de reforço positivo (sinais good_savings_rate, category_drop ou goal_near).',
    '- No máximo 1 insight por sinal, e sem repetir tema entre os insights.',
    '- Cada insight cita pelo menos um valor COPIADO dos "facts" do seu sinal; prefira os campos terminados em "Label", que já vêm formatados. Nunca calcule, some, arredonde nem invente valores.',
    '- "action" é uma ação concreta e verificável. Só use um número na ação se ele estiver nos "facts" (ex.: "Defina um orçamento de R$ 600,00 para Delivery" só se "R$ 600,00" estiver nos facts); senão, escreva a ação sem número.',
    '- O type "saving" só vale para sinal com "hasSavings": true.',
    '- "signalId" é o "id" exato do sinal usado. Pode haver no máximo 1 item com "signalId": null, uma dica geral sem nenhum número.',
    ...previousTitlesRule(previousTitles),
    '',
    OUTPUT_FORMAT,
  ].join('\n');
}

export function buildInsightsPrompt({ context, previousTitles }: BuildInsightsPromptInput): string {
  switch (selectInsightsPromptMode(context)) {
    case 'first_steps':
      return buildFirstStepsPrompt(context);
    case 'maintenance':
      return buildMaintenancePrompt(context);
    default:
      return buildSignalsPrompt(context, previousTitles);
  }
}
