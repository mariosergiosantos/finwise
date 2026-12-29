import { z } from 'zod';
import { scopeParamSchema } from '../../lib/data-scope';
import { MAX_MONEY_AMOUNT, calendarDateSchema, calendarDateTimeSchema, moneyAmountSchema, paginationSchema } from '../../lib/schemas';

/** Teto da descricao: o texto vai para a lista, o CSV e a busca; 20 mil caracteres quebravam a tela. */
export const MAX_DESCRIPTION_LENGTH = 255;

/** Teto do ano da consulta: acima disso o `Date.UTC` estoura e a consulta dava 500 em vez de 400. */
const MAX_QUERY_YEAR = 2100;

export const listTransactionsSchema = paginationSchema.extend({
  scope: scopeParamSchema,
  month: z.coerce.number().min(1).max(12).optional().describe('Mes da consulta (1-12)'),
  year: z.coerce.number().min(2000).max(MAX_QUERY_YEAR).optional().describe('Ano da consulta'),
  end_month: z.coerce.number().int().min(1).max(12).optional().describe('Mes final de um periodo de varios meses (1-12); exige month, year e end_year'),
  end_year: z.coerce.number().int().min(2000).max(MAX_QUERY_YEAR).optional().describe('Ano final de um periodo de varios meses; exige month, year e end_month'),
  category_id: z.string().uuid().optional().describe('Filtrar por UUID da categoria'),
  sub_category_id: z.string().uuid().optional().describe('Filtrar por UUID da subcategoria'),
  account_id: z.string().uuid().optional().describe('Filtrar por UUID da conta'),
  status: z.enum(['pending', 'confirmed', 'review']).optional().describe('Filtrar por status da transacao'),
  search: z.string().optional().describe('Busca por descricao'),
  type: z.enum(['income', 'expense']).optional().describe('Filtrar por tipo da transacao'),
  include_excluded: z.enum(['true', 'false']).optional().describe('Trazer as transacoes marcadas como fora dos totais (padrao: true); false = so as que contam nos totais'),
  needs_review: z.enum(['true']).optional().describe('Somente sugestoes da IA com baixa confianca, ainda nao confirmadas'),
  sort: z.enum(['date', 'amount', 'description', 'category', 'account']).optional().describe('Campo da ordenacao; padrao: data, da mais recente'),
  order: z.enum(['asc', 'desc']).optional().describe('Direcao da ordenacao; padrao: desc para data e valor, asc para os textos'),
  view: z.enum(['reference', 'purchase', 'invoice']).optional().describe('Como o mes e contado: reference (padrao) = mes em que a fatura do cartao vence (billingMonth), ou o da compra quando nao ha; purchase = data da compra/parcela; invoice = vencimento da fatura, para conferir com o total do banco'),
}).superRefine((query, ctx) => {
  const { month, year, end_month: endMonth, end_year: endYear } = query;
  if (endMonth === undefined && endYear === undefined) return;
  if (endMonth === undefined || endYear === undefined) {
    ctx.addIssue({ code: 'custom', path: [endMonth === undefined ? 'end_month' : 'end_year'], message: 'Informe o mes e o ano do fim do periodo.' });
    return;
  }
  if (month === undefined || year === undefined) {
    ctx.addIssue({ code: 'custom', path: ['month'], message: 'O periodo precisa de mes e ano de inicio.' });
    return;
  }
  if (endYear * 12 + endMonth < year * 12 + month) {
    ctx.addIssue({ code: 'custom', path: ['end_month'], message: 'O fim do periodo nao pode ser antes do inicio.' });
  }
});

export const uploadTransactionSchema = z.object({});

export const transactionSchema = z.object({
  description: z.string().trim().min(1, 'Informe uma descricao.').max(MAX_DESCRIPTION_LENGTH, 'Descricao longa demais (maximo 255 caracteres).').describe('Descricao da transacao'),
  amount: moneyAmountSchema.describe('Valor da transacao (positivo; o sinal vem do tipo)'),
  type: z.enum(['income', 'expense']).describe('Tipo da transacao'),
  categoryId: z.string().uuid().describe('UUID da categoria'),
  subCategoryId: z.string().uuid().nullable().optional().describe('UUID da subcategoria'),
  transactionDate: calendarDateTimeSchema.describe('Data da transacao (YYYY-MM-DD ou YYYY-MM-DDTHH:mm)'),
  billingDate: calendarDateSchema.optional().describe('Vencimento da fatura (YYYY-MM-DD), quando conhecido (ex.: fatura importada). Omitido, ou igual a transactionDate num cartao com ciclo, e calculado pelo fechamento do cartao.'),
  status: z.enum(['pending', 'confirmed', 'review']).default('confirmed').describe('Status da transacao'),
  accountId: z.string().uuid().optional().nullable().describe('UUID da conta vinculada'),
  importedFileId: z.string().uuid().optional().nullable().describe('ID do arquivo importado vinculado'),
});

// Valor do arquivo importado: aceita zero porque o parser pode trazer uma linha "0,00" e ela nao pode
// derrubar o lote inteiro. Negativo nunca: o parser ja devolve o valor absoluto e o sinal vai no `type`.
const importedAmountSchema = z.number().nonnegative().max(MAX_MONEY_AMOUNT);

const bulkTransactionItemSchema = transactionSchema.extend({
  // Linha longa do arquivo nao derruba o lote inteiro: corta no teto (o texto original vem do banco/PDF).
  description: z.string().trim().min(1).transform((value) => value.slice(0, MAX_DESCRIPTION_LENGTH)).describe('Descricao importada (cortada em 255)'),
  amount: importedAmountSchema.describe('Valor importado (zero ou positivo)'),
  categoryId: z.string().uuid().describe('UUID da categoria importada'),
  subCategoryId: z.string().uuid().describe('UUID da subcategoria importada'),
  // Eco da sugestao recebida em /invoices/parse. Se a escolha final for igual a sugestao, a origem
  // e a confianca sao mantidas; se for diferente, e uma correcao do usuario (e vira regra).
  suggestedCategoryId: z.string().uuid().nullable().optional().describe('Categoria sugerida pela IA/regra'),
  suggestedSubCategoryId: z.string().uuid().nullable().optional().describe('Subcategoria sugerida pela IA/regra'),
  categorySource: z.enum(['ai', 'rule', 'provider']).optional().describe('Origem da sugestao'),
  categoryConfidence: z.number().min(0).max(1).optional().describe('Confianca da sugestao'),
});

export const bulkImportedFileSchema = z.object({
  fileName: z.string().min(1),
  fileType: z.string().optional(),
  bank: z.string().optional(),
  totalAmount: z.number().optional(),
  referenceMonth: z.number().int().min(1).max(12).optional(),
  referenceYear: z.number().int().optional(),
});

export const bulkTransactionSchema = z.object({
  transactions: z.array(bulkTransactionItemSchema),
  importedFileId: z.string().uuid().optional().nullable().describe('ID do arquivo importado (aplica-se a todas do lote)'),
  importedFile: bulkImportedFileSchema.optional().describe('Registro do arquivo no historico: criado JUNTO com as transacoes, tudo ou nada (a contagem e calculada aqui)'),
});

const batchIdsSchema = z.array(z.string().uuid()).min(1).max(100).describe('Transacoes selecionadas (ate 100)');

export const batchTransactionsSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('delete'), ids: batchIdsSchema }),
  z.object({
    action: z.literal('categorize'),
    ids: batchIdsSchema,
    categoryId: z.string().uuid(),
    subCategoryId: z.string().uuid(),
  }),
]);

export const importDuplicatesSchema = z.object({
  accountId: z.string().uuid().nullable().optional().describe('Conta do arquivo; sem ela, compara so com o que nao tem conta'),
  billingDate: calendarDateSchema.optional().describe('Vencimento da fatura (YYYY-MM-DD): parcela de compra antiga e comparada pela data em que sera gravada, no mes da fatura'),
  items: z
    .array(
      z.object({
        description: z.string().min(1),
        amount: importedAmountSchema,
        type: z.enum(['income', 'expense']),
        transactionDate: calendarDateTimeSchema,
      }),
    )
    .max(2000),
});

// Zod 4: `.partial()` mantem o `.default()` dos campos; sem este `.extend`, um PUT parcial voltaria
// estes campos para o padrao do create. No update, campo omitido = nao mexer.
export const updateTransactionSchema = transactionSchema.partial().extend({
  // Sem o teto de 255: lancamento antigo pode ter descricao maior e o hub reenvia o texto inteiro em
  // toda edicao. O service recusa so descricao NOVA acima do teto (igual a gravada passa).
  description: z.string().trim().min(1, 'Informe uma descricao.').optional().describe('Descricao da transacao'),
  status: z.enum(['pending', 'confirmed', 'review']).optional().describe('Status da transacao'),
  excludedFromTotals: z.boolean().optional().describe('Fora dos totais: movimento entre contas proprias'),
  billingMonth: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mes da fatura no formato AAAA-MM.').nullable().optional()
    .describe('Mes da fatura escolhido pela pessoa (AAAA-MM), so em cartao de credito. null volta ao calculado; omitido nao mexe.'),
});

export const transferSchema = z
  .object({
    fromAccountId: z.string().uuid().describe('Conta de onde o dinheiro sai'),
    toAccountId: z.string().uuid().describe('Conta para onde o dinheiro vai'),
    amount: moneyAmountSchema.describe('Valor transferido'),
    date: calendarDateSchema.describe('Data da transferencia (YYYY-MM-DD)'),
    description: z.string().trim().max(120).optional().describe('Observacao opcional'),
  })
  .refine((body) => body.fromAccountId !== body.toAccountId, {
    message: 'Escolha duas contas diferentes.',
    path: ['toAccountId'],
  });

export const statsQuerySchema = z.object({
  scope: scopeParamSchema,
  month: z.coerce.number().int().min(1).max(12).optional().describe('Mes de competencia (1-12): o da fatura do cartao ou, sem ela, o da compra; padrao: o atual'),
  year: z.coerce.number().int().min(2000).optional().describe('Ano; padrao: o atual'),
});
