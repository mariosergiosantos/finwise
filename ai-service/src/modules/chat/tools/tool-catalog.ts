import { z } from 'zod';
import { FEATURE_KEYS, type FeatureKey } from '../../../lib/feature-keys';

/**
 * Catalogo de ferramentas que a IA pode chamar no chat. Cada uma e declarativa: um endpoint de
 * consulta (somente leitura) nos servicos de dados e o schema dos argumentos.
 *
 * Os schemas sao `.strict()` e NUNCA tem `userId` nem `scope`: esses vem do JWT do usuario e do
 * pedido do front, injetados pelo executor. Um argumento desconhecido, inclusive um `userId`
 * inventado pelo modelo, e recusado.
 */
export interface ToolSpec {
  name: string;
  description: string;
  schema: z.ZodObject;
  path: string;
  /** Feature do plano exigida para oferecer a ferramenta. */
  requiredFeature?: FeatureKey;
}

const PERIODS = ['current_month', 'last_month', 'last_3_months', 'last_6_months', 'year_to_date', 'last_12_months', 'custom'] as const;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

const periodFields = {
  // Sem padrao: o core trata datas sem periodo como "custom" e usa o mes atual quando nada vem.
  period: z
    .enum(PERIODS)
    .optional()
    .describe(
      'Período em meses fechados que INCLUEM o mês atual: last_3_months = mês atual + 2 anteriores. Padrão: mês atual. Para meses específicos (ex.: "julho a outubro") ou "últimos N dias", use "custom" com from/to (máx. 24 meses). Em meses inteiros, compra no cartão conta no mês em que a fatura vence; em intervalo parcial, na data da compra.',
    ),
  from: day.optional().describe('Início (YYYY-MM-DD). Só com period=custom; não combine com outro período.'),
  to: day.optional().describe('Fim inclusivo (YYYY-MM-DD). Só com period=custom; não combine com outro período.'),
};

const transactionFilters = {
  type: z.enum(['income', 'expense']).optional().describe('income = receitas, expense = despesas. Omita para os dois.'),
  category: z.string().trim().min(1).max(60).optional().describe('Nome da categoria ou subcategoria (ex.: "Alimentação"). Em dúvida, consulte list_categories.'),
  account: z.string().trim().min(1).max(60).optional().describe('Nome da conta ou cartão.'),
  text: z.string().trim().min(1).max(40).optional().describe('Trecho da descrição (ex.: "ifood", "uber").'),
};

const strict = <T extends z.ZodRawShape>(shape: T) => z.object(shape).strict();

export const TOOL_CATALOG: ToolSpec[] = [
  {
    name: 'get_financial_overview',
    description:
      'Visão geral de um período: receitas, despesas, saldo, taxa de poupança, maiores categorias de gasto, orçamentos estourados, metas e saldos das contas. Use como ponto de partida em perguntas amplas ("como estou financeiramente?", "resumo do mês").',
    schema: strict({ ...periodFields }),
    path: '/internal/ai-tools/overview',
  },
  {
    name: 'search_transactions',
    description:
      'Lista transações individuais (as mais recentes ou as maiores) com filtros. Devolve também o total e a contagem do filtro completo (os totais já descontam estornos). `refunded` num item é quanto dele voltou: o gasto real é `amount` menos `refunded`. Use para "quais foram", "maior gasto", "últimas compras no mercado". Para somas agrupadas use aggregate_transactions.',
    schema: strict({
      ...periodFields,
      ...transactionFilters,
      minAmount: z.number().nonnegative().optional().describe('Valor mínimo em reais.'),
      maxAmount: z.number().nonnegative().optional().describe('Valor máximo em reais.'),
      sortBy: z.enum(['date_desc', 'amount_desc', 'amount_asc']).default('date_desc').describe('Ordenação: mais recentes, maiores ou menores valores.'),
      limit: z.number().int().min(1).max(100).default(10).describe('Quantidade de itens (máx. 100). Se a pessoa pedir a lista completa, use 100.'),
    }),
    path: '/internal/ai-tools/transactions/search',
  },
  {
    name: 'aggregate_transactions',
    description:
      'Soma e agrupa transações por categoria, subcategoria, conta, mês, estabelecimento ou dono. O mês de uma compra no cartão é aquele em que a fatura vence (em intervalo parcial, o da data da compra). Use para "quanto gastei em X", "para onde vai meu dinheiro", evolução mensal e comparação com o período anterior. Os valores (totais, percentuais, variações) já vêm calculados: não refaça contas.',
    schema: strict({
      ...periodFields,
      ...transactionFilters,
      groupBy: z.enum(['category', 'subcategory', 'account', 'month', 'merchant', 'owner']).describe('Como agrupar. "month" mostra a evolução mês a mês; "owner" separa por membro da família.'),
      topN: z.number().int().min(1).max(20).default(10).describe('Quantos grupos mostrar (o resto vira "Outros").'),
      compareWithPreviousPeriod: z.boolean().default(false).describe('Compara com o período imediatamente anterior, de mesma duração.'),
    }),
    path: '/internal/ai-tools/transactions/aggregate',
  },
  {
    name: 'list_categories',
    description: 'Lista as categorias e subcategorias disponíveis. Use quando precisar do nome exato de uma categoria antes de filtrar.',
    schema: strict({ kind: z.enum(['income', 'expense']).optional().describe('Só categorias de receita ou de despesa.') }),
    path: '/internal/ai-tools/categories',
  },
  {
    name: 'get_budgets_status',
    description: 'Orçamentos por categoria em um mês (compra no cartão conta no mês em que a fatura vence): limite, gasto, saldo restante, percentual usado e se estourou. Padrão: mês atual.',
    schema: strict({
      month: z.number().int().min(1).max(12).optional().describe('Mês (1-12). Padrão: atual.'),
      year: z.number().int().min(2000).max(2100).optional().describe('Ano. Padrão: atual.'),
    }),
    path: '/internal/ai-tools/budgets',
  },
  {
    name: 'get_goals',
    description: 'Metas financeiras: alvo, valor atual, percentual, prazo, quanto falta e o aporte mensal necessário para cumpri-las.',
    schema: strict({ status: z.enum(['active', 'completed', 'archived']).optional().describe('Padrão: ativas e concluídas.') }),
    path: '/internal/ai-tools/goals',
  },
  {
    name: 'get_accounts',
    description:
      'Contas bancárias e cartões com saldo atual, e o saldo total em conta e a dívida total nos cartões. Conta do tipo investment guarda só o CAIXA; o valor investido está em get_investments e não deve ser somado a esse saldo.',
    schema: strict({}),
    path: '/internal/ai-tools/accounts',
  },
  {
    name: 'get_credit_card_statement',
    description:
      'Cartões de crédito: limite, limite usado, última fatura fechada, estimativa da fatura aberta (cartões conectados ao banco) e total de compras da fatura que vence no mês corrente. Use para "qual minha fatura", "quanto já gastei no cartão".',
    schema: strict({ account: z.string().trim().min(1).max(60).optional().describe('Nome do cartão. Omita para todos.') }),
    path: '/internal/ai-tools/credit-cards',
  },
  {
    name: 'get_recurring_expenses',
    description: 'Lançamentos fixos e parcelados ativos (aluguel, assinaturas, parcelas), com próximo vencimento e total mensal comprometido.',
    schema: strict({}),
    path: '/internal/ai-tools/recurring',
  },
  {
    name: 'get_investments',
    description:
      'Carteira de investimentos: total investido, valor atual, rentabilidade, alocação (por tipo ou instituição) e maiores posições. É separada do saldo das contas (get_accounts), incluindo contas de investimento, que mostram só o caixa.',
    schema: strict({ groupBy: z.enum(['type', 'institution']).default('type').describe('Como agrupar a alocação.') }),
    path: '/internal/ai-tools/investments',
    requiredFeature: FEATURE_KEYS.WEALTH_MANAGEMENT,
  },
  {
    name: 'get_financings',
    description: 'Financiamentos e empréstimos: dívida total, parcela mensal, parcelas restantes, juros e progresso de cada um.',
    schema: strict({ status: z.enum(['active', 'paid_off', 'cancelled']).default('active').describe('Padrão: ativos.') }),
    path: '/internal/ai-tools/financings',
    requiredFeature: FEATURE_KEYS.WEALTH_MANAGEMENT,
  },
];

export interface ToolAvailability {
  /** Features do plano do usuario (vindas do billing). */
  features: ReadonlySet<string>;
}

/** Ferramentas que ESTE usuario pode usar: o plano filtra o catalogo. */
export function buildToolsFor({ features }: ToolAvailability): ToolSpec[] {
  return TOOL_CATALOG.filter((tool) => !tool.requiredFeature || features.has(tool.requiredFeature));
}

/** JSON Schema dos argumentos para o provedor de IA (campos com default ficam opcionais). */
export function toToolDefinition(tool: ToolSpec) {
  const { $schema: _ignored, ...parameters } = z.toJSONSchema(tool.schema, { io: 'input' }) as Record<string, unknown>;
  return { name: tool.name, description: tool.description, parameters };
}
