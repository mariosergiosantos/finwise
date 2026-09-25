import { getPlanName, subscriptionStatuses } from './plan.types';

describe('getPlanName', () => {
  it('mapeia cada tipo de plano para o nome em português', () => {
    expect(getPlanName('PRO')).toBe('Pro');
    expect(getPlanName('FAMILY')).toBe('Familia');
    expect(getPlanName('FREE')).toBe('Gratuito');
  });
});

describe('subscriptionStatuses', () => {
  it('espelha todos os status de assinatura do billing-service', () => {
    expect(subscriptionStatuses).toEqual(['ACTIVE', 'TRIAL', 'PAST_DUE', 'CANCELED', 'INCOMPLETE']);
  });
});
