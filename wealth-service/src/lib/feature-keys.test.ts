import { FEATURE_KEYS } from './feature-keys';

describe('FEATURE_KEYS (wealth-service)', () => {
  it('espelha a chave canonica do billing usada pelo gate de patrimonio', () => {
    expect(FEATURE_KEYS).toEqual({ WEALTH_MANAGEMENT: 'wealth_management' });
  });
});
