import { descriptionSimilarity, isConfidentMatch, matchStatement, type AppRow, type EntryShape, type StatementEntry } from './statement-matcher';

let seq = 0;

const statement = (over: Partial<StatementEntry> = {}): StatementEntry => {
  seq += 1;
  return {
    line: seq,
    date: '2026-10-25',
    description: 'Padaria Central Sao Paulo Bra',
    signedCents: 5000,
    amountCents: 5000,
    type: 'expense',
    installmentNumber: null,
    installmentsTotal: null,
    cardLast4: '9007',
    ...over,
  };
};

const app = (over: Partial<AppRow> = {}): AppRow => {
  seq += 1;
  return {
    id: `app-${seq}`,
    date: '2026-10-25',
    description: 'PADARIA CENTRAL SAO PAULO BRA',
    amountCents: 5000,
    type: 'expense',
    source: 'open_finance',
    installmentNumber: null,
    installmentsTotal: null,
    ...over,
  };
};

describe('descriptionSimilarity', () => {
  it('estabelecimento contido no outro vale 1 (descrição do banco com cidade e do app sem)', () => {
    expect(descriptionSimilarity('Samsung No Itau   Sao Paulo     Bra', 'SAMSUNG NO ITAU   15/21')).toBe(1);
  });

  it('truncamento do banco ("B" no lugar de "BRA") ainda é parecido o bastante', () => {
    expect(descriptionSimilarity('Dl          *Uberrides Sao Paulo     B', 'DL          *UberRides Sao Paulo     BRA')).toBeGreaterThanOrEqual(0.5);
  });

  it.each([
    // Pares reais da fatura do Itau: parcela colada no nome (app) x nome truncado com a cidade colada (banco).
    ['Hotel Pousada Agua', 'HOTEL POUSADA AGUA01/04'],
    ['Della Via Brooklin', 'DELLA VIA BROOKLIN01/03'],
    ['Dlocal*bookingcom4uppsala       Bra', 'DLOCAL*Bookingcom406/06'],
    ['Mercadolivre*giganpinhais       Bra', 'MERCADOLIVRE*GIGAN12/12'],
    ['Shopee*shopee*inpofranco Da Roc Bra', 'Shopee*SHOPEE*Inpo12/12'],
    ['Nuuvem      *Nuuverio De Janeir Bra', 'nuuvem      *Nuuve02/03'],
    ['Amazonmktplc*asquemogi Das Cruz Bra', 'AMAZONMKTPLC*ASQUE06/06'],
  ])('nome truncado ou com parcela colada ainda é o mesmo estabelecimento: %s', (statementText, appText) => {
    expect(descriptionSimilarity(statementText, appText)).toBe(1);
  });

  it('prefixo curto demais não conta como o mesmo nome', () => {
    expect(descriptionSimilarity('Uber Trip', 'Ubi Mercado')).toBeLessThan(0.5);
  });

  it('estabelecimentos diferentes ficam abaixo do limite; vazio vale 0', () => {
    expect(descriptionSimilarity('Padaria Central', 'Posto Nossa Senhora')).toBeLessThan(0.5);
    expect(descriptionSimilarity('', 'Padaria')).toBe(0);
  });
});

describe('matchStatement', () => {
  it('casa o que confere e sobra só o que falta de cada lado', () => {
    const conferem = statement();
    const falta = statement({ description: 'Loja Nova', amountCents: 777, signedCents: 777 });
    const sobra = app({ description: 'COMPRA ANTIGA', amountCents: 999 });
    const par = app();

    const result = matchStatement([conferem, falta], [par, sobra]);

    expect(result.matched).toEqual([{ statement: conferem, app: par }]);
    expect(result.missing).toEqual([falta]);
    expect(result.extra).toEqual([sobra]);
    expect(result.probable).toEqual([]);
  });

  it('data até 3 dias de diferença casa; 4 dias não', () => {
    const dentro = matchStatement([statement()], [app({ date: '2026-10-28' })]);
    expect(dentro.matched).toHaveLength(1);

    const fora = matchStatement([statement()], [app({ date: '2026-10-29' })]);
    expect(fora.matched).toHaveLength(0);
    expect(fora.missing).toHaveLength(1);
    expect(fora.extra).toHaveLength(1);
  });

  it('parcela casa por identidade (descrição + n/total), ignorando a data: o banco mostra a compra original', () => {
    const doBanco = statement({
      date: '2025-08-17',
      description: 'Samsung No Itau   Sao Paulo     Bra',
      amountCents: 21380,
      installmentNumber: 15,
      installmentsTotal: 21,
    });
    const doApp = app({
      date: '2026-10-24',
      description: 'SAMSUNG NO ITAU   15/21',
      amountCents: 21380,
      installmentNumber: 15,
      installmentsTotal: 21,
    });

    expect(matchStatement([doBanco], [doApp]).matched).toEqual([{ statement: doBanco, app: doApp }]);
  });

  it('parcelas diferentes do mesmo contrato (mesmo valor) nunca se casam', () => {
    const p15 = statement({ amountCents: 8580, installmentNumber: 15, installmentsTotal: 21, description: 'Samsung No Itau' });
    const app14 = app({ amountCents: 8580, installmentNumber: 14, installmentsTotal: 21, description: 'SAMSUNG NO ITAU 14/21' });

    const result = matchStatement([p15], [app14]);

    expect(result.matched).toHaveLength(0);
    expect(result.probable).toHaveLength(0);
    expect(result.missing).toEqual([p15]);
    expect(result.extra).toEqual([app14]);
  });

  it('linhas idênticas (duas parcelas de R$ 85,80) casam 1 a 1 e a que falta no app aparece como faltante', () => {
    const make = () =>
      statement({ amountCents: 8580, installmentNumber: 15, installmentsTotal: 21, description: 'Samsung No Itau Sao Paulo Bra', date: '2025-08-05' });
    const [a, b] = [make(), make()];
    const unico = app({ amountCents: 8580, installmentNumber: 15, installmentsTotal: 21, description: 'SAMSUNG NO ITAU 15/21', date: '2026-10-24' });

    const result = matchStatement([a, b], [unico]);

    expect(result.matched).toHaveLength(1);
    expect(result.missing).toHaveLength(1);
    expect(result.extra).toHaveLength(0);
  });

  it('mesmo valor e data com estabelecimento diferente vira "provável", para o usuário decidir', () => {
    const doBanco = statement({ description: 'Mercado Bom Preco' });
    const doApp = app({ description: 'POSTO NOSSA SENHORA' });

    const result = matchStatement([doBanco], [doApp]);

    expect(result.matched).toHaveLength(0);
    expect(result.probable).toEqual([{ statement: doBanco, app: doApp }]);
  });

  it('com dois candidatos do mesmo valor, o estabelecimento certo ganha do mais próximo na data', () => {
    const doBanco = statement({ description: 'Uber Sao Paulo', date: '2026-10-25' });
    const errado = app({ description: 'PADARIA XYZ', date: '2026-10-25' });
    const certo = app({ description: 'UBER SAO PAULO', date: '2026-10-27' });

    const result = matchStatement([doBanco], [errado, certo]);

    expect(result.matched).toEqual([{ statement: doBanco, app: certo }]);
    expect(result.extra).toEqual([errado]);
  });

  it('compra e crédito do mesmo valor não se misturam', () => {
    const credito = statement({ type: 'income', signedCents: -5000 });
    const compra = app({ type: 'expense' });

    const result = matchStatement([credito], [compra]);

    expect(result.matched).toHaveLength(0);
    expect(result.missing).toEqual([credito]);
    expect(result.extra).toEqual([compra]);
  });

  it('sem nada de nenhum dos lados devolve tudo vazio', () => {
    expect(matchStatement([], [])).toEqual({ matched: [], probable: [], missing: [], extra: [] });
  });
});

describe('isConfidentMatch', () => {
  const entry = (over: Partial<EntryShape> = {}): EntryShape => ({
    date: '2026-10-25',
    description: 'Padaria Central Sao Paulo Bra',
    amountCents: 5000,
    type: 'expense',
    installmentNumber: null,
    installmentsTotal: null,
    ...over,
  });

  it('mesma compra: valor, estabelecimento e data (até 3 dias) iguais', () => {
    expect(isConfidentMatch(entry(), entry({ description: 'PADARIA CENTRAL', date: '2026-10-28' }))).toBe(true);
  });

  it('parcela igual casa mesmo com datas distantes (compra original x data da parcela)', () => {
    const doBanco = entry({ date: '2026-10-24', description: 'SAMSUNG NO ITAU 15/21', installmentNumber: 15, installmentsTotal: 21 });
    const gravada = entry({ date: '2025-08-17', description: 'Samsung No Itau Sao Paulo Bra', installmentNumber: 15, installmentsTotal: 21 });
    expect(isConfidentMatch(doBanco, gravada)).toBe(true);
  });

  it.each([
    ['valor diferente', { amountCents: 5001 }],
    ['direção diferente', { type: 'income' as const }],
    ['data a 4 dias', { date: '2026-10-29' }],
    ['estabelecimento diferente', { description: 'Posto Nossa Senhora' }],
  ])('não é a mesma compra: %s', (_nome, over) => {
    expect(isConfidentMatch(entry(), { ...entry(), ...over })).toBe(false);
  });

  it('parcelas diferentes do mesmo contrato nunca são a mesma compra', () => {
    const a = entry({ installmentNumber: 1, installmentsTotal: 3 });
    expect(isConfidentMatch(a, entry({ installmentNumber: 2, installmentsTotal: 3 }))).toBe(false);
    expect(isConfidentMatch(a, entry({ installmentNumber: 1, installmentsTotal: 6 }))).toBe(false);
  });
});
