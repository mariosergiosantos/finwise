import { toSmsText } from './sms-text';

describe('toSmsText', () => {
  it('remove acentos e cedilha, preservando o restante', () => {
    expect(toSmsText('Você atingiu a meta "Orçamento" — açúcar! Ñ')).toBe('Voce atingiu a meta "Orcamento" — acucar! N');
  });

  it('troca espaço não separável (o do "R$ 1.500,00") por espaço comum', () => {
    expect(toSmsText('R$ 1.500,00 e 12:30 AM')).toBe('R$ 1.500,00 e 12:30 AM');
  });

  it('não altera texto simples', () => {
    expect(toSmsText('FinWise: R$ 10,00 (09/2026)')).toBe('FinWise: R$ 10,00 (09/2026)');
  });
});
