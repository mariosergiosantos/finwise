const mockLogger = {
  debug: jest.fn(),
  info: jest.fn(),
  error: jest.fn(),
};

const mockGenerateContent = jest.fn();
const mockGetGenerativeModel = jest.fn().mockReturnValue({
  generateContent: mockGenerateContent,
});
const mockGoogleGenerativeAI = jest.fn().mockImplementation(() => ({
  getGenerativeModel: mockGetGenerativeModel,
}));

jest.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: mockGoogleGenerativeAI,
}));

jest.mock('./logger-instance', () => ({
  createServiceLogger: jest.fn(() => mockLogger),
}));

import { geminiModel } from './gemini';

describe('gemini module', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should generate content successfully', async () => {
    const response = {
      response: {
        text: () => 'generated text',
        candidates: [{ finishReason: 'STOP' }],
      },
    };
    mockGenerateContent.mockResolvedValueOnce(response);

    const result = await geminiModel.generateContent('test prompt');

    expect(mockGoogleGenerativeAI).toHaveBeenCalledWith(process.env.GEMINI_API_KEY || '');
    expect(mockGetGenerativeModel).toHaveBeenCalledWith({ model: 'gemini-flash-lite-latest' });
    expect(mockGenerateContent).toHaveBeenCalledWith('test prompt');
    expect(mockLogger.debug).toHaveBeenCalledWith(
      { promptLength: 'test prompt'.length },
      'Calling Gemini API'
    );
    expect(mockLogger.info).toHaveBeenCalledWith(
      expect.objectContaining({ textLength: 'generated text'.length, finishReason: 'STOP' }),
      'Gemini API call successful'
    );
    expect(result).toBe(response);
  });

  it('should log and rethrow errors from Gemini API', async () => {
    const error = Object.assign(new Error('Gemini unavailable'), { status: 503, code: 'UNAVAILABLE' });
    mockGenerateContent.mockRejectedValueOnce(error);

    await expect(geminiModel.generateContent('failing prompt')).rejects.toThrow('Gemini unavailable');

    expect(mockLogger.error).toHaveBeenCalledWith(
      {
        error: 'Gemini unavailable',
        status: 503,
        code: 'UNAVAILABLE',
      },
      'Gemini API call failed'
    );
  });

  it('should keep working when service logger cannot be created', async () => {
    jest.resetModules();

    const isolatedGenerateContent = jest.fn().mockResolvedValue({
      response: {
        text: () => 'ok',
        candidates: [],
      },
    });

    jest.doMock('@google/generative-ai', () => ({
      GoogleGenerativeAI: jest.fn().mockImplementation(() => ({
        getGenerativeModel: jest.fn().mockReturnValue({
          generateContent: isolatedGenerateContent,
        }),
      })),
    }));

    jest.doMock('./logger-instance', () => ({
      createServiceLogger: () => {
        throw new Error('logger not initialized');
      },
    }));

    const { geminiModel: isolatedGeminiModel } = require('./gemini');
    const result = await isolatedGeminiModel.generateContent('still works');

    expect(isolatedGenerateContent).toHaveBeenCalledWith('still works');
    expect(result.response.text()).toBe('ok');

    jest.resetModules();
  });
});
