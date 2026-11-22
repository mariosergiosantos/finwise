jest.mock('../../lib/prisma', () => ({ prisma: { transaction: { findMany: jest.fn() } } }));
jest.mock('./transaction.service', () => ({
  transactionService: { delete: jest.fn(), update: jest.fn(), assertCategoryChoice: jest.fn() },
}));

import { prisma } from '../../lib/prisma';
import { transactionService } from './transaction.service';
import { TransactionBatchService } from './transaction-batch.service';

const findMany = prisma.transaction.findMany as jest.Mock;
const del = transactionService.delete as jest.Mock;
const update = transactionService.update as jest.Mock;
const assertCategoryChoice = transactionService.assertCategoryChoice as jest.Mock;
const service = new TransactionBatchService();

const ids = ['a', 'b', 'c'];
const own = (list: string[]) => findMany.mockResolvedValue(list.map((id) => ({ id })));

beforeEach(() => {
  jest.resetAllMocks();
  own(ids);
});

describe('TransactionBatchService.delete', () => {
  it('exclui cada transação pelo mesmo caminho da exclusão individual', async () => {
    del.mockResolvedValue({ ok: true });

    const result = await service.run('user-1', { action: 'delete', ids });

    expect(del.mock.calls.map(([id, userId]) => [id, userId])).toEqual([['a', 'user-1'], ['b', 'user-1'], ['c', 'user-1']]);
    expect(result).toEqual({ done: 3, skipped: [] });
  });

  it('só considera as do próprio usuário: id alheio ou inexistente é ignorado sem chamar a exclusão', async () => {
    own(['a']);
    del.mockResolvedValue({ ok: true });

    const result = await service.run('user-1', { action: 'delete', ids });

    expect(findMany.mock.calls[0][0].where).toMatchObject({ userId: 'user-1', id: { in: ids } });
    expect(del).toHaveBeenCalledTimes(1);
    expect(result.done).toBe(1);
    expect(result.skipped).toEqual([{ id: 'b', reason: 'notFound' }, { id: 'c', reason: 'notFound' }]);
  });

  it('o que o banco ou o investimento impede vira "ignorada" com o motivo, e o resto segue', async () => {
    del.mockResolvedValueOnce({ readOnly: true }).mockResolvedValueOnce({ conflict: true }).mockResolvedValueOnce({ ok: true });

    const result = await service.run('user-1', { action: 'delete', ids });

    expect(result).toEqual({
      done: 1,
      skipped: [{ id: 'a', reason: 'readOnly' }, { id: 'b', reason: 'conflict' }],
    });
  });

  it('as duas pontas de uma transferência selecionadas: a segunda já saiu junto com a primeira e conta como feita', async () => {
    del.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ notFound: true }).mockResolvedValueOnce({ ok: true });

    const result = await service.run('user-1', { action: 'delete', ids });

    expect(result).toEqual({ done: 3, skipped: [] });
  });
});

describe('TransactionBatchService.categorize', () => {
  const action = { action: 'categorize' as const, ids, categoryId: 'cat-1', subCategoryId: 'sub-1' };

  it('aplica a categoria e a subcategoria pelo mesmo caminho da edição individual', async () => {
    update.mockResolvedValue({ id: 'x' });

    const result = await service.run('user-1', action);

    expect(update).toHaveBeenCalledTimes(3);
    expect(update).toHaveBeenCalledWith('a', 'user-1', { categoryId: 'cat-1', subCategoryId: 'sub-1' });
    expect(result).toEqual({ done: 3, skipped: [] });
  });

  it('categoria inválida: recusa o lote inteiro antes de mexer em qualquer lançamento (TX-03)', async () => {
    assertCategoryChoice.mockRejectedValue(Object.assign(new Error('Categoria informada não encontrada.'), { statusCode: 400 }));

    await expect(service.run('user-1', action)).rejects.toMatchObject({ statusCode: 400 });

    expect(assertCategoryChoice).toHaveBeenCalledWith('user-1', { categoryId: 'cat-1', subCategoryId: 'sub-1' });
    expect(update).not.toHaveBeenCalled();
  });

  it('a exclusão em lote não valida categoria', async () => {
    del.mockResolvedValue({ ok: true });

    await service.run('user-1', { action: 'delete', ids });

    expect(assertCategoryChoice).not.toHaveBeenCalled();
  });

  it('ponta de transferência não é editável: vira "ignorada" e o resto segue', async () => {
    update.mockResolvedValueOnce({ transferLocked: true }).mockResolvedValue({ id: 'x' });

    const result = await service.run('user-1', action);

    expect(result).toEqual({ done: 2, skipped: [{ id: 'a', reason: 'transferLocked' }] });
  });

  it('id que não é do usuário nem chega na edição', async () => {
    own([]);

    const result = await service.run('user-1', action);

    expect(update).not.toHaveBeenCalled();
    expect(result).toEqual({
      done: 0,
      skipped: [{ id: 'a', reason: 'notFound' }, { id: 'b', reason: 'notFound' }, { id: 'c', reason: 'notFound' }],
    });
  });
});
