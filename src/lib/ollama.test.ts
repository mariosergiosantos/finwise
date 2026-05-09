export const mockGenerate = jest.fn().mockResolvedValue({ response: 'mocked ollama response' });

jest.mock('ollama', () => {
  return {
    Ollama: jest.fn().mockImplementation(() => ({
      generate: mockGenerate
    }))
  };
});

import { ollamaClient } from './ollama';

describe('ollama module', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should generate content successfully', async () => {
    const result = await ollamaClient.generate({ prompt: 'test' });
    expect(result).toEqual({ response: 'mocked ollama response' });
  });

  it('should log and throw errors if generation fails', async () => {
    mockGenerate.mockRejectedValueOnce(new Error('Connection Failed'));

    await expect(ollamaClient.generate({ prompt: 'fail me' })).rejects.toThrow('Connection Failed');
  });

  it('should use OLLAMA_MODEL env var when provided', async () => {
    const { OLLAMA_MODEL } = require('./ollama');
    expect(OLLAMA_MODEL).toBe(process.env.OLLAMA_MODEL || 'llama3');
  });

  it('should handle non-string response from ollama gracefully', async () => {
    mockGenerate.mockResolvedValueOnce({ response: 12345 });
    const result = await ollamaClient.generate({ prompt: 'test' });
    expect(result).toBeDefined();
  });

  it('should work when createServiceLogger fails (catch branch)', async () => {
    jest.resetModules();

    jest.doMock('./logger-instance', () => ({
      createServiceLogger: () => { throw new Error('not initialized'); },
    }));
    jest.doMock('ollama', () => ({
      Ollama: jest.fn().mockImplementation(() => ({ generate: mockGenerate })),
    }));

    const { ollamaClient: freshClient } = require('./ollama');
    mockGenerate.mockResolvedValueOnce({ response: 'ok' });

    const result = await freshClient.generate({ prompt: 'test' });
    expect(result).toEqual({ response: 'ok' });

    jest.resetModules();
  });
});
