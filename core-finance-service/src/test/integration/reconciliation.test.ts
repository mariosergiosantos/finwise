import type { FastifyInstance } from 'fastify';
import type { PrismaClient } from '@prisma/client';
import {
  resetIntegrationDatabase,
  startIntegrationRuntime,
  stopIntegrationRuntime,
  WIREMOCK_URL,
} from './helpers/runtime';
import { authHeader, makeUser, seedSystemCategories } from './helpers/auth';
import { freeFeatures, proFeatures, resetWiremock, stubAiCategorize, stubAuthConsent, stubBillingFeatures } from './helpers/wiremock';
import { buildXlsx, excelSerial, type SheetCell } from '../helpers/xlsx-builder';

let app: FastifyInstance;
let prisma: PrismaClient;

beforeAll(async () => {
  ({ app, prisma } = await startIntegrationRuntime());
});

afterAll(async () => {
  await stopIntegrationRuntime();
});

beforeEach(async () => {
  await resetIntegrationDatabase(prisma);
  await resetWiremock(WIREMOCK_URL);
});

const BOUNDARY = 'recon-boundary-7788';

/** Campos antes ou depois do arquivo: a rota le todas as partes. */
function multipart(fields: Record<string, string>, file?: { name: string; content: Buffer }): Buffer {
  const parts: Buffer[] = [];
  for (const [name, value] of Object.entries(fields)) {
    parts.push(Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  }
  if (file) {
    parts.push(
      Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: application/octet-stream\r\n\r\n`),
      file.content,
      Buffer.from('\r\n'),
    );
  }
  parts.push(Buffer.from(`--${BOUNDARY}--\r\n`));
  return Buffer.concat(parts);
}

const sheet = (rows: SheetCell[][]) =>
  buildXlsx([
    [null, 'Cartão', null, null, null, null, 'Valor', null, 'Vencimento'],
    [null, 'Cartão', null, null, null, null, 150, null, excelSerial('2026-11-03')],
    [null, 'Data', 'Lançamento', 'Parcelamento', 'Valor'],
    ...rows,
  ]);

async function seedCard(userId: string) {
  const cats = await seedSystemCategories(prisma);
  const card = await prisma.account.create({ data: { userId, name: 'Cartão Itaú', type: 'credit_card' } });
  const bill = await prisma.creditCardBill.create({
    data: { userId, accountId: card.id, externalId: 'bill-nov', dueDate: new Date('2026-11-03'), totalAmount: 150 },
  });
  const tx = (description: string, amount: number, date: string, extra: Record<string, unknown> = {}) => ({
    userId,
    accountId: card.id,
    description,
    amount,
    type: 'expense' as const,
    categoryId: cats.parentId,
    transactionDate: new Date(date),
    billingDate: new Date('2026-11-01'),
    billId: bill.id,
    status: 'confirmed' as const,
    source: 'open_finance' as const,
    ...extra,
  });
  return { card, bill, tx, cats };
}

async function post(path: 'preview' | 'apply', token: string, fields: Record<string, string>, file?: { name: string; content: Buffer }) {
  return app.inject({
    method: 'POST',
    url: `/transactions/reconciliation/${path}`,
    headers: { ...authHeader(token), 'content-type': `multipart/form-data; boundary=${BOUNDARY}` },
    payload: multipart(fields, file),
  });
}

const preview = (token: string, fields: Record<string, string>, file?: { name: string; content: Buffer }) => post('preview', token, fields, file);
const apply = (token: string, fields: Record<string, string>, file?: { name: string; content: Buffer }) => post('apply', token, fields, file);

describe('Jornada: conciliar a fatura do cartão com o arquivo do banco', () => {
  it('compara com o banco real, aponta o que falta e o que sobra, sem gravar nada', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const { card, tx } = await seedCard(user.userId);
    await prisma.transaction.createMany({
      data: [
        tx('PADARIA CENTRAL SAO PAULO', 50, '2026-10-25'),
        tx('COMPRA SO NO APP', 9.99, '2026-10-20', { externalId: 'ext-1' }),
        // Pagamento da fatura: fora dos totais, nunca entra na comparacao.
        tx('Pagamento recebido', 500, '2026-10-03', { type: 'income', excludedFromTotals: true }),
      ],
    });
    const before = await prisma.transaction.count();

    const res = await preview(
      user.token,
      { accountId: card.id, month: '11', year: '2026' },
      {
        name: 'fatura.xlsx',
        content: sheet([
          [null, excelSerial('2026-10-25'), 'Padaria Central Sao Paulo Bra', null, 50],
          [null, excelSerial('2025-08-17'), 'Samsung No Itau Sao Paulo Bra', 'Parcela 15 de 21', 100],
        ]),
      },
    );

    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.counts).toEqual({ matched: 1, probable: 0, missing: 1, extra: 1 });
    expect(body.missing[0]).toMatchObject({ description: 'Samsung No Itau Sao Paulo Bra', amount: 100, installmentNumber: 15 });
    expect(body.extra[0]).toMatchObject({ description: 'COMPRA SO NO APP', amount: 9.99 });
    expect(body.totals).toMatchObject({ file: 150, app: 59.99, bank: 150, difference: 90.01 });
    expect(body.integrity.ok).toBe(true);
    expect(await prisma.transaction.count()).toBe(before);
  });

  it('aceita CSV, campos depois do arquivo e total informado pelo usuário', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const { card, tx } = await seedCard(user.userId);
    await prisma.transaction.createMany({ data: [tx('MERCADO BOM', 30, '2026-10-10')] });

    const payload = Buffer.concat([
      Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="file"; filename="f.csv"\r\n\r\n`),
      Buffer.from('Data;Descrição;Valor\n10/10/2026;Mercado Bom;30,00\n\r\n', 'utf-8'),
      Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="accountId"\r\n\r\n${card.id}\r\n`),
      Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="month"\r\n\r\n11\r\n`),
      Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="year"\r\n\r\n2026\r\n`),
      Buffer.from(`--${BOUNDARY}\r\nContent-Disposition: form-data; name="statementTotal"\r\n\r\n30,00\r\n`),
      Buffer.from(`--${BOUNDARY}--\r\n`),
    ]);
    const res = await app.inject({
      method: 'POST',
      url: '/transactions/reconciliation/preview',
      headers: { ...authHeader(user.token), 'content-type': `multipart/form-data; boundary=${BOUNDARY}` },
      payload,
    });

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ counts: { matched: 1, missing: 0, extra: 0 }, totals: { expectedSource: 'informado' } });
  });

  it('não deixa usar o cartão de outro usuário (404) nem conta que não é cartão (400)', async () => {
    const owner = makeUser(app);
    const intruder = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, intruder.userId, proFeatures());
    const { card } = await seedCard(owner.userId);
    const checking = await prisma.account.create({ data: { userId: intruder.userId, name: 'Corrente', type: 'checking' } });
    const file = { name: 'fatura.xlsx', content: sheet([[null, excelSerial('2026-10-25'), 'Padaria', null, 150]]) };

    expect((await preview(intruder.token, { accountId: card.id, month: '11', year: '2026' }, file)).statusCode).toBe(404);
    expect((await preview(intruder.token, { accountId: checking.id, month: '11', year: '2026' }, file)).statusCode).toBe(400);
  });

  it('rejeita arquivo ilegível (422 com a linha), mês diferente do arquivo (422) e campos inválidos (400)', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const { card } = await seedCard(user.userId);
    const fields = { accountId: card.id, month: '11', year: '2026' };

    const badDate = await preview(user.token, fields, {
      name: 'f.csv',
      content: Buffer.from('Data;Descricao;Valor\n31/02/2026;Ruim;1,00\n'),
    });
    expect(badDate.statusCode).toBe(422);
    expect(badDate.json()).toMatchObject({ line: 2 });

    const wrongMonth = await preview(user.token, { ...fields, month: '12' }, {
      name: 'fatura.xlsx',
      content: sheet([[null, excelSerial('2026-10-25'), 'Padaria', null, 150]]),
    });
    expect(wrongMonth.statusCode).toBe(422);
    expect(wrongMonth.json().message).toContain('03/11/2026');

    expect((await preview(user.token, { ...fields, month: '13' }, { name: 'f.csv', content: Buffer.from('x') })).statusCode).toBe(400);
    expect((await preview(user.token, { ...fields, statementTotal: 'abc' }, { name: 'f.csv', content: Buffer.from('x') })).statusCode).toBe(400);
    expect((await preview(user.token, fields)).statusCode).toBe(400);
  });

  it('exige autenticação (401) e o recurso de importação do plano (402 no plano gratuito)', async () => {
    const anonymous = await app.inject({ method: 'POST', url: '/transactions/reconciliation/preview' });
    expect(anonymous.statusCode).toBe(401);

    const free = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, free.userId, freeFeatures());
    const res = await preview(free.token, { accountId: '00000000-0000-0000-0000-000000000000', month: '11', year: '2026' }, { name: 'f.csv', content: Buffer.from('x') });
    expect(res.statusCode).toBe(402);
  });
});


describe('Jornada: aplicar as correções da conciliação', () => {
  const fatura = () => ({
    name: 'fatura.xlsx',
    content: sheet([
      [null, excelSerial('2026-10-25'), 'Padaria Central Sao Paulo Bra', null, 50],
      [null, excelSerial('2025-08-17'), 'Samsung No Itau Sao Paulo Bra', 'Parcela 15 de 21', 100],
    ]),
  });
  // Resumo (2 linhas) + cabecalho: a 1a compra e a linha 4 e a Samsung, a 5.
  const SAMSUNG = '5';

  async function setup() {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const seeded = await seedCard(user.userId);
    await prisma.transaction.createMany({
      data: [
        seeded.tx('PADARIA CENTRAL SAO PAULO', 50, '2026-10-25'),
        seeded.tx('COMPRA SO NO APP', 9.99, '2026-10-20'),
        seeded.tx('OUTRA PARCELA', 30, '2026-10-24', { installmentNumber: 2, installmentsTotal: 3 }),
      ],
    });
    return { user, ...seeded };
  }

  it('insere o que falta (aparece na fatura e fecha o total), exclui o que sobra e é idempotente', async () => {
    const { user, card, bill } = await setup();
    const fields = { accountId: card.id, month: '11', year: '2026', addLines: `[${SAMSUNG}]` };
    const extra = (await prisma.transaction.findFirstOrThrow({ where: { description: 'COMPRA SO NO APP' } })).id;

    const res = await apply(user.token, { ...fields, excludeIds: JSON.stringify([extra]) }, fatura());

    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ added: 1, excluded: 1, skipped: { lines: [], ids: [] } });

    const created = await prisma.transaction.findFirstOrThrow({ where: { source: 'statement' } });
    expect(created).toMatchObject({
      userId: user.userId, accountId: card.id, billId: bill.id, installmentNumber: 15, installmentsTotal: 21, status: 'confirmed',
    });
    expect(Number(created.amount)).toBe(100);
    expect(created.transactionDate.toISOString().slice(0, 10)).toBe('2026-10-24');
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: extra } })).excludedFromTotals).toBe(true);

    // A fatura em "Mes por fatura" agora soma o que o arquivo informa.
    const summary = await app.inject({
      method: 'GET', url: `/transactions/summary?month=11&year=2026&account_id=${card.id}&view=invoice`, headers: authHeader(user.token),
    });
    expect(summary.json()).toMatchObject({ invoiceBankTotal: 150 });

    // Reaplicar nao duplica: a linha ja esta no app e a exclusao ja foi feita.
    const again = await apply(user.token, { ...fields, excludeIds: JSON.stringify([extra]) }, fatura());
    expect(again.json()).toMatchObject({ added: 0, excluded: 0, skipped: { lines: [Number(SAMSUNG)], ids: [extra] } });
    expect(await prisma.transaction.count({ where: { source: 'statement' } })).toBe(1);
  });

  it('categoriza com IA as linhas inseridas (origem e confiança gravadas) quando o consentimento permite', async () => {
    const { user, card, cats } = await setup();
    await stubAuthConsent(WIREMOCK_URL, user.userId, true);
    await stubAiCategorize(WIREMOCK_URL, [
      { categoryId: cats.parentId, subCategoryId: cats.subId, categoryName: 'Alimentacao', subCategoryName: 'Restaurantes', confidence: 0.9, source: 'ai' },
    ]);

    const res = await apply(user.token, { accountId: card.id, month: '11', year: '2026', addLines: `[${SAMSUNG}]` }, fatura());

    expect(res.json()).toMatchObject({ added: 1 });
    const created = await prisma.transaction.findFirstOrThrow({ where: { source: 'statement' } });
    expect(created).toMatchObject({ categoryId: cats.parentId, subCategoryId: cats.subId, categorySource: 'ai' });
    expect(Number(created.categoryConfidence)).toBeCloseTo(0.9);
  });

  it('com a IA recusada nas configurações de privacidade, a linha entra sem categoria (nada vai ao provedor)', async () => {
    const { user, card, cats } = await setup();
    await stubAuthConsent(WIREMOCK_URL, user.userId, false);
    await stubAiCategorize(WIREMOCK_URL, [
      { categoryId: cats.parentId, subCategoryId: cats.subId, categoryName: 'Alimentacao', confidence: 0.9, source: 'ai' },
    ]);

    const res = await apply(user.token, { accountId: card.id, month: '11', year: '2026', addLines: `[${SAMSUNG}]` }, fatura());

    expect(res.json()).toMatchObject({ added: 1 });
    expect(await prisma.transaction.findFirstOrThrow({ where: { source: 'statement' } })).toMatchObject({ categoryId: null, categorySource: null });
  });

  it('desfazer: excluir o import da conciliação remove as linhas inseridas', async () => {
    const { user, card } = await setup();
    const res = await apply(user.token, { accountId: card.id, month: '11', year: '2026', addLines: `[${SAMSUNG}]` }, fatura());
    const { importedFileId } = res.json();
    expect(importedFileId).toEqual(expect.any(String));
    expect(await prisma.transaction.count({ where: { importedFileId } })).toBe(1);

    const del = await app.inject({ method: 'DELETE', url: `/imported-files/${importedFileId}`, headers: authHeader(user.token) });

    expect(del.statusCode).toBe(204);
    expect(await prisma.transaction.count({ where: { source: 'statement' } })).toBe(0);
  });

  it('não aceita inserir linha que já confere nem excluir transação que confere (só o que é divergência)', async () => {
    const { user, card } = await setup();
    const confere = (await prisma.transaction.findFirstOrThrow({ where: { description: 'PADARIA CENTRAL SAO PAULO' } })).id;

    const res = await apply(user.token, { accountId: card.id, month: '11', year: '2026', addLines: '[4]', excludeIds: JSON.stringify([confere]) }, fatura());

    expect(res.json()).toMatchObject({ added: 0, excluded: 0, skipped: { lines: [4], ids: [confere] } });
    expect((await prisma.transaction.findUniqueOrThrow({ where: { id: confere } })).excludedFromTotals).toBe(false);
    expect(await prisma.transaction.count({ where: { source: 'statement' } })).toBe(0);
  });

  it('não grava nada quando a soma lida não fecha com o total (422) nem sem seleção (400)', async () => {
    const { user, card } = await setup();
    const before = await prisma.transaction.count();
    const wrongTotal = await apply(
      user.token,
      { accountId: card.id, month: '11', year: '2026', addLines: `[${SAMSUNG}]`, statementTotal: '999,00' },
      fatura(),
    );
    expect(wrongTotal.statusCode).toBe(422);
    expect((await apply(user.token, { accountId: card.id, month: '11', year: '2026' }, fatura())).statusCode).toBe(400);
    expect(await prisma.transaction.count()).toBe(before);
  });

  it('não altera o cartão de outro usuário (404) e valida a seleção (400)', async () => {
    const { card } = await setup();
    const intruder = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, intruder.userId, proFeatures());
    const before = await prisma.transaction.count();

    expect((await apply(intruder.token, { accountId: card.id, month: '11', year: '2026', addLines: `[${SAMSUNG}]` }, fatura())).statusCode).toBe(404);
    expect((await apply(intruder.token, { accountId: card.id, month: '11', year: '2026', addLines: 'xx' }, fatura())).statusCode).toBe(400);
    expect(await prisma.transaction.count()).toBe(before);
  });
});


describe('Jornada: a Pluggy entrega depois a linha que a conciliação inseriu', () => {
  // Importado depois de subir o runtime: ele chama jest.resetModules() e o sync precisa usar o MESMO cliente do Prisma.
  const syncService = async () => {
    const { OpenFinanceSyncService } = await import('../../modules/open-finance/open-finance.sync.service');
    return new OpenFinanceSyncService({
      categories: { findAll: async () => [], findAllForCategorization: async () => [] },
      categorizer: { resolveRules: async () => new Map(), categorize: async () => [] },
      budgetAlerts: { checkBulk: async () => undefined },
      now: () => new Date('2026-11-06T12:00:00.000Z'),
    } as never);
  };

  it('adota a linha (não duplica), ela vira do banco e excluir o import não a apaga', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const { card, tx } = await seedCard(user.userId);
    await prisma.transaction.createMany({ data: [tx('OUTRA PARCELA', 50, '2026-10-24', { installmentNumber: 2, installmentsTotal: 3 })] });
    const file = {
      name: 'fatura.xlsx',
      content: sheet([
        [null, excelSerial('2026-10-24'), 'Outra Parcela', 'Parcela 2 de 3', 50],
        [null, excelSerial('2025-08-17'), 'Samsung No Itau Sao Paulo Bra', 'Parcela 15 de 21', 100],
      ]),
    };
    const applied = await apply(user.token, { accountId: card.id, month: '11', year: '2026', addLines: '[5]' }, file);
    const { importedFileId } = applied.json();
    const countBefore = await prisma.transaction.count({ where: { accountId: card.id } });

    // O banco passa a entregar a parcela (com a data da parcela, nao a da compra original).
    await (await syncService()).upsertTransactions(
      { id: card.id, userId: user.userId },
      [
        {
          id: 'pluggy-samsung', accountId: 'p-acc', description: 'SAMSUNG NO ITAU   15/21', amount: 100, date: '2026-10-24T03:00:00.000Z',
          type: 'DEBIT', status: 'POSTED', providerId: null,
          creditCardMetadata: { installmentNumber: 15, totalInstallments: 21, billForecastDate: '2026-11' },
        },
      ] as never,
      { firstSync: false },
    );

    expect(await prisma.transaction.count({ where: { accountId: card.id } })).toBe(countBefore);
    const adopted = await prisma.transaction.findFirstOrThrow({ where: { externalId: 'pluggy-samsung' } });
    expect(adopted).toMatchObject({ source: 'open_finance', importedFileId: null, installmentNumber: 15 });
    expect(await prisma.transaction.count({ where: { source: 'statement' } })).toBe(0);

    // Excluir o import da conciliacao nao pode levar dado do banco junto.
    expect((await app.inject({ method: 'DELETE', url: `/imported-files/${importedFileId}`, headers: authHeader(user.token) })).statusCode).toBe(204);
    expect(await prisma.transaction.count({ where: { id: adopted.id } })).toBe(1);

    // E a conciliacao seguinte ja nao aponta nada faltando.
    const after = await preview(user.token, { accountId: card.id, month: '11', year: '2026' }, file);
    expect(after.json().counts).toMatchObject({ missing: 0, extra: 0 });
  });
  it('grava o mês da fatura nas linhas da conciliação e nas da sincronização, sem duplicar', async () => {
    const user = makeUser(app);
    await stubBillingFeatures(WIREMOCK_URL, user.userId, proFeatures());
    const { card, bill, tx } = await seedCard(user.userId);
    // Ciclo informado pela pessoa num cartão sem datas do banco: fecha dia 26, vence dia 3.
    await prisma.account.update({ where: { id: card.id }, data: { closingDay: 26, dueDay: 3 } });
    await prisma.transaction.createMany({ data: [tx('OUTRA PARCELA', 50, '2026-10-24', { installmentNumber: 2, installmentsTotal: 3 })] });
    const file = {
      name: 'fatura.xlsx',
      content: sheet([
        [null, excelSerial('2026-10-24'), 'Outra Parcela', 'Parcela 2 de 3', 50],
        [null, excelSerial('2025-08-17'), 'Samsung No Itau Sao Paulo Bra', 'Parcela 15 de 21', 100],
      ]),
    };
    await apply(user.token, { accountId: card.id, month: '11', year: '2026', addLines: '[5]' }, file);

    const month = (row: { billingMonth: Date | null }) => row.billingMonth?.toISOString().slice(0, 10) ?? null;
    expect(month(await prisma.transaction.findFirstOrThrow({ where: { source: 'statement' } }))).toBe('2026-10-01');

    const purchase = {
      id: 'pluggy-29', accountId: 'p-acc', description: 'LOJA DE NOVEMBRO', amount: 80, date: '2026-11-29T12:00:00.000Z',
      type: 'DEBIT', status: 'POSTED', providerId: 'prov-29', creditCardMetadata: { billId: 'p-bill', billForecastDate: '2026-12' },
    };
    const sync = async (billIds?: Map<string, string>) =>
      (await syncService()).upsertTransactions({ id: card.id, userId: user.userId }, [purchase] as never, { firstSync: false, billIds });
    const stored = () => prisma.transaction.findFirstOrThrow({ where: { externalId: 'pluggy-29' } });

    await sync();
    expect(month(await stored())).toBe('2026-12-01');
    expect((await stored()).billingDate.toISOString().slice(0, 10)).toBe('2026-12-01');
    const count = await prisma.transaction.count();

    // A fatura aparece depois (vence 03/11, fecha em outubro) e o mês acompanha; o reenvio sem ela mantém.
    await sync(new Map([['p-bill', bill.id]]));
    expect(month(await stored())).toBe('2026-10-01');
    await sync();
    expect(month(await stored())).toBe('2026-10-01');
    expect(await prisma.transaction.count()).toBe(count);
    expect(await prisma.account.findUniqueOrThrow({ where: { id: card.id } })).toMatchObject({ closingDay: 26, dueDay: 3 });
  });
});
