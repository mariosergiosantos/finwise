const baseGenerate = jest.fn();
jest.mock('ollama', () => ({
  Ollama: jest.fn().mockImplementation(() => ({ generate: (...a: unknown[]) => baseGenerate(...a) })),
}));

jest.mock('./logger-instance', () => ({
  createServiceLogger: jest.fn(() => ({ debug() {}, info() {}, warn() {}, error() {} })),
}));

import { ollamaClient, OLLAMA_MODEL } from './ollama';

beforeEach(() => jest.clearAllMocks());

describe('ollamaClient.generate', () => {
  it('chama o cliente base com model/stream e retorna o resultado (response string)', async () => {
    baseGenerate.mockResolvedValue({ response: 'texto' });
    const result = await ollamaClient.generate({ prompt: 'p' });
    expect(result).toEqual({ response: 'texto' });
    expect(baseGenerate).toHaveBeenCalledWith(expect.objectContaining({ model: OLLAMA_MODEL, stream: false }));
  });

  it('lida com resultado sem campo response string', async () => {
    baseGenerate.mockResolvedValue({ other: 1 });
    const result = await ollamaClient.generate({ prompt: 'p', model: 'custom' });
    expect(result).toEqual({ other: 1 });
  });

  it('relança erro em caso de falha', async () => {
    baseGenerate.mockRejectedValue(new Error('conn refused'));
    await expect(ollamaClient.generate({ prompt: 'p' })).rejects.toThrow('conn refused');
  });

  it('funciona quando logger-instance indisponível e sem env OLLAMA_HOST/MODEL', async () => {
    jest.resetModules();
    delete process.env.OLLAMA_HOST;
    delete process.env.OLLAMA_MODEL;
    jest.doMock('./logger-instance', () => ({
      createServiceLogger: () => { throw new Error('logger indisponível'); },
    }));
    const gen = jest.fn().mockResolvedValue({ response: 'ok' });
    jest.doMock('ollama', () => ({
      Ollama: jest.fn().mockImplementation(() => ({ generate: gen })),
    }));
    const { ollamaClient: isolated } = require('./ollama');
    // chama sem model para cobrir o default `model = OLLAMA_MODEL`
    await expect(isolated.generate({ prompt: undefined })).resolves.toBeDefined();
  });
});
