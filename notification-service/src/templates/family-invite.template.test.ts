import { familyInviteTemplate } from './family-invite.template';

describe('familyInviteTemplate', () => {
  it('renders subject, html and text with the owner name', () => {
    const result = familyInviteTemplate({ ownerName: 'Ana' });

    expect(result.subject).toBe('Voce foi convidado para um grupo familiar no FinWise');
    expect(result.html).toContain('<strong>Ana</strong>');
    expect(result.text).toContain('Ana convidou voce');
  });

  it('escapes html in the owner name', () => {
    const result = familyInviteTemplate({ ownerName: '<script>"x"&\'y\'</script>' });

    expect(result.html).not.toContain('<script>');
    expect(result.html).toContain('&lt;script&gt;&quot;x&quot;&amp;&#39;y&#39;&lt;/script&gt;');
  });
});
