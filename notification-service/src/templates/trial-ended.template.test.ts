import { env } from '../config/env';
import { trialEndedTemplate } from './trial-ended.template';
import { trialEndedShortTemplate } from './short-text/trial-ended.short.template';

describe('trialEndedTemplate', () => {
  afterEach(() => {
    env.APP_PUBLIC_URL = undefined;
  });

  it('diz que o teste terminou, quando, e que os dados continuam lá, sem cobrança', () => {
    const result = trialEndedTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z', planName: 'Pro' });

    expect(result.subject).toBe('Seu teste grátis do Pro terminou');
    expect(result.html).toContain('16/11/2026, 12:00');
    expect(result.text).toContain('Gratuito');
    expect(result.text).toContain('Seus dados continuam lá');
    expect(result.text).toContain('não foi cobrado');
  });

  it('usa Pro por padrão e escapa o nome do plano', () => {
    expect(trialEndedTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z' }).subject).toBe('Seu teste grátis do Pro terminou');
    expect(trialEndedTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z', planName: '<script>x</script>' }).html).not.toContain('<script>x</script>');
  });

  it('com URL do app, o botão leva à aba Plano; sem ela, diz onde assinar', () => {
    env.APP_PUBLIC_URL = 'https://app.finwise.test';
    expect(trialEndedTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z' }).html).toContain('href="https://app.finwise.test/settings?tab=plan"');
    env.APP_PUBLIC_URL = undefined;
    expect(trialEndedTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z' }).text).toContain('Configurações > Plano');
  });
});

describe('trialEndedShortTemplate', () => {
  it('é uma linha curta com plano e data', () => {
    const { body } = trialEndedShortTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z', planName: 'Família' });

    expect(body).toContain('do Família terminou');
    expect(body).toContain('16/11/2026');
  });
});
