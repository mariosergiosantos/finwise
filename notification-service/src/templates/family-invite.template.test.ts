import { env } from '../config/env';
import { familyInviteTemplate } from './family-invite.template';

describe('familyInviteTemplate', () => {
  afterEach(() => {
    env.APP_PUBLIC_URL = undefined;
  });

  it('renders subject, html and text with the owner name', () => {
    const result = familyInviteTemplate({ ownerName: 'Ana' });

    expect(result.subject).toBe('Você foi convidado para um grupo familiar no FinWise');
    expect(result.html).toContain('<strong>Ana</strong>');
    expect(result.text).toContain('Ana convidou você');
    expect(result.text).toContain('Configurações > Família');
  });

  it('escapes html in the owner name', () => {
    const result = familyInviteTemplate({ ownerName: '<script>"x"&\'y\'</script>' });

    expect(result.html).not.toContain('<script>');
    expect(result.html).toContain('&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;');
  });

  it('com APP_PUBLIC_URL leva direto ao convite', () => {
    env.APP_PUBLIC_URL = 'https://app.finwise.test';

    expect(familyInviteTemplate({ ownerName: 'Ana' }).html).toContain('href="https://app.finwise.test/settings?tab=family"');
  });
});
