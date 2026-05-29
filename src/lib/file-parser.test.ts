jest.mock('pdf-parse', () => jest.fn());

jest.mock('./logger-instance', () => ({
  createServiceLogger: jest.fn(() => ({ debug() {}, info() {}, warn() {}, error() {} })),
}));

const pdf = require('pdf-parse') as jest.Mock;
import { FileParser } from './file-parser';

beforeEach(() => jest.clearAllMocks());

describe('FileParser.extractTextFromBuffer', () => {
  it('extrai texto de PDF', async () => {
    pdf.mockResolvedValue({ text: 'conteudo pdf', numpages: 2 });
    const result = await FileParser.extractTextFromBuffer(Buffer.from('x'), 'fatura.pdf');
    expect(result).toBe('conteudo pdf');
    expect(pdf).toHaveBeenCalled();
  });

  it('lê CSV como utf-8', async () => {
    const result = await FileParser.extractTextFromBuffer(Buffer.from('a;b;c'), 'extrato.csv');
    expect(result).toBe('a;b;c');
  });

  it('usa leitura utf-8 padrão para outras extensões', async () => {
    const result = await FileParser.extractTextFromBuffer(Buffer.from('texto'), 'nota.txt');
    expect(result).toBe('texto');
  });

  it('relança erro quando extração de PDF falha', async () => {
    pdf.mockRejectedValue(new Error('pdf corrompido'));
    await expect(FileParser.extractTextFromBuffer(Buffer.from('x'), 'a.pdf')).rejects.toThrow('pdf corrompido');
  });

  it('funciona quando logger-instance não está disponível (catch -> null)', async () => {
    jest.resetModules();
    jest.doMock('./logger-instance', () => ({
      createServiceLogger: () => { throw new Error('logger indisponível'); },
    }));
    jest.doMock('pdf-parse', () => jest.fn());
    const { FileParser: Isolated } = require('./file-parser');
    const result = await Isolated.extractTextFromBuffer(Buffer.from('texto'), 'a.txt');
    expect(result).toBe('texto');
  });
});
