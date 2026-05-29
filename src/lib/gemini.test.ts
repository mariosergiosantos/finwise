const generateContent = jest.fn();
jest.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
    getGenerativeModel: () => ({ generateContent: (...a: unknown[]) => generateContent(...a) }),
  })),
}));

jest.mock('./logger-instance', () => ({
  createServiceLogger: jest.fn(() => ({ debug() {}, info() {}, warn() {}, error() {} })),
}));

import { geminiModel } from './gemini';

beforeEach(() => jest.clearAllMocks());

describe('geminiModel.generateContent', () => {
  it('retorna o resultado em caso de sucesso', async () => {
    const result = { response: { text: () => 'olá', candidates: [{ finishReason: 'STOP' }] } };
    generateContent.mockResolvedValue(result);
    expect(await geminiModel.generateContent('prompt')).toBe(result);
    expect(generateContent).toHaveBeenCalledWith('prompt');
  });

  it('relança o erro em caso de falha', async () => {
    generateContent.mockRejectedValue(new Error('quota'));
    await expect(geminiModel.generateContent('prompt')).rejects.toThrow('quota');
  });

  it('funciona quando logger-instance não está disponível (catch -> null) e sem GEMINI_API_KEY', async () => {
    jest.resetModules();
    delete process.env.GEMINI_API_KEY;
    jest.doMock('./logger-instance', () => ({
      createServiceLogger: () => { throw new Error('logger indisponível'); },
    }));
    const gen = jest.fn().mockResolvedValue({ response: { text: () => 'x', candidates: [] } });
    jest.doMock('@google/generative-ai', () => ({
      GoogleGenerativeAI: jest.fn().mockImplementation(() => ({ getGenerativeModel: () => ({ generateContent: gen }) })),
    }));
    const { geminiModel: isolated } = require('./gemini');
    await expect(isolated.generateContent('p')).resolves.toBeDefined();
  });
});
