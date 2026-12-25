import {
  PARCEL_DAY,
  installmentDateForBilling,
  resolveImportedInstallment,
} from './installment-import';

describe('installmentDateForBilling', () => {
  it('usa o dia de fechamento do mes anterior ao vencimento', () => {
    expect(PARCEL_DAY).toBe(24);
    expect(installmentDateForBilling('2025-05-01')).toBe('2025-04-24');
    expect(installmentDateForBilling('2025-05-03')).toBe('2025-04-24');
  });

  it('em janeiro volta para dezembro do ano anterior', () => {
    expect(installmentDateForBilling('2026-01-01')).toBe('2025-12-24');
  });
});

describe('resolveImportedInstallment', () => {
  const billingDate = '2025-05-01';

  it('parcela 2 em diante vai para o mes anterior ao vencimento e guarda numero e total', () => {
    expect(resolveImportedInstallment('ALIANCA AMERICA ID03/09', '2025-01-02', billingDate)).toEqual({
      transactionDate: '2025-04-24',
      installmentNumber: 3,
      installmentsTotal: 9,
      purchaseDate: '2025-01-02',
    });
  });

  it('entende a parcela separada por espaco (CENTAURO CE44     03/03)', () => {
    expect(resolveImportedInstallment('CENTAURO CE44     03/03', '2025-01-06', billingDate)).toEqual({
      transactionDate: '2025-04-24',
      installmentNumber: 3,
      installmentsTotal: 3,
      purchaseDate: '2025-01-06',
    });
  });

  it('primeira parcela mantem a data real da compra, mas guarda numero e total', () => {
    expect(resolveImportedInstallment('LOJA X 01/06', '2025-04-10', billingDate)).toEqual({
      transactionDate: '2025-04-10',
      installmentNumber: 1,
      installmentsTotal: 6,
    });
  });

  it('parcela que ja esta no mes de fechamento nao muda (idempotente)', () => {
    expect(resolveImportedInstallment('LOJA X 03/06', '2025-04-23', billingDate)).toEqual({
      transactionDate: '2025-04-23',
      installmentNumber: 3,
      installmentsTotal: 6,
    });
    const once = resolveImportedInstallment('LOJA X 03/06', '2025-01-02', billingDate);
    expect(resolveImportedInstallment('LOJA X 03/06', once.transactionDate, billingDate).transactionDate).toBe(once.transactionDate);
  });

  it('sem parcela na descricao nao mexe em nada', () => {
    expect(resolveImportedInstallment('MERCADO CENTRAL', '2025-04-10', billingDate)).toEqual({
      transactionDate: '2025-04-10',
      installmentNumber: null,
      installmentsTotal: null,
    });
  });

  it('sem data de cobranca (nao e fatura) so devolve a data como veio', () => {
    expect(resolveImportedInstallment('LOJA X 03/06', '2025-01-02', undefined)).toEqual({
      transactionDate: '2025-01-02',
      installmentNumber: null,
      installmentsTotal: null,
    });
  });

  it('data no fim da descricao nao vira parcela (13/12 e total invalido)', () => {
    expect(resolveImportedInstallment('PAGAMENTO 13/12', '2025-04-10', billingDate).installmentNumber).toBeNull();
  });
});
