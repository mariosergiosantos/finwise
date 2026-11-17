jest.mock('./reconciliation.service', () => {
  class ReconciliationError extends Error {
    constructor(message: string, readonly statusCode: number) {
      super(message);
    }
  }
  return { ReconciliationError, reconciliationService: { preview: jest.fn(), apply: jest.fn() } };
});

import { ReconciliationController } from './reconciliation.controller';
import { ReconciliationError, reconciliationService } from './reconciliation.service';
import { StatementReadError } from './statement-types';
import { previewFieldsSchema } from './reconciliation.schema';

const preview = reconciliationService.preview as jest.Mock;
const apply = reconciliationService.apply as jest.Mock;

const ACCOUNT = '8c4d7f6e-1b0a-4c8e-9f5d-3a2b1c0d9e8f';

function makeReply() {
  const reply: any = { status: jest.fn(), send: jest.fn() };
  reply.status.mockReturnValue(reply);
  return reply;
}

function makeRequest(parts: Array<Record<string, unknown>> | Error) {
  return {
    user: { sub: 'user-1' },
    log: { warn: jest.fn() },
    parts: () =>
      (async function* () {
        if (parts instanceof Error) throw parts;
        for (const part of parts) yield part;
      })(),
  } as any;
}

const filePart = { type: 'file', filename: 'fatura.xlsx', toBuffer: async () => Buffer.from('conteudo') };
const fields = (over: Record<string, string> = {}) =>
  Object.entries({ accountId: ACCOUNT, month: '11', year: '2026', ...over }).map(([fieldname, value]) => ({ type: 'field', fieldname, value }));

beforeEach(() => jest.clearAllMocks());

describe('ReconciliationController.preview', () => {
  it('lê campos e arquivo em qualquer ordem e chama o serviço com o usuário do token', async () => {
    preview.mockResolvedValue({ counts: {} });
    const reply = makeReply();

    await ReconciliationController.preview(makeRequest([filePart, ...fields({ statementTotal: '12.085,29' })]), reply);

    expect(preview).toHaveBeenCalledWith({
      userId: 'user-1',
      accountId: ACCOUNT,
      month: 11,
      year: 2026,
      statementTotalCents: 1208529,
      file: { buffer: Buffer.from('conteudo'), filename: 'fatura.xlsx' },
    });
    expect(reply.status).toHaveBeenCalledWith(200);
  });

  it('400 sem arquivo, com upload ilegível ou com campos inválidos', async () => {
    const noFile = makeReply();
    await ReconciliationController.preview(makeRequest(fields()), noFile);
    expect(noFile.status).toHaveBeenCalledWith(400);

    const broken = makeReply();
    await ReconciliationController.preview(makeRequest(new Error('stream')), broken);
    expect(broken.status).toHaveBeenCalledWith(400);

    const invalid = makeReply();
    await ReconciliationController.preview(makeRequest([filePart, ...fields({ month: '13' })]), invalid);
    expect(invalid.status).toHaveBeenCalledWith(400);
    expect(preview).not.toHaveBeenCalled();
  });

  it('ignora parte que não é texto nem arquivo', async () => {
    preview.mockResolvedValue({});
    const reply = makeReply();

    await ReconciliationController.preview(makeRequest([{ type: 'field', fieldname: 'x', value: { n: 1 } }, filePart, ...fields()]), reply);

    expect(reply.status).toHaveBeenCalledWith(200);
  });

  it('traduz erros de leitura (422 com a linha) e de regra (código do serviço); outros erros sobem', async () => {
    const reading = makeReply();
    preview.mockRejectedValueOnce(new StatementReadError('data inválida.', 7));
    await ReconciliationController.preview(makeRequest([filePart, ...fields()]), reading);
    expect(reading.status).toHaveBeenCalledWith(422);
    expect(reading.send).toHaveBeenCalledWith({ message: 'Linha 7: data inválida.', line: 7 });

    const readingNoLine = makeReply();
    preview.mockRejectedValueOnce(new StatementReadError('O arquivo está vazio.'));
    await ReconciliationController.preview(makeRequest([filePart, ...fields()]), readingNoLine);
    expect(readingNoLine.send).toHaveBeenCalledWith({ message: 'O arquivo está vazio.' });

    const rule = makeReply();
    preview.mockRejectedValueOnce(new ReconciliationError('Conta não encontrada.', 404));
    await ReconciliationController.preview(makeRequest([filePart, ...fields()]), rule);
    expect(rule.status).toHaveBeenCalledWith(404);

    preview.mockRejectedValueOnce(new Error('banco caiu'));
    await expect(ReconciliationController.preview(makeRequest([filePart, ...fields()]), makeReply())).rejects.toThrow('banco caiu');
  });
});

describe('ReconciliationController.apply', () => {
  const selection = { addLines: '[16,17]', excludeIds: `["${ACCOUNT}"]` };

  it('lê a seleção (JSON) e chama o serviço com o usuário do token', async () => {
    apply.mockResolvedValue({ added: 2 });
    const reply = makeReply();

    await ReconciliationController.apply(makeRequest([filePart, ...fields(selection)]), reply);

    expect(apply).toHaveBeenCalledWith({
      userId: 'user-1',
      accountId: ACCOUNT,
      month: 11,
      year: 2026,
      statementTotalCents: null,
      addLines: [16, 17],
      excludeIds: [ACCOUNT],
      file: { buffer: Buffer.from('conteudo'), filename: 'fatura.xlsx' },
    });
    expect(reply.status).toHaveBeenCalledWith(200);
  });

  it('seleção ausente vale lista vazia (o serviço recusa depois)', async () => {
    apply.mockResolvedValue({});
    await ReconciliationController.apply(makeRequest([filePart, ...fields()]), makeReply());
    expect(apply).toHaveBeenCalledWith(expect.objectContaining({ addLines: [], excludeIds: [] }));
  });

  it('400 sem arquivo, upload ilegível, seleção malformada, número inválido ou id que não é uuid', async () => {
    const reply = () => makeReply();

    const noFile = reply();
    await ReconciliationController.apply(makeRequest(fields(selection)), noFile);
    expect(noFile.status).toHaveBeenCalledWith(400);

    const broken = reply();
    await ReconciliationController.apply(makeRequest(new Error('stream')), broken);
    expect(broken.status).toHaveBeenCalledWith(400);

    for (const bad of [{ addLines: 'nao-e-json' }, { addLines: '[0]' }, { addLines: '[1.5]' }, { excludeIds: '["x"]' }, { addLines: '{"a":1}' }] as Array<Record<string, string>>) {
      const r = reply();
      await ReconciliationController.apply(makeRequest([filePart, ...fields(bad)]), r);
      expect(r.status).toHaveBeenCalledWith(400);
      expect(r.send).toHaveBeenCalledWith({ message: 'Seleção inválida.' });
    }
    expect(apply).not.toHaveBeenCalled();
  });

  it('traduz erros do serviço (integridade 422, leitura 422) e deixa os inesperados subirem', async () => {
    const integrity = makeReply();
    apply.mockRejectedValueOnce(new ReconciliationError('A soma não fecha.', 422));
    await ReconciliationController.apply(makeRequest([filePart, ...fields(selection)]), integrity);
    expect(integrity.status).toHaveBeenCalledWith(422);

    const reading = makeReply();
    apply.mockRejectedValueOnce(new StatementReadError('valor inválido.', 9));
    await ReconciliationController.apply(makeRequest([filePart, ...fields(selection)]), reading);
    expect(reading.send).toHaveBeenCalledWith({ message: 'Linha 9: valor inválido.', line: 9 });

    apply.mockRejectedValueOnce(new Error('banco caiu'));
    await expect(ReconciliationController.apply(makeRequest([filePart, ...fields(selection)]), makeReply())).rejects.toThrow('banco caiu');
  });
});

describe('previewFieldsSchema', () => {
  const base = { accountId: ACCOUNT, month: '3', year: '2026' };

  it('total ausente ou em branco vira null; vírgula brasileira vira centavos', () => {
    expect(previewFieldsSchema.parse(base).statementTotal).toBeNull();
    expect(previewFieldsSchema.parse({ ...base, statementTotal: '  ' }).statementTotal).toBeNull();
    expect(previewFieldsSchema.parse({ ...base, statementTotal: '1.234,56' }).statementTotal).toBe(123456);
  });

  it('recusa total ilegível ou negativo, mês fora de 1-12 e conta que não é uuid', () => {
    expect(previewFieldsSchema.safeParse({ ...base, statementTotal: 'abc' }).success).toBe(false);
    expect(previewFieldsSchema.safeParse({ ...base, statementTotal: '-5,00' }).success).toBe(false);
    expect(previewFieldsSchema.safeParse({ ...base, month: '0' }).success).toBe(false);
    expect(previewFieldsSchema.safeParse({ ...base, accountId: 'x' }).success).toBe(false);
  });
});
