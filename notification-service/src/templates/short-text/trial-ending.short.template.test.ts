import { trialEndingShortTemplate } from './trial-ending.short.template';

describe('trialEndingShortTemplate', () => {
  it('diz quando o teste termina e onde assinar', () => {
    const { body } = trialEndingShortTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z', planName: 'Família' });

    expect(body).toBe('FinWise: seu teste grátis do Família termina em 16/11/2026, 12:00. Assine em Configurações > Plano para manter os recursos.');
  });

  it('usa Pro quando o plano não vem no pedido', () => {
    expect(trialEndingShortTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z' }).body).toContain('do Pro termina');
  });
});
