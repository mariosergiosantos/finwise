import { env } from '../config/env';
import { note, paragraph, renderEmail } from './layout';

describe('renderEmail', () => {
  afterEach(() => {
    env.APP_PUBLIC_URL = undefined;
  });

  const base = { preheader: 'Resumo', title: 'Título', blocks: [paragraph('Olá')] };

  it('usa as cores do sistema visual (acento verde-petróleo) e não o azul antigo', () => {
    const { html } = renderEmail({ ...base, cta: { label: 'Abrir', path: '/dashboard' } });

    expect(html).not.toContain('#0F62FE');
    expect(html).toContain("font-family:-apple-system");
    expect(html).toContain('lang="pt-BR"');
    expect(html).toContain('name="color-scheme"');
  });

  it('mostra o logo "fw" no cabeçalho como imagem embutida, com o nome ao lado para quem bloqueia imagens', () => {
    const { html } = renderEmail(base);

    expect(html).toContain('<img src="cid:finwise-logo"');
    expect(html).toMatch(/>FinWise<\/td>/);
  });

  it('escapa título, preheader, blocos e destaque', () => {
    const { html, text } = renderEmail({
      preheader: '<b>pre</b>',
      title: '<script>t</script>',
      blocks: [paragraph('<i>a</i>', { strong: '<u>b</u>' }), note('<s>c</s>')],
      highlight: { label: '<l>', value: '<v>', hint: '<h>' },
    });

    expect(html).not.toMatch(/<(script|i|u|s|b|l|v|h)>/);
    expect(html).toContain('&lt;script&gt;t&lt;/script&gt;');
    expect(text).toContain('<script>t</script>'); // texto puro não escapa
  });

  it('o botão só aparece com link; sem ele usa a instrução alternativa', () => {
    const cta = { label: 'Ver', path: '/goals', fallback: ['Abra Metas.'] };

    const without = renderEmail({ ...base, cta });
    expect(without.html).not.toContain('>Ver<');
    expect(without.html).toContain('Abra Metas.');
    expect(without.text).toContain('Abra Metas.');

    env.APP_PUBLIC_URL = 'https://app.finwise.test';
    const withUrl = renderEmail({ ...base, cta });
    expect(withUrl.html).toContain('href="https://app.finwise.test/goals"');
    expect(withUrl.html).not.toContain('Abra Metas.');
    expect(withUrl.text).toContain('Ver: https://app.finwise.test/goals');
  });

  it('url absoluta explícita tem precedência e é escapada no atributo', () => {
    const { html } = renderEmail({ ...base, cta: { label: 'Recibo', url: 'https://x.test/a?b=1&c="2"' } });

    expect(html).toContain('href="https://x.test/a?b=1&amp;c=&quot;2&quot;"');
  });

  it('rodapé: links de privacidade e preferências só com URL, e preferências podem ser ocultadas', () => {
    expect(renderEmail(base).html).not.toContain('Política de Privacidade');

    env.APP_PUBLIC_URL = 'https://app.finwise.test';
    const full = renderEmail(base);
    expect(full.html).toContain('Preferências de notificação');
    expect(full.html).toContain('Política de Privacidade');

    const security = renderEmail({ ...base, hidePreferences: true });
    expect(security.html).not.toContain('Preferências de notificação');
    expect(security.html).toContain('Política de Privacidade');
  });

  it('destaque colore só por significado e entra também no texto', () => {
    const negative = renderEmail({ ...base, highlight: { label: 'Gasto', value: 'R$ 1,00', hint: 'de R$ 2,00', tone: 'negative' } });
    expect(negative.html).toContain('color:#bc2e24');
    expect(negative.text).toContain('Gasto: R$ 1,00 (de R$ 2,00)');

    const code = renderEmail({ ...base, highlight: { label: 'Código', value: '123456', code: true } });
    expect(code.html).toContain('letter-spacing:8px');
  });
});
