import { normalizeForHints, suggestCategory } from './category-hints';

const expense = (description: string, ownerNames?: string[]) => suggestCategory({ description, type: 'expense' }, { ownerNames });
const income = (description: string, ownerNames?: string[]) => suggestCategory({ description, type: 'income' }, { ownerNames });

describe('normalizeForHints', () => {
  it('tira acento, caixa, pontuação e espaços repetidos', () => {
    expect(normalizeForHints('  Pix  Enviado—JOÃO/da  Silva ')).toBe('PIX ENVIADO JOAO DA SILVA');
  });
});

describe('PIX/TED de e para pessoas', () => {
  it('PIX e TED enviados para uma pessoa são despesa em "Enviado a pessoas"', () => {
    expect(expense('PIX ENVIADO Angela Maria Macedo')).toMatchObject({ parent: 'PIX e Transferências', sub: 'Enviado a pessoas' });
    expect(expense('TED ENVIADA JONATHAN HENRIQUE')).toMatchObject({ sub: 'Enviado a pessoas' });
    expect(expense('PIX ENVIADO')).toMatchObject({ sub: 'Enviado a pessoas' });
  });

  it('PIX e TED recebidos de uma pessoa são receita em "Recebido de pessoas" e podem sair de Vendas/Reembolso', () => {
    expect(income('PIX RECEBIDO STEFANY DOS SANTOS')).toMatchObject({
      parent: 'PIX e Transferências',
      sub: 'Recebido de pessoas',
      from: ['Vendas/Reembolso'],
    });
    expect(income('TED RECEBIDA DE FULANO')).toMatchObject({ sub: 'Recebido de pessoas' });
  });

  it('o sentido tem de bater com o tipo da transação', () => {
    expect(income('PIX ENVIADO ANGELA')).toBeNull();
    expect(expense('PIX RECEBIDO ANGELA')).toBeNull();
  });

  it('PIX para empresa ou QR Code de estabelecimento não é "pessoa"', () => {
    expect(expense('PIX ENVIADO PADARIA DO ZE LTDA')).toBeNull();
    expect(expense('PIX ENVIADO MERCADO BOM PRECO')).toBeNull();
    expect(expense('PAGAMENTO DE PIX QR CODE PAG BANK')).toBeNull();
    expect(expense('PIX ENVIADO XYZ PAGAMENTOS SA')).toBeNull();
  });

  it('devolução de PIX não entra', () => {
    expect(expense('PIX DEVOLVIDO GABRIEL VIEIRA')).toBeNull();
  });

  it('PIX com o nome do próprio titular é "Transferência entre contas", não pessoa', () => {
    const own = { parent: 'PIX e Transferências', sub: 'Transferência entre contas', allowExcluded: true };
    expect(expense('PIX ENVIADO MARIO SERGIO ALMEIDA', ['Mario Sérgio Almeida'])).toMatchObject(own);
    expect(expense('PIX ENVIADO MARIO SERGIO ALM', ['Mario Sérgio Almeida'])).toMatchObject(own);
    expect(income('PIX RECEBIDO MARIO SERGIO ALMEIDA', ['MARIO SERGIO ALMEIDA'])).toMatchObject(own);
    expect(expense('PIX ENVIADO ANGELA MARIA', ['Mario Sérgio Almeida'])).toMatchObject({ sub: 'Enviado a pessoas' });
  });

  it('sem saber o titular, texto de "entre contas" do próprio banco também é transferência entre contas', () => {
    expect(expense('TRANSFERENCIA ENTRE CONTAS')).toMatchObject({ sub: 'Transferência entre contas' });
    expect(income('TED MESMA TITULARIDADE')).toMatchObject({ sub: 'Transferência entre contas' });
  });

  it('nome de titular vazio não bloqueia nada', () => {
    expect(expense('PIX ENVIADO ANGELA', ['  ', ''])).toMatchObject({ sub: 'Enviado a pessoas' });
  });
});

describe('pagamento de fatura do cartão', () => {
  const FATURA = { parent: 'PIX e Transferências', sub: 'Pagamento de fatura do cartão', allowExcluded: true };

  it('reconhece o débito na conta e o crédito no cartão', () => {
    expect(expense('Pagamento de fatura Fatura Paga Personnalite')).toMatchObject(FATURA);
    expect(expense('PAGAMENTO DE FATURA')).toMatchObject(FATURA);
    expect(expense('PAGTO ELETRON COBRANCA - BANCO BRADESCARD S/A - DOCTO: 141')).toMatchObject(FATURA);
    expect(income('Pagamento recebido')).toMatchObject(FATURA);
    expect(income('PAGAMENTO COM SALDO EM CONTA')).toMatchObject(FATURA);
  });

  it('pode sair de onde a IA costuma colocar (Empréstimos/Parcelas, Vendas/Reembolso)', () => {
    expect(expense('PAGAMENTO DE FATURA')?.from).toEqual(expect.arrayContaining(['Empréstimos/Parcelas']));
    expect(income('Pagamento recebido')?.from).toEqual(expect.arrayContaining(['Vendas/Reembolso']));
  });

  it('parcelamento de fatura é financiamento, não pagamento de fatura', () => {
    expect(expense('PARCELAMEN FATURA')).toBeNull();
    expect(expense('PARCELAMENTO DE FATURA')).toBeNull();
  });

  it('o sentido segue o tipo (crédito no cartão é receita; "pagamento recebido" como despesa não)', () => {
    expect(expense('Pagamento recebido')).toBeNull();
  });
});

describe('estabelecimentos conhecidos', () => {
  it.each([
    ['AMAZONMKTPLC ASQUE', 'Compras', 'Marketplace/Lojas online'],
    ['MERCADOLIVRE GIGAN', 'Compras', 'Marketplace/Lojas online'],
    ['SHOPEE SHOPEE INPO', 'Compras', 'Marketplace/Lojas online'],
    ['MLP KABUM KABUM', 'Compras', 'Marketplace/Lojas online'],
    ['CASASBAHIACOM RIO DE JAN', 'Compras', 'Marketplace/Lojas online'],
    ['SAMSUNG NO ITAU SAO PAULO', 'Compras', 'Eletrônicos/Hardware'],
    ['LOJAS RENNER FL', 'Compras', 'Roupas/Acessórios'],
    ['COBASI INTERLAR', 'Compras', 'Pets (Ração/Vet)'],
    ['UBER PENDING', 'Transporte', 'Uber/99'],
    ['DL UBERRIDES SAO P', 'Transporte', 'Uber/99'],
    ['TAGITAU MARIOSANTOS', 'Transporte', 'Pedágio/Estacionamento'],
    ['ABASTEC ABASTECE AI', 'Transporte', 'Combustível'],
    ['DROGARIA SAO PAULO', 'Saúde', 'Farmácia'],
    ['ALURA SAO PAULO', 'Educação', 'Cursos/Workshop'],
    ['HTM CURSOFLUEN CURITIBA', 'Educação', 'Cursos/Workshop'],
    ['EBN SPOTIFY', 'Lazer/Entretenimento', 'Streaming (Netflix/Spotify)'],
    ['IOF COMPRA INTERNACIONAL', 'Outros', 'Encargos/Impostos'],
    ['OPENAI *CHATGPT SUBSCR', 'Assinaturas', 'Software/IA/Nuvem'],
  ])('%s -> %s > %s', (description, parent, sub) => {
    expect(expense(description)).toMatchObject({ parent, sub });
  });

  it('UBER EATS é delivery, não corrida', () => {
    expect(expense('UBER EATS PEDIDO')).toMatchObject({ parent: 'Alimentação', sub: 'Delivery/Lanches' });
  });

  it('ChatGPT mal classificado como imposto pode ser corrigido', () => {
    expect(expense('OPENAI *CHATGPT SUBSCR')).toMatchObject({ from: ['Encargos/Impostos'] });
  });

  it('despesas conhecidas não valem para receita', () => {
    expect(income('AMAZON ESTORNO')).toBeNull();
  });

  it('descrição desconhecida ou vazia não sugere nada', () => {
    expect(expense('PADARIA PAO QUENTE')).toBeNull();
    expect(expense('')).toBeNull();
  });
});

describe('o que parece compra mas não é', () => {
  it('Amazon AWS é nuvem, não marketplace', () => {
    expect(expense('Amazon Aws Servicos Br')).toMatchObject({ parent: 'Assinaturas', sub: 'Software/IA/Nuvem' });
    expect(expense('AWS EMEA')).toMatchObject({ sub: 'Software/IA/Nuvem' });
  });

  it('desconto, antecipação, estorno e reembolso do lojista não viram compra', () => {
    expect(expense('Desconto Antecipação KaBuM')).toBeNull();
    expect(expense('ESTORNO AMAZON BR')).toBeNull();
    expect(expense('REEMBOLSO SHOPEE')).toBeNull();
  });

  it('a compra normal no mesmo lojista continua marketplace', () => {
    expect(expense('KaBuM - NuPay - Parcela 7/8')).toMatchObject({ sub: 'Marketplace/Lojas online' });
  });
});

describe('PIX de empresa que parece nome de pessoa', () => {
  it('"SA" e fundos garantidores são empresa, não pessoa', () => {
    expect(income('PIX RECEBIDO REM Méliuz SA')).toBeNull();
    expect(income('TED RECEBIDA FUNDO GARANTIDOR DE CREDITOS')).toBeNull();
  });
});
