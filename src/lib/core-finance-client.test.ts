jest.mock('../config/env', () => ({
  env: { CORE_FINANCE_SERVICE_URL: 'http://core.test' },
}));

jest.mock('./internal-jwt', () => ({
  signInternalToken: jest.fn(() => 'signed-internal-token'),
}));

import { coreFinanceClient } from './core-finance-client';

const admin = { id: 'admin-1', role: 'SUPERADMIN' };

beforeEach(() => {
  global.fetch = jest.fn();
});

function mockFetch(value: any) {
  (global.fetch as jest.Mock).mockResolvedValue(value);
}

describe('coreFinanceClient', () => {
  it('listSystemCategories faz GET na raiz sem acting admin', async () => {
    mockFetch({ status: 200, ok: true, json: async () => [{ id: 'c1' }] });
    expect(await coreFinanceClient.listSystemCategories()).toEqual([{ id: 'c1' }]);
    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('http://core.test/internal/admin/categories/');
    expect(opts.headers['X-Acting-Admin-Id']).toBeUndefined();
  });

  it('createSystemCategory faz POST com body e acting admin', async () => {
    mockFetch({ status: 201, ok: true, json: async () => ({ id: 'c1' }) });
    await coreFinanceClient.createSystemCategory({ name: 'Casa' }, admin);
    const [url, opts] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toBe('http://core.test/internal/admin/categories/');
    expect(opts.method).toBe('POST');
    expect(opts.headers['X-Acting-Admin-Id']).toBe('admin-1');
    expect(JSON.parse(opts.body)).toEqual({ name: 'Casa' });
  });

  it('deleteSystemCategory com 204 retorna objeto vazio', async () => {
    const json = jest.fn();
    mockFetch({ status: 204, ok: true, json });
    await expect(coreFinanceClient.deleteSystemCategory('c1', admin)).resolves.toEqual({});
    expect(json).not.toHaveBeenCalled();
  });

  it('resposta não-ok lança erro com statusCode e mensagem do serviço', async () => {
    mockFetch({ status: 404, ok: false, json: async () => ({ message: 'Não encontrado' }) });
    await expect(coreFinanceClient.getSystemCategory('c1', admin)).rejects.toMatchObject({ statusCode: 404, message: 'Não encontrado' });
  });

  it('resposta não-ok usa mensagem padrão quando ausente', async () => {
    mockFetch({ status: 500, ok: false, json: async () => ({}) });
    await expect(coreFinanceClient.updateSystemCategory('c1', {}, admin)).rejects.toMatchObject({ statusCode: 500, message: 'Erro no core-finance-service' });
  });
});
