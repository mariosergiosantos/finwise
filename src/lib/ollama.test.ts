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
});
