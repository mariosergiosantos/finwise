import { listOrderBy } from './transaction-sort';

describe('listOrderBy', () => {
  it('sem escolha, mantem a ordem de sempre: data e criacao, da mais recente', () => {
    expect(listOrderBy({})).toEqual([{ transactionDate: 'desc' }, { createdAt: 'desc' }]);
  });

  it('data: segue a direcao pedida, e o padrao e da mais recente', () => {
    expect(listOrderBy({ sort: 'date' })).toEqual([{ transactionDate: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }]);
    expect(listOrderBy({ sort: 'date', order: 'asc' })).toEqual([{ transactionDate: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }]);
  });

  it('valor: do maior para o menor por padrao; desempata por data recente', () => {
    expect(listOrderBy({ sort: 'amount' })).toEqual([{ amount: 'desc' }, { transactionDate: 'desc' }, { createdAt: 'desc' }, { id: 'asc' }]);
    expect(listOrderBy({ sort: 'amount', order: 'asc' })[0]).toEqual({ amount: 'asc' });
  });

  it('descricao, categoria e conta: A-Z por padrao; categoria e conta ordenam pelo nome', () => {
    expect(listOrderBy({ sort: 'description' })[0]).toEqual({ description: 'asc' });
    expect(listOrderBy({ sort: 'category' })[0]).toEqual({ category: { name: 'asc' } });
    expect(listOrderBy({ sort: 'account', order: 'desc' })[0]).toEqual({ account: { name: 'desc' } });
  });

  it('so a direcao, sem campo, nao muda a ordem padrao', () => {
    expect(listOrderBy({ order: 'asc' })).toEqual([{ transactionDate: 'desc' }, { createdAt: 'desc' }]);
  });
});
