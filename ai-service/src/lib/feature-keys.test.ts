import { FEATURE_KEYS } from './feature-keys';

describe('FEATURE_KEYS', () => {
  it('expõe as chaves de feature do billing que o ai-service consulta', () => {
    expect(FEATURE_KEYS).toEqual({
      AI_CATEGORIZATION: 'ai_categorization',
      AI_CHAT: 'ai_chat',
      WEALTH_MANAGEMENT: 'wealth_management',
      ADVANCED_ANALYTICS: 'advanced_analytics',
    });
  });
});
