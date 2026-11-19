import {
  detectTransfers,
  issuerTokens,
  extractSentPixName,
  matchesHolderName,
  type TransferCandidate,
} from './transfer-detection.rules';

let seq = 0;
function tx(over: Partial<TransferCandidate>): TransferCandidate {
  seq += 1;
  return {
    id: `t${seq}`,
    accountId: 'a1',
    accountType: 'checking',
    type: 'expense',
    amountCents: 10000,
    date: '2026-09-10',
    description: 'x',
    accountName: 'Conta',
    status: 'confirmed',
    ...over,
  };
}

describe('detectTransfers', () => {
  it('pareia pagamento de fatura: Bradesco 523,70 + cartão XP "Pagamentos Validos Normais"', () => {
    const out = tx({ id: 'e', accountId: 'brad', amountCents: 52370, description: 'PAGTO ELETRON COBRANCA - BANCO XP S.A' });
    const inc = tx({ id: 'i', accountId: 'xp', accountType: 'credit_card', accountName: 'Cartão XP Visa Infinite', type: 'income', amountCents: 52370, description: 'Pagamentos Validos Normais' });
    const r = detectTransfers([out, inc], []);
    expect(r.autoPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'bill_payment', evidence: 'bill_payment' }]);
    expect(r.suggestedPairs).toEqual([]);
  });

  it('pareia "Transferência enviada/recebida" XP→XP 156,99', () => {
    const out = tx({ id: 'e', accountId: 'xp1', amountCents: 15699, description: 'Transferência enviada' });
    const inc = tx({ id: 'i', accountId: 'xp2', type: 'income', amountCents: 15699, description: 'Transferência recebida' });
    const r = detectTransfers([out, inc], []);
    expect(r.autoPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'own_transfer', evidence: 'transfer_text' }]);
  });

  it('descarta compra no cartão: PERSONNALITE R$ 50 "BECO HEXAGONAL" × "Pix recebido Andreia" itaú', () => {
    const out = tx({ id: 'e', accountId: 'pers', accountType: 'credit_card', amountCents: 5000, description: 'BECO HEXAGONAL' });
    const inc = tx({ id: 'i', accountId: 'itau', type: 'income', amountCents: 5000, description: 'Pix recebido Andreia' });
    const r = detectTransfers([out, inc], []);
    expect(r.discardedCardPurchases).toEqual([{ expenseId: 'e', incomeId: 'i' }]);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([]);
  });

  it('descarta compra no cartão: R$ 40 estacionamento, 2 dias', () => {
    const out = tx({ id: 'e', accountId: 'pers', accountType: 'credit_card', amountCents: 4000, date: '2026-09-10', description: 'ESTACIONAMENTO' });
    const inc = tx({ id: 'i', accountId: 'itau', type: 'income', amountCents: 4000, date: '2026-09-12', description: 'Pix recebido Andreia' });
    const r = detectTransfers([out, inc], []);
    expect(r.discardedCardPurchases).toEqual([{ expenseId: 'e', incomeId: 'i' }]);
    expect(r.suggestedPairs).toEqual([]);
  });

  it('boleto itaú 1.070,16 × "PIX RECEBIDO - REM VALDEMIR" bradesco, mesma data, é sugestão', () => {
    const out = tx({ id: 'e', accountId: 'itau', amountCents: 107016, description: 'BOLETO PAGO' });
    const inc = tx({ id: 'i', accountId: 'brad', type: 'income', amountCents: 107016, description: 'PIX RECEBIDO - REM VALDEMIR' });
    const r = detectTransfers([out, inc], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'own_transfer', evidence: null }]);
  });

  it('ambíguo: uma saída casa com duas entradas de mesmo valor, ambas sugeridas, mesmo com indício', () => {
    const out = tx({ id: 'e', accountId: 'a', description: 'Transferência enviada' });
    const i1 = tx({ id: 'i1', accountId: 'b', type: 'income', description: 'Transferência recebida' });
    const i2 = tx({ id: 'i2', accountId: 'c', type: 'income', description: 'Transferência recebida' });
    const r = detectTransfers([out, i1, i2], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs.map((p) => p.incomeId).sort()).toEqual(['i1', 'i2']);
  });

  it('3 dias de distância não pareia', () => {
    const out = tx({ accountId: 'a', date: '2026-09-10', description: 'Transferência enviada' });
    const inc = tx({ accountId: 'b', type: 'income', date: '2026-09-13', description: 'Transferência recebida' });
    const r = detectTransfers([out, inc], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([]);
  });

  it('valor 100,01 × 100,00 não pareia', () => {
    const out = tx({ accountId: 'a', amountCents: 10001, description: 'Transferência enviada' });
    const inc = tx({ accountId: 'b', type: 'income', amountCents: 10000, description: 'Transferência recebida' });
    const r = detectTransfers([out, inc], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([]);
  });

  it('mesma conta não pareia', () => {
    const out = tx({ accountId: 'a', description: 'Transferência enviada' });
    const inc = tx({ accountId: 'a', type: 'income', description: 'Transferência recebida' });
    const r = detectTransfers([out, inc], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([]);
  });

  it('PIX ENVIADO - DES MARIO SERGIO ALMEIDA com titular completo vira selfPix', () => {
    const out = tx({ id: 'e', description: 'PIX ENVIADO - DES MARIO SERGIO ALMEIDA' });
    const r = detectTransfers([out], ['Mario Sergio Almeida Santos']);
    expect(r.selfPix).toEqual([{ transactionId: 'e' }]);
  });

  it('extrato real do Bradesco com data e DOCTO depois do nome vira selfPix', () => {
    const out = tx({ id: 'e', description: 'PIX ENVIADO - DES  MARIO SERGIO ALMEIDA  29/10 - DOCTO: 921586' });
    const r = detectTransfers([out], ['Mario Sergio Almeida Santos']);
    expect(r.selfPix).toEqual([{ transactionId: 'e' }]);
  });
  it('PIX do Bradesco para OUTRA pessoa com data e DOCTO não é selfPix', () => {
    const out = tx({ id: 'e', description: 'PIX ENVIADO - DES  JOAO DA SILVA  04/09 - DOCTO: 711397' });
    expect(detectTransfers([out], ['Mario Sergio Almeida Santos']).selfPix).toEqual([]);
  });
  it('"Pix enviado para Mario Sergio Almeida Santos" também é selfPix', () => {
    const out = tx({ id: 'e', description: 'Pix enviado para Mario Sergio Almeida Santos' });
    const r = detectTransfers([out], ['Mario Sergio Almeida Santos']);
    expect(r.selfPix).toEqual([{ transactionId: 'e' }]);
  });

  it('"Wellhub Mario Sergio A" não é selfPix', () => {
    const out = tx({ id: 'e', description: 'Wellhub Mario Sergio A' });
    expect(detectTransfers([out], ['Mario Sergio Almeida Santos']).selfPix).toEqual([]);
  });

  it('sem titulares: sem selfPix e sem pareamento por nome, sem lançar erro', () => {
    const out = tx({ id: 'e', accountId: 'a', description: 'Pix enviado para Mario Sergio Almeida Santos' });
    const inc = tx({ id: 'i', accountId: 'b', type: 'income', description: 'Pix recebido' });
    const r = detectTransfers([out, inc], []);
    expect(r.selfPix).toEqual([]);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'own_transfer', evidence: null }]);
  });

  it('nome do titular com par 1:1 vira auto com evidência holder_name', () => {
    const out = tx({ id: 'e', accountId: 'a', description: 'Pix enviado para Mario Sergio Almeida Santos' });
    const inc = tx({ id: 'i', accountId: 'b', type: 'income', description: 'Pix recebido' });
    const r = detectTransfers([out, inc], ['Mario Sergio Almeida Santos']);
    expect(r.autoPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'own_transfer', evidence: 'holder_name' }]);
  });

  it('nome do titular sozinho sem par 1:1 nunca é auto', () => {
    const out = tx({ id: 'e', accountId: 'a', description: 'Pix enviado para Mario Sergio Almeida Santos' });
    const i1 = tx({ id: 'i1', accountId: 'b', type: 'income', description: 'Pix recebido' });
    const i2 = tx({ id: 'i2', accountId: 'c', type: 'income', description: 'Pix recebido' });
    const r = detectTransfers([out, i1, i2], ['Mario Sergio Almeida Santos']);
    expect(r.autoPairs).toEqual([]);
    const solo = detectTransfers([out], ['Mario Sergio Almeida Santos']);
    expect(solo.autoPairs).toEqual([]);
    expect(solo.suggestedPairs).toEqual([]);
  });
});

describe('detectTransfers: endurecimento da evidência de fatura', () => {
  const card = (over: Partial<TransferCandidate> = {}) =>
    tx({ id: 'i', accountId: 'xp', accountType: 'credit_card', type: 'income', amountCents: 30000, description: 'Pagamentos Validos Normais', ...over });

  it('texto de fatura só no lado do cartão não basta: vira sugestão', () => {
    const out = tx({ id: 'e', accountId: 'brad', amountCents: 30000, description: 'PIX ENVIADO - DES JOAO' });
    const r = detectTransfers([out, card()], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toHaveLength(1);
  });

  it('reason é bill_payment só com evidência de fatura; transfer_text no cartão é own_transfer', () => {
    const out = tx({ id: 'e', accountId: 'brad', amountCents: 30000, description: 'Transferência enviada' });
    const r = detectTransfers([out, card({ description: 'Transferência recebida' })], []);
    expect(r.autoPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'own_transfer', evidence: 'transfer_text' }]);
  });

  it('sugestão sem evidência: reason bill_payment se a saída tem texto de fatura e a entrada é no cartão', () => {
    const out = tx({ id: 'e', accountId: 'brad', amountCents: 30000, description: 'Pagamento de fatura CONDOMINIO' });
    const r = detectTransfers([out, card({ description: 'Ajuste a credito' })], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'bill_payment', evidence: null }]);
  });

  it('data malformada não pareia', () => {
    const out = tx({ id: 'e', accountId: 'a', description: 'Transferência enviada', date: '2026-09-10T12:00:00Z' });
    const inc = tx({ id: 'i', accountId: 'b', type: 'income', description: 'Transferência recebida' });
    const r = detectTransfers([out, inc], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([]);
  });
});

describe('detectTransfers: dialetos reais de pagamento de fatura', () => {
  const xp = (amountCents: number, description = 'Pagamentos Validos Normais', over: Partial<TransferCandidate> = {}) =>
    tx({ id: 'i', accountId: 'xp', accountType: 'credit_card', accountName: 'Cartão XP Visa Infinite', type: 'income', amountCents, description, ...over });
  const bank = (amountCents: number, description: string, over: Partial<TransferCandidate> = {}) =>
    tx({ id: 'e', accountId: 'brad', amountCents, description, ...over });

  it.each([
    [476102, 'PAGTO ELETRON  COBRANCA - BANCO XP S A'],
    [172065, 'PAGTO ELETRON  COBRANCA - BANCO XP S.A'],
    [52370, 'PAGTO ELETRON  COBRANCA - BANCO XP S A'],
    [146000, 'PAGTO ELETRON  COBRANCA - BANCO XP S.A'],
    [56203, 'Pagamento de boleto PAG BOLETO BANCO XP'],
  ])('%i "%s" é auto bill_payment', (cents, desc) => {
    for (const cardText of ['Pagamentos Validos Normais', 'Pagamento Efetuado']) {
      const r = detectTransfers([bank(cents, desc), xp(cents, cardText)], []);
      expect(r.autoPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'bill_payment', evidence: 'bill_payment' }]);
    }
  });

  it('boleto de terceiro que não cita o emissor fica sugestão', () => {
    const r = detectTransfers([bank(52370, 'Pagamento de boleto ESCOLA ABC'), xp(52370)], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toHaveLength(1);
  });

  it('boleto citando xp com entrada em conta corrente não é evidência de fatura', () => {
    const inc = xp(52370, 'Pix recebido', { accountType: 'checking', accountName: 'XP Conta' });
    const r = detectTransfers([bank(52370, 'Pagamento de boleto BANCO XP'), inc], []);
    expect(r.autoPairs).toEqual([]);
  });

  it('token do emissor só como substring ("xpto") não casa com "xp"', () => {
    const r = detectTransfers([bank(52370, 'Pagamento de boleto XPTO LTDA'), xp(52370)], []);
    expect(r.autoPairs).toEqual([]);
  });

  it('cartão Bradesco "PAGTO. POR DEB EM C/C" confirma o pagamento', () => {
    const r = detectTransfers([bank(52370, 'PAGTO ELETRON  COBRANCA - BANCO XP S A'), xp(52370, 'PAGTO. POR DEB EM C/C')], []);
    expect(r.autoPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'bill_payment', evidence: 'bill_payment' }]);
    const r2 = detectTransfers([bank(52370, 'Pagamento de fatura'), xp(52370, 'PAGTO. POR DEB EM C/C')], []);
    expect(r2.autoPairs).toHaveLength(1);
  });
});

describe('detectTransfers: emissor do cartão (Ruling 15)', () => {
  const cardIn = (accountName: string, description = 'Pagamentos Validos Normais') =>
    tx({ id: 'i', accountId: 'cc', accountType: 'credit_card', accountName, type: 'income', amountCents: 52370, description });
  const out = (description: string) => tx({ id: 'e', accountId: 'bk', amountCents: 52370, description });

  it('tokens derivados: stopwords e palavras genéricas saem', () => {
    expect(issuerTokens('Cartão de Crédito')).toEqual([]);
    expect(issuerTokens('Cartão XP Visa Infinite')).toEqual(['xp']);
    expect(issuerTokens('Cartão Itaú Visa 1234')).toEqual(['itau']);
    expect(issuerTokens('Minha Conta Pagamento Boleto Fatura')).toEqual([]);
    expect(issuerTokens('Cartão Nubank')).toEqual(['nubank']);
    expect(issuerTokens('Cartão C6 Black')).toEqual(['c6']);
    expect(issuerTokens('Cartão ZZ')).toEqual([]);
  });

  it('palavras genéricas em inglês e de categoria do cartão também saem (M-a)', () => {
    expect(issuerTokens('Credit Card Signature Titanium')).toEqual([]);
    expect(issuerTokens('Debit Club Internacional Pass')).toEqual([]);
    expect(issuerTokens('Cartão Santander Internacional Titanium')).toEqual(['santander']);
  });

  it('"Cartão de Crédito" × boleto de terceiro fica sugestão', () => {
    const r = detectTransfers([out('Pagamento de boleto ESCOLA ABC'), cardIn('Cartão de Crédito')], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toHaveLength(1);
  });

  it('Bradesco "PAGTO ELETRON  COBRANCA" de terceiro fica sugestão', () => {
    const r = detectTransfers([out('PAGTO ELETRON  COBRANCA - ESCOLA ABC'), cardIn('Cartão de Crédito')], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toHaveLength(1);
  });

  it('emissor que também é beneficiário: cartão sem "pagamento" não confirma', () => {
    const r = detectTransfers([out('PAG BOLETO MERCADO PAGO LOJA'), cardIn('Cartão Mercado Pago', 'Credito promocional')], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toHaveLength(1);
  });

  it('texto genuíno "pagamento de fatura" continua auto', () => {
    const r = detectTransfers([out('Pagamento de fatura cartao')], []);
    expect(r.autoPairs).toEqual([]);
    const r2 = detectTransfers([out('Pagamento de fatura cartao'), cardIn('Cartão de Crédito')], []);
    expect(r2.autoPairs).toHaveLength(1);
  });
});

describe('detectTransfers: caminho (a) "pagamento de fatura" também exige o lado do cartão (M-d)', () => {
  const out = (description: string) => tx({ id: 'e', accountId: 'bk', amountCents: 8990, description });
  const cardIn = (description: string) =>
    tx({ id: 'i', accountId: 'cc', accountType: 'credit_card', accountName: 'Cartão Nubank', type: 'income', amountCents: 8990, description });

  it.each([
    ['Pagamento de fatura CLARO', 'Cashback'],
    ['Pagamento de fatura CONDOMINIO', 'Ajuste a credito'],
    ['PAGAMENTO COM SALDO', 'Credito de anuidade'],
  ])('"%s" × crédito "%s" no cartão fica sugestão', (expenseText, cardText) => {
    const r = detectTransfers([out(expenseText), cardIn(cardText)], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'bill_payment', evidence: null }]);
  });

  it('com o cartão confirmando o pagamento continua auto', () => {
    const r = detectTransfers([out('Pagamento de fatura'), cardIn('Pagamento recebido')], []);
    expect(r.autoPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'bill_payment', evidence: 'bill_payment' }]);
  });
});

describe('detectTransfers: estorno no lado do cartão nunca confirma pagamento (M-b/M-c)', () => {
  // Cada texto tem "pagamento" (passaria no CARD_SIDE_PAYMENT) E uma palavra de estorno: só o isRefund barra.
  const refundTexts = ['Pagamento estornado', 'Estorno de pagamento', 'reembolso de pagamento', 'Pagamento devolvido', 'Devolução de pagamento'];
  const cardIn = (description: string) =>
    tx({ id: 'i', accountId: 'xp', accountType: 'credit_card', accountName: 'Cartão XP Visa Infinite', type: 'income', amountCents: 52370, description });
  const out = (description: string) => tx({ id: 'e', accountId: 'brad', amountCents: 52370, description });

  it.each(refundTexts)('caminho (a): "Pagamento de fatura" × "%s" não é auto', (cardText) => {
    const r = detectTransfers([out('Pagamento de fatura'), cardIn(cardText)], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toHaveLength(1);
  });

  it.each(refundTexts)('caminho (b): boleto citando o emissor × "%s" não é auto', (cardText) => {
    const r = detectTransfers([out('PAGTO ELETRON  COBRANCA - BANCO XP S A'), cardIn(cardText)], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toHaveLength(1);
  });
});

describe('detectTransfers: crédito pendente no cartão (Ruling 19)', () => {
  const xpPending = (amountCents: number, description: string, over: Partial<TransferCandidate> = {}) =>
    tx({ id: 'i', accountId: 'xp', accountType: 'credit_card', accountName: 'Cartão XP Visa Infinite', type: 'income', status: 'pending', amountCents, description, ...over });

  it('par real: débito Bradesco confirmado + "Pagamento Efetuado" pendente é auto bill_payment', () => {
    const e = tx({ id: 'e', accountId: 'brad', amountCents: 146000, date: '2026-10-29', description: 'PAGTO ELETRON  COBRANCA - BANCO XP S.A' });
    const r = detectTransfers([e, xpPending(146000, 'Pagamento Efetuado', { date: '2026-10-29' })], []);
    expect(r.autoPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'bill_payment', evidence: 'bill_payment' }]);
  });

  it('crédito pendente sem confirmação de pagamento: nem auto nem sugestão', () => {
    const e = tx({ id: 'e', accountId: 'brad', amountCents: 12800, description: 'Pagamento de fatura CLARO' });
    const r = detectTransfers([e, xpPending(12800, 'CREDITO PROGRAMA CASHBACK')], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([]);
  });

  it('entrada pendente em conta corrente com transfer_text não pareia', () => {
    const e = tx({ id: 'e', accountId: 'a', description: 'Transferência enviada' });
    const i = tx({ id: 'i', accountId: 'b', type: 'income', status: 'pending', description: 'Transferência recebida' });
    const r = detectTransfers([e, i], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([]);
  });

  it('saída pendente nunca pareia', () => {
    const e = tx({ id: 'e', accountId: 'brad', status: 'pending', amountCents: 52370, description: 'PAGTO ELETRON  COBRANCA - BANCO XP S.A' });
    const r = detectTransfers([e, xpPending(52370, 'Pagamento Efetuado')], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([]);
  });

  it('ambíguo: crédito pendente e duas saídas confirmadas iguais, nenhuma auto', () => {
    const e1 = tx({ id: 'e1', accountId: 'brad', amountCents: 52370, description: 'PAGTO ELETRON  COBRANCA - BANCO XP S.A' });
    const e2 = tx({ id: 'e2', accountId: 'itau', amountCents: 52370, description: 'PAGTO ELETRON  COBRANCA - BANCO XP S.A' });
    const r = detectTransfers([e1, e2, xpPending(52370, 'Pagamento Efetuado')], []);
    expect(r.autoPairs).toEqual([]);
  });

  it('descartados por pendência aparecem em pendingDiscarded', () => {
    const e = tx({ id: 'e', accountId: 'brad', amountCents: 12800, description: 'Pagamento de fatura CLARO' });
    const r = detectTransfers([e, xpPending(12800, 'CREDITO PROGRAMA CASHBACK')], []);
    expect(r.pendingDiscarded).toEqual([{ expenseId: 'e', incomeId: 'i' }]);
  });
});

describe('detectTransfers: crédito pendente exige evidência de fatura (Ruling 19/20)', () => {
  const pendingCard = (description = 'Pagamento Efetuado', accountName = 'Cartão XP Visa Infinite') =>
    tx({ id: 'i', accountId: 'cc', accountType: 'credit_card', accountName, type: 'income', status: 'pending', amountCents: 20000, description });

  it('pendente no cartão × "Transferência enviada" confirmada: descartado, nem auto nem sugestão', () => {
    const e = tx({ id: 'e', accountId: 'bk', amountCents: 20000, description: 'Transferência enviada' });
    const r = detectTransfers([e, pendingCard()], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([]);
    expect(r.pendingDiscarded).toEqual([{ expenseId: 'e', incomeId: 'i' }]);
  });

  it('pendente no cartão × PIX do titular: descartado, nem auto nem sugestão', () => {
    const e = tx({ id: 'e', accountId: 'bk', amountCents: 20000, description: 'PIX ENVIADO - DES MARIO SERGIO ALMEIDA' });
    const r = detectTransfers([e, pendingCard()], ['Mario Sergio Almeida Santos']);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([]);
    expect(r.pendingDiscarded).toEqual([{ expenseId: 'e', incomeId: 'i' }]);
  });

  it('pendente no cartão × "Pagamento de fatura CLARO" (sem emissor): descartado', () => {
    const e = tx({ id: 'e', accountId: 'bk', amountCents: 20000, description: 'Pagamento de fatura CLARO' });
    const r = detectTransfers([e, pendingCard()], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.pendingDiscarded).toEqual([{ expenseId: 'e', incomeId: 'i' }]);
  });

  it('o mesmo crédito CONFIRMADO segue auto pelo texto genérico', () => {
    const e = tx({ id: 'e', accountId: 'bk', amountCents: 20000, description: 'Pagamento de fatura CLARO' });
    const r = detectTransfers([e, { ...pendingCard(), status: 'confirmed' }], []);
    expect(r.autoPairs).toHaveLength(1);
  });

  it('pendente com caminho do emissor segue auto', () => {
    const e = tx({ id: 'e', accountId: 'bk', amountCents: 20000, description: 'PAGTO ELETRON  COBRANCA - BANCO XP S.A' });
    expect(detectTransfers([e, pendingCard()], []).autoPairs).toHaveLength(1);
  });
});

describe('extractSentPixName', () => {
  it('extrai os dois formatos', () => {
    expect(extractSentPixName('PIX ENVIADO - DES MARIO SERGIO ALMEIDA')).toBe('MARIO SERGIO ALMEIDA');
    expect(extractSentPixName('Pix enviado para Mario Sergio')).toBe('Mario Sergio');
  });
  // Texto real do extrato do Bradesco: depois do nome vem a data e o documento.
  it('corta o nome antes da data e do documento (extrato real do Bradesco)', () => {
    expect(extractSentPixName('PIX ENVIADO - DES  MARIO SERGIO ALMEIDA  29/10 - DOCTO: 921586')).toBe('MARIO SERGIO ALMEIDA');
    expect(extractSentPixName('PIX ENVIADO - DES JOAO DA SILVA 04/09 - DOCTO: 711397')).toBe('JOAO DA SILVA');
  });
  it('sem nome antes da data devolve null', () => {
    expect(extractSentPixName('PIX ENVIADO - DES 29/10 - DOCTO: 921586')).toBeNull();
  });
  it('devolve null para outros textos', () => {
    expect(extractSentPixName('Pix recebido Andreia')).toBeNull();
    expect(extractSentPixName('Wellhub Mario Sergio A')).toBeNull();
  });
});

describe('matchesHolderName', () => {
  it('ignora acento e caixa; prefixo em qualquer direção', () => {
    expect(matchesHolderName('MÁRIO SERGIO', 'Mario Sergio Almeida Santos')).toBe(true);
    expect(matchesHolderName('Mario Sergio Almeida Santos Junior', 'Mario Sergio Almeida Santos')).toBe(true);
  });
  it('exige ao menos 2 palavras e mesmo primeiro nome', () => {
    expect(matchesHolderName('Mario', 'Mario Sergio Almeida')).toBe(false);
    expect(matchesHolderName('Sergio Mario', 'Mario Sergio')).toBe(false);
    expect(matchesHolderName('Mario Sergio A', 'Mario Sergio Almeida')).toBe(false);
    expect(matchesHolderName('Mario Sergio', '')).toBe(false);
  });
});
