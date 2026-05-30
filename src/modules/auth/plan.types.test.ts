import { getPlanName } from './plan.types';

describe('getPlanName', () => {
  it('mapeia cada tipo de plano para o nome em português', () => {
    expect(getPlanName('PRO')).toBe('Pro');
    expect(getPlanName('FAMILY')).toBe('Familia');
    expect(getPlanName('FREE')).toBe('Gratuito');
  });
});
