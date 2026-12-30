import { matchRefunds, namesCompatible, refundMerchantKey, type RefundCandidate } from './refund-matching.rules';

let seq = 0;
const row = (over: Partial<RefundCandidate>): RefundCandidate => ({
  id: over.id ?? `t${(seq += 1)}`, accountId: 'cartao', isCard: true, type: 'expense', amountCents: 10000,
  date: '2026-11-10', description: 'LOJA AZUL', linkable: true, ...over,
});
const purchase = (over: Partial<RefundCandidate> = {}) => row({ id: 'compra', ...over });
const credit = (over: Partial<RefundCandidate> = {}) => row({ id: 'estorno', type: 'income', date: '2026-11-20', description: 'ESTORNO LOJA AZUL', ...over });
const pix = (over: Partial<RefundCandidate>) => row({ accountId: 'banco', isCard: false, ...over });
const LINKED = [{ refundId: 'estorno', originalId: 'compra' }];

describe('cartão', () => {
  it.each([
    ['com texto de estorno', 'ESTORNO LOJA AZUL'],
    ['só com o nome da loja', 'LOJA AZUL'],
    ['com prefixo do intermediador', 'Estorno de compra - PAG*LOJA AZUL'],
    ['com texto entre parênteses', 'Loja Azul (Cancelamento)'],
  ])('vincula o crédito da mesma loja %s', (_name, description) => {
    expect(matchRefunds([purchase(), credit({ description })])).toEqual(LINKED);
  });

  it('vincula no mesmo dia e em até 120 dias; antes da compra ou depois disso, não', () => {
    const on = (date: string) => matchRefunds([purchase(), credit({ date })]);
    expect(on('2026-11-10')).toEqual(LINKED);
    expect(on('2027-03-10')).toEqual(LINKED);
    expect(on('2027-03-11')).toEqual([]);
    expect(on('2026-11-09')).toEqual([]);
  });

  it.each([
    ['outra loja', credit({ description: 'ESTORNO LOJA VERDE' })],
    ['valor diferente (devolução parcial é manual)', credit({ amountCents: 9999 })],
    ['outra conta', credit({ accountId: 'outro' })],
    ['pagamento de fatura', credit({ description: 'Pagamento recebido' })],
    ['crédito sem nome de loja', credit({ description: 'ESTORNO' })],
  ])('não vincula: %s', (_name, refund) => {
    expect(matchRefunds([purchase({ description: refund.description === 'Pagamento recebido' ? 'recebido' : 'LOJA AZUL' }), refund])).toEqual([]);
  });

  it('duas compras possíveis ou dois créditos iguais: não decide sozinho', () => {
    expect(matchRefunds([purchase(), purchase({ id: 'outra' }), credit()])).toEqual([]);
    expect(matchRefunds([purchase(), credit(), credit({ id: 'outro' })])).toEqual([]);
  });

  it('parcelas iguais da mesma compra são candidatas concorrentes', () => {
    expect(matchRefunds([purchase({ description: 'LOJA AZUL 01/03' }), purchase({ id: 'p2', description: 'LOJA AZUL 02/03' }), credit()])).toEqual([]);
  });
});

describe('variações de texto no cartão', () => {
  it.each([
    ['AMAZON BR', 'Estorno de compra em AMAZON BR'],
    ['AMAZON BR', 'EST AMAZON BR'],
    ['AMAZON BR', 'DEV COMPRA AMAZON BR'],
    ['AMAZON BR', 'CRED. COMPRA AMAZON BR'],
    ['MP *LOJA AZUL', 'ESTORNO MP LOJA AZUL'],
    ['EC *LOJA PAGAMENTOS', 'ESTORNO EC *LOJA PAGAMENTOS'],
  ])('%s ← %s', (original, description) => {
    expect(matchRefunds([purchase({ description: original }), credit({ description })])).toEqual(LINKED);
  });
});

describe('variações de texto no Pix', () => {
  it.each([
    ['PIX QRS PADARIA CENTRAL12/03', 'PIX DEVOLVIDO PADARIA CENTRAL'],
    ['PIX QR CODE DINAMICO DES: PADARIA CENTRAL', 'PIX DEVOLVIDO PADARIA CENTRAL'],
    ['PAGAMENTO PIX MARIA SOUZA', 'PIX DEVOLVIDO MARIA SOUZA'],
  ])('%s ← %s', (original, description) => {
    expect(matchRefunds([
      pix({ id: 'compra', description: original }),
      pix({ id: 'estorno', type: 'income', date: '2026-11-12', description }),
    ])).toEqual(LINKED);
  });

  it('"dev" no nome de quem recebeu não é devolução', () => {
    expect(matchRefunds([
      pix({ id: 'compra', type: 'income', description: 'PIX RECEBIDO' }),
      pix({ id: 'estorno', date: '2026-11-12', description: 'PIX ENVIADO DEV SOLUCOES LTDA' }),
    ])).toEqual([]);
  });

  it('devolução sem nome com um Pix para conta própria na disputa: não decide', () => {
    const back = pix({ id: 'estorno', type: 'income', date: '2026-11-12', description: 'PIX DEVOLVIDO' });
    const paid = pix({ id: 'compra', description: 'PIX ENVIADO JOSE LIMA' });
    const own = pix({ id: 'proprio', description: 'PIX ENVIADO MARIO', linkable: false });
    expect(matchRefunds([paid, back])).toEqual(LINKED);
    expect(matchRefunds([paid, own, back])).toEqual([]);
    expect(matchRefunds([own, back])).toEqual([]);
  });
});

describe('Pix', () => {
  const sent = pix({ id: 'compra', description: 'PIX ENVIADO - DES MARIA APARECIDA SOUZA 10/11' });
  const received = pix({ id: 'compra', type: 'income', description: 'PIX RECEBIDO - REM JOAO PEREIRA' });

  it.each([
    ['com o nome inteiro', 'PIX DEVOLVIDO MARIA APARECIDA SOUZA'],
    ['com o nome cortado', 'PIX DEVOLVIDO - REM MARIA APARECI'],
    ['sem nome', 'Devolução de Pix'],
    ['abreviado', 'DEV PIX MARIA APARECIDA'],
  ])('Pix enviado que voltou, %s', (_name, description) => {
    expect(matchRefunds([sent, pix({ id: 'estorno', type: 'income', date: '2026-11-12', description })])).toEqual(LINKED);
  });

  it('Pix recebido e devolvido: a despesa abate a receita', () => {
    expect(matchRefunds([received, pix({ id: 'estorno', date: '2026-11-10', description: 'PIX DEVOLVIDO JOAO PEREIRA' })])).toEqual(LINKED);
  });

  it.each([
    ['sem texto de devolução', { type: 'income' as const, description: 'PIX RECEBIDO - REM MARIA APARECIDA SOUZA' }],
    ['nome diferente', { type: 'income' as const, description: 'PIX DEVOLVIDO CARLOS LIMA' }],
    ['devolução que não é de Pix', { type: 'income' as const, description: 'TED DEVOLVIDA MARIA APARECIDA SOUZA' }],
    ['mais de 90 dias depois', { type: 'income' as const, date: '2027-02-09', description: 'PIX DEVOLVIDO MARIA APARECIDA SOUZA' }],
    ['mesmo sentido', { type: 'expense' as const, description: 'PIX DEVOLVIDO MARIA APARECIDA SOUZA' }],
  ])('não vincula: %s', (_name, over) => {
    expect(matchRefunds([sent, pix({ id: 'estorno', date: '2026-11-12', ...over })])).toEqual([]);
  });

  it('o original precisa ser um Pix, e não outra devolução', () => {
    const refund = pix({ id: 'estorno', type: 'income', date: '2026-11-12', description: 'PIX DEVOLVIDO MARIA APARECIDA SOUZA' });
    expect(matchRefunds([{ ...sent, description: 'BOLETO MARIA APARECIDA SOUZA' }, refund])).toEqual([]);
    expect(matchRefunds([{ ...sent, description: 'PIX DEVOLVIDO MARIA APARECIDA SOUZA' }, refund])).toEqual([]);
  });

  it('o nome desempata: só o Pix da pessoa certa é candidato', () => {
    const other = pix({ id: 'outro', description: 'PIX ENVIADO PARA CARLOS LIMA' });
    const refund = pix({ id: 'estorno', type: 'income', date: '2026-11-12', description: 'PIX DEVOLVIDO MARIA APARECIDA SOUZA' });
    expect(matchRefunds([sent, other, refund])).toEqual(LINKED);
  });
});

describe('auxiliares', () => {
  it('refundMerchantKey ignora as palavras de estorno dos dois lados', () => {
    expect(refundMerchantKey('Estorno de compra - Loja Azul')).toBe(refundMerchantKey('Loja Azul'));
    expect(refundMerchantKey('Estorno')).toBe('');
  });

  it('namesCompatible aceita só corte no fim', () => {
    expect(namesCompatible(['maria', 'souza'], ['maria', 'souza', 'lima'])).toBe(true);
    expect(namesCompatible(['maria', 'sou'], ['maria', 'souza'])).toBe(true);
    expect(namesCompatible(['mar', 'souza'], ['maria', 'souza'])).toBe(false);
    expect(namesCompatible(['maria', 'lima'], ['maria', 'souza'])).toBe(false);
    expect(namesCompatible([], ['maria'])).toBe(true);
  });
});

describe('compra trocada por parcelamento (Inter)', () => {
  const bought = (over: Partial<RefundCandidate> = {}) => purchase({ description: 'BAR DA ESQUINA SAO PAULO BRA', ...over });
  const swap = (over: Partial<RefundCandidate> = {}) => credit({ description: 'COMPRA PARCELADA INTER', date: '2026-11-13', ...over });

  it('o crédito anula a compra original, de outra loja', () => {
    expect(matchRefunds([bought(), swap()])).toEqual(LINKED);
  });

  it('duas compras possíveis, prazo longo, outro valor ou conta corrente: não vincula', () => {
    expect(matchRefunds([bought(), bought({ id: 'c2' }), swap()])).toEqual([]);
    expect(matchRefunds([bought(), swap({ date: '2026-12-20' })])).toEqual([]);
    expect(matchRefunds([bought(), swap({ amountCents: 9999 })])).toEqual([]);
    expect(matchRefunds([bought({ isCard: false }), swap({ isCard: false })])).toEqual([]);
  });
});

describe('boleto devolvido (Itaú)', () => {
  const paid = (over: Partial<RefundCandidate> = {}) => pix({ id: 'compra', description: 'Pagamento de boleto ITAU-UNIBANCO HOLDING S/A', ...over });
  const back = (over: Partial<RefundCandidate> = {}) => pix({ id: 'estorno', type: 'income', date: '2026-11-13', description: 'Entrada ITAU UNIBANCO S.A.', ...over });

  it('a entrada do banco no mesmo valor anula o boleto', () => {
    expect(matchRefunds([paid(), back()])).toEqual(LINKED);
  });

  it.each([
    ['depois de 10 dias', paid(), back({ date: '2026-11-21' })],
    ['a saída não é boleto', paid({ description: 'Pix enviado LOJA' }), back()],
    ['a entrada é de outra pessoa', paid(), back({ description: 'Pix recebido Andreia' })],
    ['no cartão', paid({ isCard: true }), back({ isCard: true })],
  ])('não vincula: %s', (_name, original, refund) => {
    expect(matchRefunds([original, refund])).toEqual([]);
  });
});
