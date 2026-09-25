import { FEATURE_KEYS } from './feature-keys';

describe('FEATURE_KEYS', () => {
  it('expõe as chaves de feature do billing que o ai-service consulta', () => {
    expect(FEATURE_KEYS).toEqual({
      AI_CATEGORIZATION: 'ai_categorization',
    });
  });
});
