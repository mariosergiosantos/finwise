import type { PluggyAccount, PluggyTransaction } from '../../lib/pluggy.client';
import {
  buildFingerprint,
  exclusionReasonFor,
  institutionStyleFrom,
  isExcludedFromTotals,
  isMissingConversion,
  mapAccount,
  mapTransaction,
  toCalendarDate,
} from './open-finance.mappers';

const baseTransaction: PluggyTransaction = {
  id: 'pluggy-1',
  accountId: 'pluggy-acc',
  description: 'Supermercado',
  amount: 75,
  date: '2026-10-10T00:00:00.000Z',
  type: 'DEBIT',
  status: 'POSTED',
};

const baseAccount: PluggyAccount = {
  id: 'pluggy-acc',
  type: 'BANK',
  subtype: 'CHECKING_ACCOUNT',
  name: 'Conta Corrente',
  number: '0001/12345-0',
  balance: 1200.5,
};

describe('toCalendarDate', () => {
  it('mantem o dia de datas sem horario, evitando o bug de -1 dia', () => {
    expect(toCalendarDate('2026-10-10T00:00:00.000Z').toISOString()).toBe('2026-10-10T00:00:00.000Z');
  });

  it('converte para o fuso do Brasil e guarda a hora quando ha horario', () => {
    expect(toCalendarDate('2026-10-10T02:30:00.000Z').toISOString()).toBe('2026-10-09T23:30:00.000Z');
    expect(toCalendarDate('2026-10-10T18:00:00.000Z').toISOString()).toBe('2026-10-10T15:00:00.000Z');
  });
});

describe('mapTransaction (motivo da exclusao)', () => {
  it('inclui exclusionReason junto de excludedFromTotals', () => {
    expect(mapTransaction({ ...baseTransaction, operationType: 'PAGAMENTO_FATURA' })).toMatchObject({
      excludedFromTotals: true,
      exclusionReason: 'bill_payment',
    });
    expect(mapTransaction(baseTransaction)).toMatchObject({ excludedFromTotals: false, exclusionReason: null });
  });
});

describe('mapTransaction', () => {
  it('deriva o tipo de `type`, nunca do sinal do valor', () => {
    expect(mapTransaction({ ...baseTransaction, amount: -55.9, type: 'DEBIT' })).toMatchObject({
      type: 'expense',
      amount: 55.9,
    });
    expect(mapTransaction({ ...baseTransaction, amount: 150, type: 'CREDIT' })).toMatchObject({
      type: 'income',
      amount: 150,
    });
  });

  it('compra em moeda estrangeira entra pelo valor em reais que o banco cobrou', () => {
    const dollar = { ...baseTransaction, amount: 20, currencyCode: 'USD', amountInAccountCurrency: -109.54 };
    expect(mapTransaction(dollar)).toMatchObject({ amount: 109.54, fingerprint: buildFingerprint({ ...baseTransaction, amount: 20 }) });
    expect(isMissingConversion(dollar)).toBe(false);
  });

  it('sem a conversão do banco, fica o valor original e a falta é apontada', () => {
    for (const amountInAccountCurrency of [null, undefined, 0]) {
      const dollar = { ...baseTransaction, amount: 20, currencyCode: 'USD', amountInAccountCurrency };
      expect(mapTransaction(dollar).amount).toBe(20);
      expect(isMissingConversion(dollar)).toBe(true);
    }
  });

  it('em reais, o valor convertido é ignorado', () => {
    for (const currencyCode of ['BRL', null, undefined]) {
      expect(mapTransaction({ ...baseTransaction, currencyCode, amountInAccountCurrency: 1 }).amount).toBe(75);
      expect(isMissingConversion({ ...baseTransaction, currencyCode })).toBe(false);
    }
  });

  it('traduz PENDING para pending e POSTED para confirmed', () => {
    expect(mapTransaction({ ...baseTransaction, status: 'PENDING' }).status).toBe('pending');
    expect(mapTransaction({ ...baseTransaction, status: 'POSTED' }).status).toBe('confirmed');
  });

  it('usa a previsao de fatura como billingDate', () => {
    const mapped = mapTransaction({
      ...baseTransaction,
      creditCardMetadata: { billForecastDate: '2026-12', installmentNumber: 2, totalInstallments: 6 },
    });

    expect(mapped.billingDate.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(mapped.transactionDate.toISOString()).toBe('2026-10-10T00:00:00.000Z');
    expect(mapped.installmentNumber).toBe(2);
    expect(mapped.installmentsTotal).toBe(6);
  });

  it('usa a data da transacao como billingDate sem previsao de fatura', () => {
    expect(mapTransaction(baseTransaction).billingDate.toISOString()).toBe('2026-10-10T00:00:00.000Z');
  });

  it('guarda o dia da compra original da parcela, no relogio de Brasilia', () => {
    const mapped = mapTransaction({
      ...baseTransaction,
      creditCardMetadata: { installmentNumber: 3, totalInstallments: 6, purchaseDate: '2026-02-11T02:00:00.000Z' },
    });

    expect(mapped.purchaseDate?.toISOString().slice(0, 10)).toBe('2026-02-10');
  });

  it('sem data de compra do banco nao envia o campo (a releitura nao apaga o que ja havia)', () => {
    expect(mapTransaction(baseTransaction)).not.toHaveProperty('purchaseDate');
  });

  it('marca a origem e guarda os identificadores', () => {
    expect(mapTransaction({ ...baseTransaction, providerId: 'prov-1' })).toMatchObject({
      source: 'open_finance',
      externalId: 'pluggy-1',
      externalProviderId: 'prov-1',
    });
  });

  it('nao carrega dados de terceiros do paymentData', () => {
    const withPayment = {
      ...baseTransaction,
      paymentData: { receiver: { documentNumber: { value: '111.111.111-11' } } },
    } as PluggyTransaction;

    expect(JSON.stringify(mapTransaction(withPayment))).not.toContain('111.111.111-11');
  });
});

describe('buildFingerprint', () => {
  it('e estavel e ignora caixa e espacos da descricao', () => {
    expect(buildFingerprint({ ...baseTransaction, description: '  SUPERMERCADO ' })).toBe(
      buildFingerprint(baseTransaction),
    );
  });

  it('distingue compras iguais no mesmo dia pela ordem', () => {
    expect(buildFingerprint({ ...baseTransaction, order: 1 })).not.toBe(buildFingerprint({ ...baseTransaction, order: 2 }));
  });

  it('ignora o sinal do valor', () => {
    expect(buildFingerprint({ ...baseTransaction, amount: -75 })).toBe(buildFingerprint(baseTransaction));
  });
});

describe('isExcludedFromTotals', () => {
  it('exclui pagamento de fatura', () => {
    expect(isExcludedFromTotals({ ...baseTransaction, operationType: 'PAGAMENTO_FATURA' })).toBe(true);
  });

  it('exclui o debito na conta corrente pela categoria', () => {
    expect(isExcludedFromTotals({ ...baseTransaction, category: 'Credit card payment' })).toBe(true);
    expect(isExcludedFromTotals({ ...baseTransaction, category: 'Pagamento com cartão de crédito' })).toBe(true);
  });

  it('parcela cobrada no cartao conta, mesmo que o banco a classifique como pagamento de fatura', () => {
    const installment = {
      ...baseTransaction, description: 'PARC PARCELAMEN INTER', category: 'Credit card payment', categoryId: '05100000',
      creditCardMetadata: { installmentNumber: 1, totalInstallments: 4 },
    };
    expect(isExcludedFromTotals(installment)).toBe(false);
    expect(isExcludedFromTotals({ ...installment, type: 'CREDIT' })).toBe(true);
  });

  it('exclui o pagamento da fatura debitado da conta ("Pagamento via conta"), que chega como credito OUTROS', () => {
    const payment = {
      ...baseTransaction,
      type: 'CREDIT' as const,
      description: 'PAGAMENTO COM SALDO',
      category: 'Transfers',
      categoryId: '05000000',
      operationType: 'OUTROS',
      operationTypeAdditionalInfo: 'Pagamento via conta',
    };
    expect(isExcludedFromTotals(payment)).toBe(true);
    // So pela descricao (o banco nem sempre manda o detalhe da operacao).
    expect(isExcludedFromTotals({ ...payment, operationTypeAdditionalInfo: null })).toBe(true);
  });

  it('nao confunde uma compra (debito) com o pagamento da fatura nem exclui estornos comuns', () => {
    expect(isExcludedFromTotals({ ...baseTransaction, type: 'DEBIT', description: 'PAGAMENTO COM SALDO' })).toBe(false);
    expect(
      isExcludedFromTotals({ ...baseTransaction, type: 'CREDIT', description: 'CREDITO AMAZONMKTPLC*Am', operationType: 'OUTROS' }),
    ).toBe(false);
  });

  it('exclui transferencia entre contas da mesma pessoa', () => {
    expect(isExcludedFromTotals({ ...baseTransaction, categoryId: '04010000' })).toBe(true);
  });

  it('conta aplicacao, resgate e rendimento nos totais', () => {
    expect(isExcludedFromTotals({ ...baseTransaction, categoryId: '03020000' })).toBe(false);
    expect(isExcludedFromTotals({ ...baseTransaction, operationType: 'RESGATE_APLIC_FINANCEIRA' })).toBe(false);
    expect(
      isExcludedFromTotals({ ...baseTransaction, categoryId: '03060000', operationType: 'RENDIMENTO_APLIC_FINANCEIRA' }),
    ).toBe(false);
  });

  it('mantem compras comuns e transferencias a terceiros nos totais', () => {
    expect(isExcludedFromTotals({ ...baseTransaction, categoryId: '10000000' })).toBe(false);
    expect(isExcludedFromTotals({ ...baseTransaction, categoryId: '05080000', operationType: 'TED' })).toBe(false);
  });
});

describe('exclusionReasonFor', () => {
  it('pagamento de fatura (operacao, categoria, "pagamento via conta" e descricao) vira bill_payment', () => {
    expect(exclusionReasonFor({ ...baseTransaction, operationType: 'PAGAMENTO_FATURA' })).toBe('bill_payment');
    expect(exclusionReasonFor({ ...baseTransaction, category: 'Credit card payment' })).toBe('bill_payment');
    const credit = { ...baseTransaction, type: 'CREDIT' as const };
    expect(exclusionReasonFor({ ...credit, operationTypeAdditionalInfo: 'Pagamento via conta' })).toBe('bill_payment');
    expect(exclusionReasonFor({ ...credit, description: 'PAGAMENTO COM SALDO' })).toBe('bill_payment');
  });

  it('transferencia da mesma pessoa vira own_transfer', () => {
    expect(exclusionReasonFor({ ...baseTransaction, categoryId: '04010000' })).toBe('own_transfer');
  });

  it('investimento (aplicacao, resgate, rendimento) e movimento comum ficam sem motivo', () => {
    expect(exclusionReasonFor({ ...baseTransaction, categoryId: '03020000' })).toBeNull();
    expect(exclusionReasonFor({ ...baseTransaction, operationType: 'RESGATE_APLIC_FINANCEIRA' })).toBeNull();
    expect(
      exclusionReasonFor({ ...baseTransaction, categoryId: '03060000', operationType: 'RENDIMENTO_APLIC_FINANCEIRA' }),
    ).toBeNull();
    expect(exclusionReasonFor({ ...baseTransaction, categoryId: '10000000' })).toBeNull();
  });
});

describe('exclusionReasonFor: aplicação automática do saldo (Invest Fácil)', () => {
  it.each(['APLIC.INVEST FACIL - DOCTO: 5372168', 'RESGATE INVEST FACIL - DOCTO: 5372168', 'Aplicação Invest Fácil'])(
    '"%s" fica fora dos totais: o dinheiro continua na conta',
    (description) => {
      expect(exclusionReasonFor({ ...baseTransaction, description, categoryId: '03010000' })).toBe('investment');
    },
  );

  it('o rendimento dela e outros investimentos automaticos continuam contando', () => {
    expect(exclusionReasonFor({ ...baseTransaction, description: 'RENTAB.INVEST FACILCRED* - DOCTO: 1', categoryId: '03060000' })).toBeNull();
    expect(exclusionReasonFor({ ...baseTransaction, description: 'TITULO DE CAPITALIZACAO', categoryId: '03010000' })).toBeNull();
  });
});

describe('mapAccount', () => {
  it('mapeia conta corrente guardando so os ultimos digitos', () => {
    expect(mapAccount(baseAccount)).toMatchObject({
      type: 'checking',
      providerBalance: 1200.5,
      lastFour: '3450',
      creditLimit: null,
    });
  });

  it('mapeia poupanca', () => {
    expect(mapAccount({ ...baseAccount, subtype: 'SAVINGS_ACCOUNT' }).type).toBe('savings');
  });

  it('mapeia cartao com limite e datas', () => {
    const mapped = mapAccount({
      ...baseAccount,
      type: 'CREDIT',
      subtype: 'CREDIT_CARD',
      name: 'Visa Gold',
      number: '1234',
      balance: 300,
      creditData: {
        creditLimit: 5000,
        availableCreditLimit: 4700,
        balanceCloseDate: '2026-11-08',
        balanceDueDate: '2026-11-17',
      },
    });

    expect(mapped).toMatchObject({ type: 'credit_card', providerBalance: 300, creditLimit: 5000, availableCreditLimit: 4700 });
    expect(mapped.closeDate?.toISOString()).toBe('2026-11-08T00:00:00.000Z');
    expect(mapped.dueDate?.toISOString()).toBe('2026-11-17T00:00:00.000Z');
  });

  it('prefere o nome comercial e cai para other em subtipo desconhecido', () => {
    expect(mapAccount({ ...baseAccount, marketingName: 'GOLD Conta', subtype: 'X' })).toMatchObject({
      name: 'GOLD Conta',
      type: 'other',
    });
  });

  it('nao quebra sem numero', () => {
    expect(mapAccount({ ...baseAccount, number: null }).lastFour).toBeNull();
  });

  it('le owner como holderName, com trim', () => {
    expect(mapAccount({ ...baseAccount, owner: '  Maria da Silva  ' }).holderName).toBe('Maria da Silva');
  });

  it.each([undefined, null, '', '   ', 42])('holderName e null quando owner e %p', (owner) => {
    expect(mapAccount({ ...baseAccount, owner: owner as never }).holderName).toBeNull();
  });

  it('apos truncar, remove o espaco que sobrar na ponta', () => {
    expect(mapAccount({ ...baseAccount, owner: `${'A'.repeat(119)} B` }).holderName).toBe('A'.repeat(119));
  });

  it('trunca holderName em 120 caracteres', () => {
    expect(mapAccount({ ...baseAccount, owner: 'A'.repeat(200) }).holderName).toHaveLength(120);
  });
});

describe('institutionStyleFrom', () => {
  it('deriva sigla e cor do conector', () => {
    expect(institutionStyleFrom({ id: 1, name: 'Itaú Unibanco', primaryColor: 'EC7000' })).toEqual({
      sigla: 'ITA',
      color: '#EC7000',
    });
  });

  it('usa valores padrao sem cor ou sem caracteres validos', () => {
    expect(institutionStyleFrom({ id: 1, name: '***' })).toEqual({ sigla: '?', color: '#8B5CF6' });
  });
});
