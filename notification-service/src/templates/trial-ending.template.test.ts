import { env } from '../config/env';
import { trialEndingTemplate } from './trial-ending.template';

describe('trialEndingTemplate', () => {
  afterEach(() => {
    env.APP_PUBLIC_URL = undefined;
  });

  it('avisa o fim do teste com data e hora em Brasília, sem cobrança automática', () => {
    const result = trialEndingTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z', planName: 'Pro' });

    expect(result.subject).toBe('Seu teste grátis do Pro acaba em breve');
    expect(result.html).toContain('16/11/2026, 12:00');
    expect(result.text).toContain('volta para o Gratuito');
    expect(result.text).toContain('não será cobrado automaticamente');
  });

  it('sem URL do app, diz em texto onde assinar', () => {
    const result = trialEndingTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z' });

    expect(result.text).toContain('Configurações > Plano');
  });

  it('com URL do app, o botão leva direto à aba Plano', () => {
    env.APP_PUBLIC_URL = 'https://app.finwise.test';
    const result = trialEndingTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z', planName: 'Pro' });

    expect(result.html).toContain('href="https://app.finwise.test/settings?tab=plan"');
    expect(result.html).toContain('Assinar o Pro');
  });

  it('usa Pro quando o plano não vem no pedido, o Família quando vem, e escapa o nome', () => {
    expect(trialEndingTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z' }).subject).toBe(
      'Seu teste grátis do Pro acaba em breve',
    );
    expect(trialEndingTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z', planName: 'Família' }).subject).toBe(
      'Seu teste grátis do Família acaba em breve',
    );
    const result = trialEndingTemplate({ trialEndsAt: '2026-11-16T15:00:00.000Z', planName: '<script>x</script>' });
    expect(result.html).not.toContain('<script>x</script>');
  });
});
