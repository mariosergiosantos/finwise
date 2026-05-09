import { aiAdapter, getAIAdapter, AIAdapter } from './ai-adapter';
import { geminiModel } from './gemini';
import { ollamaClient } from './ollama';
import { setLogger } from './logger-instance';

jest.mock('./gemini', () => ({
  geminiModel: {
    generateContent: jest.fn(),
  },
}));

jest.mock('./ollama', () => ({
  ollamaClient: {
    generate: jest.fn(),
  },
}));

describe('AIAdapter', () => {
  beforeAll(() => {
    const dummyLogger = {
      debug: jest.fn(),
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      child: jest.fn().mockReturnThis(),
    };
    setLogger(dummyLogger as any);
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('should use gemini provider as default on success', async () => {
    (geminiModel.generateContent as jest.Mock).mockResolvedValueOnce({
      response: {
        text: () => 'gemini-response',
      },
    });

    const result = await aiAdapter.generate('hello', { format: 'json' });

    expect(geminiModel.generateContent).toHaveBeenCalledWith('hello');
    expect(ollamaClient.generate).not.toHaveBeenCalled();
    expect(result).toEqual(expect.objectContaining({ text: 'gemini-response', provider: 'gemini' }));
  });

  it('should fallback to ollama if gemini fails', async () => {
    (geminiModel.generateContent as jest.Mock).mockRejectedValueOnce(new Error('Gemini API Error'));
    (ollamaClient.generate as jest.Mock).mockResolvedValueOnce({ response: 'ollama-response' });

    const result = await aiAdapter.generate('hello');

    expect(geminiModel.generateContent).toHaveBeenCalledWith('hello');
    expect(ollamaClient.generate).toHaveBeenCalled();
    expect(result).toEqual(expect.objectContaining({ text: 'ollama-response', provider: 'ollama' }));
  });

  it('should throw an error if all providers fail', async () => {
    (geminiModel.generateContent as jest.Mock).mockRejectedValueOnce(new Error('Gemini fallback Error'));
    (ollamaClient.generate as jest.Mock).mockRejectedValueOnce(new Error('Ollama connection Error'));

    await expect(aiAdapter.generate('failing prompt')).rejects.toThrow('All AI providers failed. Last error: Ollama connection Error');
  });

  it('should handle unusual ollama responses properly', async () => {
    (geminiModel.generateContent as jest.Mock).mockRejectedValueOnce(new Error('Gemini down'));
    // ollamaClient.generate returning a non-object to test String(response) branch
    (ollamaClient.generate as jest.Mock).mockResolvedValueOnce('string-response-fallback');

    const result = await aiAdapter.generate('unusual prompt');
    expect(result).toEqual(expect.objectContaining({ text: 'string-response-fallback', provider: 'ollama' }));
  });

  it('should initialize lazily properly', () => {
    const instance1 = getAIAdapter();
    const instance2 = getAIAdapter();
    expect(instance1).toBe(instance2);
  });
});
