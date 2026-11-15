import type { PluggyAccount } from '../../lib/pluggy.client';
import { MEUPLUGGY_CONNECTOR_ID, resolveBankFromAccounts } from './open-finance.banks';

const bankAccount = (transferNumber: string | null, name = 'Conta'): PluggyAccount => ({
  id: 'a',
  type: 'BANK',
  subtype: 'CHECKING_ACCOUNT',
  name,
  balance: 0,
  bankData: { transferNumber },
});

const card = (name: string): PluggyAccount => ({ id: 'c', type: 'CREDIT', subtype: 'CREDIT_CARD', name, balance: 0 });

describe('resolveBankFromAccounts', () => {
  it('conector MeuPluggy e o id 200', () => {
    expect(MEUPLUGGY_CONNECTOR_ID).toBe(200);
  });

  it.each([
    ['341/0001/00000001-9', 'Itaú'],
    ['237/0001/00000001-9', 'Bradesco'],
    ['348/0001/00000001-9', 'XP'],
    ['102/0001/00000001-9', 'XP'],
    ['260/0001/00000001-9', 'Nubank'],
  ])('reconhece o banco pelo codigo no transferNumber (%s -> %s)', (transferNumber, name) => {
    expect(resolveBankFromAccounts([bankAccount(transferNumber)])?.name).toBe(name);
  });

  it('o codigo vence o nome da conta', () => {
    expect(resolveBankFromAccounts([bankAccount('237/0001/1-9', 'itau')])?.name).toBe('Bradesco');
  });

  it('o cartao do item herda o banco da conta corrente do mesmo item', () => {
    const accounts = [card('VISA INFINITE PRIME'), bankAccount('237/0001/1-9', 'Banco Bradesco')];

    expect(resolveBankFromAccounts(accounts)?.name).toBe('Bradesco');
  });

  it('sem codigo conhecido, usa o nome das contas', () => {
    expect(resolveBankFromAccounts([bankAccount('999/0001/1-9', 'Conta XP')])?.name).toBe('XP');
    expect(resolveBankFromAccounts([card('Cartão XP Visa Infinite')])?.name).toBe('XP');
    expect(resolveBankFromAccounts([card('PERSONNALITE MC BLACK')])?.name).toBe('Itaú');
    expect(resolveBankFromAccounts([bankAccount(null, 'itau')])?.name).toBe('Itaú');
  });

  it('ignora acentos e maiusculas no nome da conta', () => {
    expect(resolveBankFromAccounts([card('ITAÚ Personnalité')])?.name).toBe('Itaú');
    expect(resolveBankFromAccounts([card('Cartão Itaú Uniclass')])?.name).toBe('Itaú');
  });

  it('nao confunde parte de palavra com banco', () => {
    expect(resolveBankFromAccounts([card('Cartão Internacional Platinum')])).toBeNull();
    expect(resolveBankFromAccounts([card('Express Gold')])).toBeNull();
  });

  it('transferNumber fora do padrao nao quebra', () => {
    expect(resolveBankFromAccounts([bankAccount('lixo')])).toBeNull();
    expect(resolveBankFromAccounts([bankAccount('')])).toBeNull();
  });

  it('devolve cor e sigla do banco', () => {
    expect(resolveBankFromAccounts([bankAccount('341/0001/1-9')])).toMatchObject({ name: 'Itaú', sigla: 'ITA', color: expect.stringMatching(/^#[0-9A-F]{6}$/i) });
  });

  it('sem pistas devolve null (a instituicao continua sendo a do conector)', () => {
    expect(resolveBankFromAccounts([])).toBeNull();
    expect(resolveBankFromAccounts([card('VISA INFINITE PRIME')])).toBeNull();
  });
});
