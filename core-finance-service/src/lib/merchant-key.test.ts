import { merchantKey, sanitizeForAi } from './merchant-key';

describe('sanitizeForAi', () => {
  it.each([
    ['Pix para 123.456.789-01', 'Pix para [CPF]'],
    ['Pagamento 12.345.678/0001-90', 'Pagamento [CNPJ]'],
    ['Transferencia para user@example.com', 'Transferencia para [EMAIL]'],
    ['Conta 123456789012 João', 'Conta [NUM_CONTA] João'],
    ['Recarga (11) 98765-4321', 'Recarga [TEL]'],
  ])('mascara dado pessoal em %s', (input, expected) => {
    expect(sanitizeForAi(input)).toBe(expected);
  });

  it('nao remove a data do final (isso e papel da chave)', () => {
    expect(sanitizeForAi('PADARIA 12/05')).toBe('PADARIA 12/05');
  });
});

describe('merchantKey', () => {
  it('ignora caixa, acento e pontuacao', () => {
    expect(merchantKey('  PADARIA São João!! ')).toBe('padaria sao joao');
  });

  it('remove parcela, data e codigos longos', () => {
    expect(merchantKey('MERCADO EXTRA PARC 03/12')).toBe('mercado extra');
    expect(merchantKey('MERCADO EXTRA parcela 3 de 12')).toBe('mercado extra');
    expect(merchantKey('MERCADO EXTRA 12/05')).toBe('mercado extra');
    expect(merchantKey('MERCADO EXTRA 4821937')).toBe('mercado extra');
  });

  it('remove prefixo de adquirente antes do asterisco', () => {
    expect(merchantKey('PAG*PADARIA CENTRAL')).toBe('padaria central');
    expect(merchantKey('MP*Loja X')).toBe('loja x');
  });

  it('remove CPF, CNPJ e e-mail', () => {
    expect(merchantKey('PIX 123.456.789-01 Maria')).toBe('pix maria');
    expect(merchantKey('Boleto 12.345.678/0001-90 Escola')).toBe('boleto escola');
    expect(merchantKey('TED a@b.com Joao')).toBe('ted joao');
  });

  it('mantem numeros curtos que fazem parte do nome', () => {
    expect(merchantKey('99 Tecnologia')).toBe('99 tecnologia');
  });

  it('devolve vazio quando nao sobra identificador', () => {
    expect(merchantKey('12/05')).toBe('');
    expect(merchantKey('  ')).toBe('');
    expect(merchantKey('ab')).toBe('');
  });

  it('limita o tamanho', () => {
    expect(merchantKey('a'.repeat(300)).length).toBeLessThanOrEqual(120);
  });

  it('mesmo estabelecimento, descricoes diferentes: mesma chave', () => {
    expect(merchantKey('PAG*PADARIA 01/12')).toBe(merchantKey('padaria'));
  });
});
