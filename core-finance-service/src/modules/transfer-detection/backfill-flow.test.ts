import { parseUndoFile, runApply } from './backfill-flow';
import type { DetectionReport } from './transfer-detection.service';

const report = (ids: string[]): DetectionReport => ({
  applied: true,
  autoPairs: [],
  suggestedPairs: [],
  selfPix: [],
  discardedCardPurchases: [],
  changedTransactionIds: ids,
});

describe('parseUndoFile', () => {
  const good = (over: object = {}) => JSON.stringify({ userId: 'u1', changedTransactionIds: ['a', 'b'], ...over });

  it('lê o arquivo válido', () => {
    expect(parseUndoFile(good({ legacyLabeledTransactionIds: ['c'] }), 'u1')).toEqual({
      changedTransactionIds: ['a', 'b'],
      legacyLabeledTransactionIds: ['c'],
    });
  });

  it('campo legacyLabeledTransactionIds ausente vale vazio', () => {
    expect(parseUndoFile(good(), 'u1').legacyLabeledTransactionIds).toEqual([]);
  });

  it('erro quando o userId do arquivo difere do --user', () => {
    expect(() => parseUndoFile(good(), 'u2')).toThrow('outro usuário');
  });

  it('erro quando changedTransactionIds não é array de strings', () => {
    expect(() => parseUndoFile(good({ changedTransactionIds: [1] }), 'u1')).toThrow('changedTransactionIds');
    expect(() => parseUndoFile(good({ changedTransactionIds: 'a' }), 'u1')).toThrow('changedTransactionIds');
    expect(() => parseUndoFile(JSON.stringify({ userId: 'u1' }), 'u1')).toThrow('changedTransactionIds');
  });

  it('erro quando userId não é string ou JSON é inválido', () => {
    expect(() => parseUndoFile(JSON.stringify({ changedTransactionIds: [] }), 'u1')).toThrow('userId');
    expect(() => parseUndoFile('{', 'u1')).toThrow('JSON');
  });

  it('erro quando legacyLabeledTransactionIds tem formato errado', () => {
    expect(() => parseUndoFile(good({ legacyLabeledTransactionIds: 'x' }), 'u1')).toThrow('legacyLabeledTransactionIds');
  });
});

describe('runApply', () => {
  const now = () => new Date('2026-11-19T10:00:00.000Z');

  it('grava o arquivo logo após a detecção, e de novo com os rótulos', async () => {
    const writes: Array<{ file: string; data: Record<string, unknown> }> = [];
    const result = await runApply('u1', {
      detect: async () => report(['a']),
      classify: async () => ['z'],
      writeFile: (file, data) => writes.push({ file, data: JSON.parse(data) }),
      printFallback: jest.fn(),
      now,
    });
    expect(writes).toHaveLength(2);
    expect(writes[0].data).toMatchObject({ userId: 'u1', changedTransactionIds: ['a'], generatedAt: now().toISOString() });
    expect(writes[0].data.legacyLabeledTransactionIds).toEqual([]);
    expect(writes[1].file).toBe(writes[0].file);
    expect(writes[1].data.legacyLabeledTransactionIds).toEqual(['z']);
    expect(result.classifyError).toBeNull();
    expect(result.legacyLabeledTransactionIds).toEqual(['z']);
  });

  it('se a classificação falha, o arquivo já existe e o erro é devolvido', async () => {
    const writes: string[] = [];
    const boom = new Error('boom');
    const result = await runApply('u1', {
      detect: async () => report(['a']),
      classify: async () => {
        throw boom;
      },
      writeFile: (_file, data) => writes.push(data),
      printFallback: jest.fn(),
      now,
    });
    expect(writes).toHaveLength(1);
    expect(JSON.parse(writes[0]).changedTransactionIds).toEqual(['a']);
    expect(result.classifyError).toBe(boom);
    expect(result.file).toMatch(/^backfill-transfers-.*\.json$/);
  });

  it('se a PRIMEIRA gravação do arquivo falha, imprime os ids alterados como reserva e falha', async () => {
    const printed: string[] = [];
    const classify = jest.fn();
    await expect(
      runApply('u1', {
        detect: async () => report(['a', 'b']),
        classify,
        writeFile: () => {
          throw new Error('EROFS: read-only file system');
        },
        printFallback: (text) => printed.push(text),
        now,
      }),
    ).rejects.toThrow('arquivo de desfazer');
    expect(printed).toHaveLength(1);
    const json = JSON.parse(printed[0].slice(printed[0].indexOf('{')));
    expect(json).toMatchObject({ userId: 'u1', changedTransactionIds: ['a', 'b'] });
    expect(classify).not.toHaveBeenCalled();
  });

  it('se a detecção falha, nada é gravado', async () => {
    const writeFile = jest.fn();
    await expect(
      runApply('u1', { detect: async () => { throw new Error('x'); }, classify: async () => [], writeFile, printFallback: jest.fn(), now }),
    ).rejects.toThrow('x');
    expect(writeFile).not.toHaveBeenCalled();
  });
});
