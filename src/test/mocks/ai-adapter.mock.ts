import { AIAdapter } from '../../lib/ai-adapter';

export function createMockAIAdapter(overrides?: {
  generate?: jest.Mock;
}) {
  return {
    generate: overrides?.generate || jest.fn().mockResolvedValue({
      text: '{"title": "Test Insight", "description": "Test description", "savingsAmount": 100, "type": "tip"}',
      provider: 'gemini',
    }),
  } as unknown as AIAdapter;
}

export function createMockFailingAIAdapter() {
  return {
    generate: jest.fn().mockRejectedValue(new Error('AI service unavailable')),
  } as unknown as AIAdapter;
}
