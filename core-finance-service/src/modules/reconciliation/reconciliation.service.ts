import { Prisma } from '@prisma/client';
import { COUNTED_IN_TOTALS } from '../../lib/account-balance';
import { getInternalUserConsent } from '../../lib/auth-service.client';
import { merchantKey } from '../../lib/merchant-key';
import { prisma } from '../../lib/prisma';
import { effectiveCycle } from '../accounts/card-cycle';
import { CategoryService } from '../categories/category.service';
import { transactionCategorizer, type CategorizeOutput } from '../categorization/transaction-categorizer';
import { PARCEL_DAY } from '../transactions/installment-import';
import { invoiceMonthWhere, monthRangeFilter } from '../transactions/invoice-month';
import { matchStatement, type AppRow, type MatchResult, type StatementEntry } from './statement-matcher';
import { readStatement, StatementReadError, type StatementLine } from './statement-reader';

/** Cliente do Prisma ou de uma transacao interativa: a analise roda nos dois. */
type Db = Pick<typeof prisma, 'account' | 'creditCardBill' | 'transaction'>;

export interface PreviewInput {
  userId: string;
  accountId: string;
  /** Mes e ano de VENCIMENTO da fatura (a mesma regra da visao "por fatura"). */
  month: number;
  year: number;
  /** Total da fatura informado pelo usuario, em centavos. */
  statementTotalCents: number | null;
  file: { buffer: Buffer; filename: string };
}

export interface ApplyInput extends PreviewInput {
  /** Linhas do arquivo (numero da linha) a inserir no app. */
  addLines: number[];
  /** Transacoes do app a excluir dos totais. */
  excludeIds: string[];
}

export class ReconciliationError extends Error {
  constructor(
    message: string,
    readonly statusCode: 400 | 404 | 422,
  ) {
    super(message);
    this.name = 'ReconciliationError';
  }
}

const reais = (cents: number) => cents / 100;

function formatDueDate(value: string): string {
  return `${value.slice(8, 10)}/${value.slice(5, 7)}/${value.slice(0, 4)}`;
}

function describeStatement(entry: StatementEntry) {
  return {
    line: entry.line,
    date: entry.date,
    description: entry.description,
    amount: reais(entry.amountCents),
    type: entry.type,
    installmentNumber: entry.installmentNumber,
    installmentsTotal: entry.installmentsTotal,
    cardLast4: entry.cardLast4,
  };
}

function describeApp(row: AppRow) {
  return {
    id: row.id,
    date: row.date,
    description: row.description,
    amount: reais(row.amountCents),
    type: row.type,
    source: row.source,
    installmentNumber: row.installmentNumber,
    installmentsTotal: row.installmentsTotal,
  };
}

/**
 * Compra positiva / credito negativo e a convencao dos bancos; o total informado decide quando o arquivo vem invertido.
 * O total fecha pelo liquido ou pela soma so das compras: o Itau nao desconta o cashback do total da fatura.
 * Compra que falte no arquivo continua impedindo o fechamento pelas duas contas.
 */
function pickOrientation(lines: StatementLine[], expectedCents: number | null): { invert: boolean; ok: boolean } {
  if (expectedCents === null) return { invert: false, ok: false };
  const positive = lines.reduce((sum, line) => sum + Math.max(line.signedCents, 0), 0);
  const negative = lines.reduce((sum, line) => sum + Math.max(-line.signedCents, 0), 0);
  // O liquido vem primeiro: e a conta mais exigente.
  if (positive - negative === expectedCents) return { invert: false, ok: true };
  if (negative - positive === expectedCents) return { invert: true, ok: true };
  if (positive === expectedCents) return { invert: false, ok: true };
  if (negative === expectedCents) return { invert: true, ok: true };
  return { invert: false, ok: false };
}

function mostFrequent(values: string[]): string | null {
  const counts = new Map<string, number>();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
}

/**
 * Parcela de compra antiga chega no arquivo com a data da compra original, mas no app a parcela fica no mes de
 * fechamento da fatura (como o Open Finance grava). Usa a data das outras parcelas da mesma fatura; sem nenhuma,
 * o dia 24 do mes anterior ao vencimento.
 */
function installmentDate(rows: AppRow[], dueMonth: number, dueYear: number): Date {
  const existing = mostFrequent(rows.filter((row) => row.installmentNumber !== null).map((row) => row.date));
  if (existing) return new Date(`${existing}T00:00:00Z`);

  const previous = dueMonth === 1 ? { month: 12, year: dueYear - 1 } : { month: dueMonth - 1, year: dueYear };
  return new Date(Date.UTC(previous.year, previous.month - 1, PARCEL_DAY));
}

export class ReconciliationService {
  private readonly categories = new CategoryService();

  async preview(input: PreviewInput) {
    return (await this.analyze(prisma, input)).preview;
  }

  private async analyze(db: Db, input: PreviewInput) {
    const { userId, accountId, month, year } = input;

    const account = await db.account.findFirst({
      where: { id: accountId, userId },
      select: { id: true, name: true, type: true, closingDay: true, dueDay: true, closeDate: true, dueDate: true },
    });
    if (!account) throw new ReconciliationError('Conta não encontrada.', 404);
    if (account.type !== 'credit_card') {
      throw new ReconciliationError('A conciliação vale só para contas de cartão de crédito.', 400);
    }

    const statement = readStatement(input.file.buffer, input.file.filename, { dueMonth: month, dueYear: year });

    if (statement.dueDate && (Number(statement.dueDate.slice(0, 4)) !== year || Number(statement.dueDate.slice(5, 7)) !== month)) {
      throw new ReconciliationError(
        `O arquivo é da fatura que vence em ${formatDueDate(statement.dueDate)}, mas você escolheu ${String(month).padStart(2, '0')}/${year}.`,
        422,
      );
    }

    const range = monthRangeFilter(year, month);
    const bills = await db.creditCardBill.findMany({
      where: { accountId, dueDate: range },
      select: { id: true, totalAmount: true },
    });
    const bankTotalCents = bills.length > 0 ? Math.round(bills.reduce((sum, bill) => sum + Number(bill.totalAmount), 0) * 100) : null;

    const expected =
      input.statementTotalCents !== null
        ? { cents: input.statementTotalCents, source: 'informado' as const }
        : statement.declaredTotalCents !== null
          ? { cents: statement.declaredTotalCents, source: 'arquivo' as const }
          : bankTotalCents !== null
            ? { cents: bankTotalCents, source: 'banco' as const }
            : null;

    const orientation = pickOrientation(statement.lines, expected?.cents ?? null);
    const entries: StatementEntry[] = statement.lines.map((line) => {
      const signed = orientation.invert ? -line.signedCents : line.signedCents;
      return { ...line, type: signed >= 0 ? 'expense' : 'income', amountCents: Math.abs(signed) };
    });
    const sumOf = (type: StatementEntry['type']) => entries.reduce((sum, entry) => sum + (entry.type === type ? entry.amountCents : 0), 0);
    const purchasesCents = sumOf('expense');
    const creditsCents = sumOf('income');
    const netCents = purchasesCents - creditsCents;

    // totals-filter: nao-se-aplica (confere com o papel do banco, que traz a compra e o estorno no valor cheio)
    const stored = await db.transaction.findMany({
      where: { userId, accountId, ...COUNTED_IN_TOTALS, AND: [invoiceMonthWhere(range!)] },
      select: {
        id: true,
        description: true,
        amount: true,
        type: true,
        source: true,
        transactionDate: true,
        installmentNumber: true,
        installmentsTotal: true,
      },
    });
    const rows: AppRow[] = stored.map((row) => ({
      id: row.id,
      date: row.transactionDate.toISOString().slice(0, 10),
      description: row.description,
      amountCents: Math.round(Number(row.amount) * 100),
      type: row.type === 'income' ? 'income' : 'expense',
      source: row.source,
      installmentNumber: row.installmentNumber,
      installmentsTotal: row.installmentsTotal,
    }));
    const appNetCents = rows.reduce((sum, row) => sum + (row.type === 'expense' ? row.amountCents : -row.amountCents), 0);

    const result = matchStatement(entries, rows);

    const preview = {
      account: { id: account.id, name: account.name },
      file: {
        name: input.file.filename,
        dueDate: statement.dueDate,
        lineCount: statement.lines.length,
        ignored: statement.ignored,
      },
      totals: {
        file: reais(netCents),
        purchases: reais(purchasesCents),
        credits: reais(creditsCents),
        app: reais(appNetCents),
        bank: bankTotalCents === null ? null : reais(bankTotalCents),
        expected: expected === null ? null : reais(expected.cents),
        expectedSource: expected?.source ?? null,
        // Quanto da fatura ainda nao esta no app (positivo) ou sobra nele (negativo).
        difference: reais(netCents - appNetCents),
      },
      integrity: {
        checked: expected !== null,
        ok: expected !== null && orientation.ok,
        message:
          expected === null
            ? 'Sem total da fatura para conferir a leitura do arquivo. Informe o total para liberar a correção.'
            : orientation.ok
              ? null
              : 'A soma das linhas lidas não fecha com o total da fatura: o arquivo pode estar incompleto ou ter sido lido errado. Nada será alterado.',
      },
      counts: {
        matched: result.matched.length,
        probable: result.probable.length,
        missing: result.missing.length,
        extra: result.extra.length,
      },
      probable: result.probable.map((pair) => ({ statement: describeStatement(pair.statement), app: describeApp(pair.app) })),
      missing: result.missing.map(describeStatement),
      extra: result.extra.map(describeApp),
    };

    return { preview, result, rows, account, billId: bills[0]?.id ?? null };
  }

  /**
   * Aplica as correcoes que o usuario confirmou. O servidor REFAZ a analise com o arquivo enviado: so aceita inserir
   * linhas que estao faltando e excluir transacoes que sobram (ou os dois lados de um "provavel"), nunca o que o
   * cliente mandar. Reaplicar e inofensivo: o que ja foi resolvido deixa de aparecer na analise e vai para `skipped`.
   */
  async apply(input: ApplyInput) {
    if (input.addLines.length === 0 && input.excludeIds.length === 0) {
      throw new ReconciliationError('Escolha ao menos uma correção para aplicar.', 400);
    }

    // A IA pode demorar e e externa: categoriza ANTES de abrir a transacao (e de pegar o lock da fatura).
    const categories = await this.categorizeSelection(input);

    const outcome = await prisma.$transaction(
      async (tx) => {
        // Duas aplicacoes simultaneas na mesma fatura nao podem inserir a mesma linha duas vezes.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`reconciliation:${input.accountId}:${input.year}-${input.month}`}))`;

        const analysis = await this.analyze(tx, input);
        if (!analysis.preview.integrity.ok) {
          throw new ReconciliationError(analysis.preview.integrity.message ?? 'Não foi possível confirmar a leitura do arquivo.', 422);
        }

        const { result } = analysis;
        const addable = new Map<number, StatementEntry>();
        for (const entry of result.missing) addable.set(entry.line, entry);
        for (const pair of result.probable) addable.set(pair.statement.line, pair.statement);
        const excludable = new Set<string>([...result.extra.map((row) => row.id), ...result.probable.map((pair) => pair.app.id)]);

        const toAdd = [...new Set(input.addLines)].flatMap((line) => addable.get(line) ?? []);
        const toExclude = [...new Set(input.excludeIds)].filter((id) => excludable.has(id));
        const skipped = {
          lines: input.addLines.filter((line) => !addable.has(line)),
          ids: input.excludeIds.filter((id) => !excludable.has(id)),
        };

        let importedFileId: string | null = null;
        if (toAdd.length > 0) {
          importedFileId = await this.insertLines(tx, input, analysis, toAdd, categories);
        }
        if (toExclude.length > 0) {
          await tx.transaction.updateMany({
            where: { id: { in: toExclude }, userId: input.userId, accountId: input.accountId },
            // Decisao do usuario na tela de conciliacao (linha que sobra), nao um pagamento de fatura.
            data: { excludedFromTotals: true, exclusionReason: 'manual' },
          });
        }

        return { added: toAdd.length, excluded: toExclude.length, skipped, importedFileId };
      },
      { timeout: 30_000 },
    );

    // Estado depois das correcoes, para a tela mostrar o que ainda resta.
    const { preview } = await this.analyze(prisma, input);
    return { ...outcome, preview };
  }

  /**
   * Categoria das linhas que vao ser inseridas, por numero da linha: regras que a pessoa ensinou e, so se o
   * processamento por IA estiver permitido nas configuracoes de privacidade (e o plano tiver o recurso), a IA.
   * Falha ou recusa nunca impede a correcao: a linha entra sem categoria.
   */
  private async categorizeSelection(input: ApplyInput): Promise<Map<number, CategorizeOutput>> {
    const result = new Map<number, CategorizeOutput>();
    if (input.addLines.length === 0) return result;

    // O servidor decide quais linhas entram (as mesmas do apply); aqui so uma previa, sem gravar.
    const { preview, result: match } = await this.analyze(prisma, input);
    if (!preview.integrity.ok) return result;

    const addable = new Map<number, StatementEntry>();
    for (const entry of match.missing) addable.set(entry.line, entry);
    for (const pair of match.probable) addable.set(pair.statement.line, pair.statement);
    const lines = [...new Set(input.addLines)].flatMap((line) => addable.get(line) ?? []);
    if (lines.length === 0) return result;

    const categories = await this.categories.findAllForCategorization(input.userId);
    const items = lines.map((line) => ({ description: line.description, amount: line.amountCents, type: line.type, date: line.date }));

    // Mesma regra do app: sem registro de consentimento vale o padrao (permitido); recusa explicita, ou falha em
    // consultar, deixa a descricao fora do provedor de IA e usa so as regras.
    let aiAllowed = false;
    try {
      aiAllowed = (await getInternalUserConsent(input.userId))?.aiProcessing !== false;
    } catch {
      aiAllowed = false;
    }

    const outputs: Array<CategorizeOutput | undefined> = aiAllowed
      ? await transactionCategorizer.categorize(input.userId, items, categories)
      : lines.map(() => undefined);
    if (!aiAllowed) {
      for (const [index, output] of await transactionCategorizer.resolveRules(input.userId, items, categories)) outputs[index] = output;
    }

    lines.forEach((line, index) => {
      const output = outputs[index];
      if (output?.categoryId && output.source) result.set(line.line, output);
    });
    return result;
  }

  private async insertLines(
    tx: Prisma.TransactionClient,
    input: ApplyInput,
    analysis: Awaited<ReturnType<ReconciliationService['analyze']>>,
    lines: StatementEntry[],
    categories: Map<number, CategorizeOutput>,
  ): Promise<string> {
    const { userId, accountId, month, year } = input;

    const netCents = lines.reduce((sum, line) => sum + (line.type === 'expense' ? line.amountCents : -line.amountCents), 0);
    const importedFile = await tx.importedFile.create({
      data: {
        userId,
        fileName: input.file.filename,
        fileType: 'conciliacao',
        status: 'completed',
        transactionsCount: lines.length,
        bank: analysis.account.name,
        totalAmount: reais(netCents),
        referenceMonth: month,
        referenceYear: year,
      },
    });

    const parcelDate = installmentDate(analysis.rows, month, year);
    const billingDate = new Date(Date.UTC(year, month - 1, 1));
    // A fatura escolhida e a do vencimento, que e o mes de competencia. Sem ciclo no cartao, fica nulo.
    const cycle = effectiveCycle(analysis.account);
    const billingMonth = cycle ? billingDate : null;

    await tx.transaction.createMany({
      data: lines.map((line) => {
        const category = categories.get(line.line);
        return {
          userId,
          accountId,
          description: line.description,
          amount: reais(line.amountCents),
          type: line.type,
          status: 'confirmed' as const,
          source: 'statement' as const,
          // Parcela vem com a data da compra original; no app ela fica no mes da fatura.
          transactionDate: line.installmentNumber !== null ? parcelDate : new Date(`${line.date}T00:00:00Z`),
          ...(line.installmentNumber !== null ? { purchaseDate: new Date(`${line.date}T00:00:00Z`) } : {}),
          billingDate,
          billingMonth,
          billId: analysis.billId,
          installmentNumber: line.installmentNumber,
          installmentsTotal: line.installmentsTotal,
          merchantKey: merchantKey(line.description),
          importedFileId: importedFile.id,
          ...(category?.categoryId && category.source
            ? {
                categoryId: category.categoryId,
                subCategoryId: category.subCategoryId ?? null,
                categorySource: category.source,
                categoryConfidence: category.confidence,
              }
            : {}),
        };
      }),
    });

    return importedFile.id;
  }
}

export const reconciliationService = new ReconciliationService();
export { StatementReadError };
export type { MatchResult };
