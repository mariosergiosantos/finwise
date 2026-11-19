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

  it('sugestão sem evidência: bill_payment se saída tem texto de fatura (estorno no cartão)', () => {
    const out = tx({ id: 'e', accountId: 'brad', amountCents: 30000, description: 'Pagamento de fatura CONDOMINIO' });
    const r = detectTransfers([out, card({ description: 'ESTORNO LOJA' })], []);
    expect(r.autoPairs).toEqual([]);
    expect(r.suggestedPairs).toEqual([{ expenseId: 'e', incomeId: 'i', reason: 'bill_payment', evidence: null }]);
  });

  it('estorno acentuado ou reembolso no cartão nunca é auto', () => {
    const out = tx({ id: 'e', accountId: 'brad', amountCents: 30000, description: 'PAGTO ELETRON COBRANCA - ESCOLA' });
    for (const d of ['Estorno', 'Reembolso compra', 'Devolução']) {
      expect(detectTransfers([out, card({ description: d })], []).autoPairs).toEqual([]);
    }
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

  it('estorno no cartão nunca é auto, mesmo citando o emissor', () => {
    const r = detectTransfers([bank(52370, 'PAGTO ELETRON  COBRANCA - BANCO XP S A'), xp(52370, 'ESTORNO')], []);
    expect(r.autoPairs).toEqual([]);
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

describe('extractSentPixName', () => {
  it('extrai os dois formatos', () => {
    expect(extractSentPixName('PIX ENVIADO - DES MARIO SERGIO ALMEIDA')).toBe('MARIO SERGIO ALMEIDA');
    expect(extractSentPixName('Pix enviado para Mario Sergio')).toBe('Mario Sergio');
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
