async function waitForWiremock(baseUrl: string, attempts = 40): Promise<void> {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(`${baseUrl}/__admin/mappings`);
      if (res.ok) return;
    } catch {
      // ainda subindo
    }
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(`WireMock não respondeu em ${baseUrl}`);
}

async function postMapping(baseUrl: string, mapping: unknown): Promise<void> {
  const res = await fetch(`${baseUrl}/__admin/mappings`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(mapping),
  });
  if (!res.ok) {
    throw new Error(`WireMock mapping falhou: ${res.status} ${await res.text()}`);
  }
}

/** Trecho presente nos dois prompts de insights (papel do modelo). */
export const INSIGHTS_PROMPT_MARKER = 'consultor financeiro brasileiro';

/** Contexto de insights devolvido pelo core-finance stubado (formato novo, com sinais). */
export const INSIGHTS_CONTEXT_STUB = {
  period: {
    today: '2026-11-18',
    dayOfMonth: 18,
    daysInMonth: 30,
    focus: 'current_month',
    label: 'novembro de 2026 (dia 18 de 30)',
    from: '2026-11-01',
    to: '2026-11-30',
  },
  summary: {
    income: 8000,
    expenses: 5200.5,
    net: 2799.5,
    savingsRatePercent: 35,
    projectedMonthExpenses: 8600,
    avgMonthlyExpenses: 7900,
    monthsOfHistory: 6,
    transactionCount: 84,
  },
  signals: [
    {
      id: 'budget_over:Delivery',
      kind: 'budget_over',
      severity: 'high',
      facts: { category: 'Delivery', spent: 812.4, spentLabel: 'R$ 812,40', limit: 600, limitLabel: 'R$ 600,00' },
      estimatedMonthlySavings: 212.4,
      target: 'budgets',
    },
  ],
};

/** Path do provedor de IA local (LM Studio, API compativel com OpenAI). */
const AI_CHAT_COMPLETIONS_PATH = '/v1/chat/completions';

/**
 * Base do WireMock que faz o papel do LM Studio: a origem de `LMSTUDIO_BASE_URL`
 * (`http://localhost:8088/v1` -> `http://localhost:8088`).
 */
export function aiProviderStubBaseUrl(): string {
  return new URL(process.env.LMSTUDIO_BASE_URL!).origin;
}

function aiGenerateMapping(marker: string, responseJson: string) {
  return {
    priority: 1,
    request: {
      method: 'POST',
      urlPath: AI_CHAT_COMPLETIONS_PATH,
      bodyPatterns: [{ contains: marker }],
    },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: {
        object: 'chat.completion',
        model: 'qwen/qwen3.5-9b',
        choices: [{ index: 0, message: { role: 'assistant', content: responseJson }, finish_reason: 'stop' }],
      },
    },
  };
}

/**
 * Registra todos os stubs de que o ai-service depende:
 * - billing: snapshot com a feature ai_categorization
 * - auth: consentimento com aiProcessing=true
 * - core-finance: contexto de analytics para insights
 * - provedor de IA (LM Studio /v1/chat/completions): respostas determinísticas por tipo de prompt
 */
export async function registerAiServiceStubs(baseUrl: string): Promise<void> {
  await waitForWiremock(baseUrl);

  // billing — feature gate ai_categorization liberado
  await postMapping(baseUrl, {
    request: { method: 'GET', urlPathPattern: '/internal/subscriptions/[^/]+/features' },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: {
        userId: 'integration-user',
        planType: 'PRO',
        effectivePlanType: 'PRO',
        status: 'ACTIVE',
        features: [
          { featureKey: 'ai_categorization', limit: null },
          { featureKey: 'advanced_analytics', limit: null },
        ],
        generatedAt: new Date().toISOString(),
      },
    },
  });

  // auth — consentimento de IA concedido
  await postMapping(baseUrl, {
    request: { method: 'GET', urlPathPattern: '/internal/users/[^/]+/consent' },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: {
        userId: 'integration-user',
        consents: {
          cookiesFunctional: true,
          cookiesAnalytics: true,
          marketingEmails: false,
          aiProcessing: true,
          updatedAt: new Date().toISOString(),
        },
      },
    },
  });

  // core-finance — contexto de analytics com sinais pré-calculados (contrato 1 do plano
  // docs/superpowers/plans/2026-11-18-insights-mais-valor.md)
  await postMapping(baseUrl, {
    request: { method: 'GET', urlPath: '/internal/sync/analytics-context' },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: INSIGHTS_CONTEXT_STUB,
    },
  });

  // IA — insights financeiros. Casa com os dois prompts (com sinais e de primeiros passos).
  // O item com signalId só sobrevive quando o sinal existe no contexto; o de signalId null
  // (dica geral) sempre sobrevive, então todo contexto gera ao menos 1 insight.
  await postMapping(
    baseUrl,
    aiGenerateMapping(
      INSIGHTS_PROMPT_MARKER,
      JSON.stringify([
        {
          signalId: INSIGHTS_CONTEXT_STUB.signals[0].id,
          title: 'Delivery passou do orçamento',
          description: 'Você gastou R$ 812,40 em Delivery, acima do limite de R$ 600,00.',
          action: 'Revise os pedidos de Delivery desta semana.',
          type: 'alert',
          priority: 1,
        },
        {
          signalId: null,
          title: 'Reserva em dia',
          description: 'Mantenha aportes mensais.',
          action: 'Crie uma meta de reserva de emergência.',
          type: 'tip',
          priority: 3,
        },
      ]),
    ),
  );

  // IA — categorização em lote
  await postMapping(
    baseUrl,
    aiGenerateMapping(
      // Abertura do prompt de categorizacao em blocos. Codigos conforme `sampleCategories`
      // (helpers/auth.ts): 1 Alimentação -> 1.1 Restaurantes; 2 Outros -> 2.1 Outros/Não Classificado.
      'classifica transacoes de extrato',
      JSON.stringify([{ i: 0, c: '1.1', conf: 0.9 }]),
    ),
  );

  // IA — extração de transações de texto
  await postMapping(
    baseUrl,
    aiGenerateMapping(
      'extracao de dados',
      JSON.stringify([
        { description: 'PADARIA PAORAO', amount: -25.5, date: '2026-05-10' },
      ]),
    ),
  );
}

/**
 * Snapshot de features do billing só para `userId`. Prioridade 1 vence o stub
 * genérico (`urlPathPattern`, prioridade padrão 5) registrado em registerAiServiceStubs.
 */
export async function stubBillingFeaturesForUser(
  baseUrl: string,
  userId: string,
  featureKeys: string[],
): Promise<void> {
  const planType = featureKeys.length > 0 ? 'PRO' : 'FREE';
  await postMapping(baseUrl, {
    priority: 1,
    request: { method: 'GET', urlPath: `/internal/subscriptions/${userId}/features` },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: {
        userId,
        planType,
        effectivePlanType: planType,
        status: 'ACTIVE',
        features: featureKeys.map((featureKey) => ({ featureKey, limit: null })),
        generatedAt: new Date().toISOString(),
      },
    },
  });
}

/**
 * Contexto de insights no formato do core antigo (sem period e sem signals) só para `userId`.
 * Prioridade 1 vence o stub genérico do contexto novo.
 */
export async function stubLegacyInsightsContextForUser(baseUrl: string, userId: string): Promise<void> {
  await postMapping(baseUrl, {
    priority: 1,
    request: {
      method: 'GET',
      urlPath: '/internal/sync/analytics-context',
      queryParameters: { userId: { equalTo: userId } },
    },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: { summary: {}, subscriptions: [], budgets_variance: [], recent_transactions: [] },
    },
  });
}

export async function stubBillingFailureForUser(baseUrl: string, userId: string): Promise<void> {
  await postMapping(baseUrl, {
    priority: 1,
    request: { method: 'GET', urlPath: `/internal/subscriptions/${userId}/features` },
    response: {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: { message: 'Service Unavailable' },
    },
  });
}

/**
 * Resposta da IA (LM Studio /v1/chat/completions) para prompts que contenham `marker`.
 * Mesma prioridade do stub padrão de insights; o WireMock desempata pelo mapping
 * mais recente, e o marcador único no `context` garante que só o teste dono o use.
 */
export async function stubAiInsightsResponse(baseUrl: string, marker: string, items: unknown): Promise<void> {
  await postMapping(baseUrl, aiGenerateMapping(marker, JSON.stringify(items)));
}

/**
 * Resposta da IA (LM Studio /v1/chat/completions) para a categorização em blocos
 * (`[{ i, c, conf }]`, com `c` = código da subcategoria no prompt), restrita a
 * prompts que contenham `marker` (ex.: uma descrição de transação específica do
 * teste). Mesma prioridade do stub genérico de categorização — o WireMock
 * desempata pelo mapping mais recente, então este stub mais específico vence
 * quando registrado depois de `registerAiServiceStubs`.
 */
export async function stubAiCategorizationResponse(baseUrl: string, marker: string, items: unknown): Promise<void> {
  await postMapping(baseUrl, aiGenerateMapping(marker, JSON.stringify(items)));
}

/**
 * Conta quantas chamadas reais foram feitas ao provedor de IA (LM Studio /v1/chat/completions)
 * cujo corpo contém TODOS os `markers` (AND) — usado para provar que a IA foi (ou não
 * foi) chamada de novo para um usuário, em vez de servir um cache de outro tenant
 * (achado 8). Aceita mais de um marcador para distinguir prompts que compartilham uma
 * frase comum — combine um trecho exclusivo do prompt com a descrição-alvo do teste.
 */
export async function countAiGenerateRequestsContaining(baseUrl: string, markers: string | string[]): Promise<number> {
  const markerList = Array.isArray(markers) ? markers : [markers];
  const res = await fetch(`${baseUrl}/__admin/requests/find`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      method: 'POST',
      urlPath: AI_CHAT_COMPLETIONS_PATH,
      bodyPatterns: markerList.map((marker) => ({ contains: marker })),
    }),
  });
  if (!res.ok) {
    throw new Error(`WireMock requests/find falhou: ${res.status} ${await res.text()}`);
  }
  const body = (await res.json()) as { requests: unknown[] };
  return body.requests.length;
}

/** Consentimento só para `userId`; prioridade 1 vence o stub genérico (aiProcessing=true). */
export async function stubConsentForUser(baseUrl: string, userId: string, aiProcessing: boolean): Promise<void> {
  await postMapping(baseUrl, {
    priority: 1,
    request: { method: 'GET', urlPath: `/internal/users/${userId}/consent` },
    response: {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: {
        userId,
        consents: {
          cookiesFunctional: true,
          cookiesAnalytics: false,
          marketingEmails: false,
          aiProcessing,
          updatedAt: new Date().toISOString(),
        },
      },
    },
  });
}

export async function stubConsentFailureForUser(baseUrl: string, userId: string): Promise<void> {
  await postMapping(baseUrl, {
    priority: 1,
    request: { method: 'GET', urlPath: `/internal/users/${userId}/consent` },
    response: {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
      jsonBody: { message: 'Service Unavailable' },
    },
  });
}
