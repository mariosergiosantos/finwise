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

  it('should use custom model from options when model is provided', async () => {
    mockGenerate.mockResolvedValueOnce({ response: 'custom model response' });
    const result = await ollamaClient.generate({ model: 'mistral', prompt: 'test custom' });
    expect(mockGenerate).toHaveBeenCalledWith(
      expect.objectContaining({ model: 'mistral', prompt: 'test custom', stream: false })
    );
    expect(result).toBeDefined();
  });

  it('should use OLLAMA_MODEL as default when model is not provided', async () => {
    mockGenerate.mockResolvedValueOnce({ response: 'default model response' });
    const { OLLAMA_MODEL } = require('./ollama');
    await ollamaClient.generate({ prompt: 'test default' });
    expect(mockGenerate).toHaveBeenCalledWith(
      expect.objectContaining({ model: OLLAMA_MODEL })
    );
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

  it('should use default OLLAMA_HOST when env var is not set', async () => {
    // Save and unset the env var
    const savedHost = process.env.OLLAMA_HOST;
    delete process.env.OLLAMA_HOST;

    jest.resetModules();
    jest.doMock('ollama', () => ({
      Ollama: jest.fn().mockImplementation(() => ({ generate: mockGenerate })),
    }));

    const { ollamaClient: freshClient } = require('./ollama');
    mockGenerate.mockResolvedValueOnce({ response: 'default host response' });

    const result = await freshClient.generate({ prompt: 'test' });
    expect(result).toBeDefined();

    // Restore env var
    if (savedHost !== undefined) process.env.OLLAMA_HOST = savedHost;
    jest.resetModules();
  });

  it('should use default OLLAMA_MODEL when env var is not set', async () => {
    const savedModel = process.env.OLLAMA_MODEL;
    delete process.env.OLLAMA_MODEL;

    jest.resetModules();
    jest.doMock('ollama', () => ({
      Ollama: jest.fn().mockImplementation(() => ({ generate: mockGenerate })),
    }));

    const { OLLAMA_MODEL: defaultModel } = require('./ollama');
    expect(defaultModel).toBe('llama3');

    if (savedModel !== undefined) process.env.OLLAMA_MODEL = savedModel;
    jest.resetModules();
  });

  it('should throw and log error when generation fails with initialized logger', async () => {
    // First call succeeds (initializes logger), second call fails
    mockGenerate.mockResolvedValueOnce({ response: 'first call ok' });
    await ollamaClient.generate({ prompt: 'first' });

    mockGenerate.mockRejectedValueOnce(new Error('Second call failed'));
    await expect(ollamaClient.generate({ prompt: 'second fail' })).rejects.toThrow('Second call failed');
  });
});
