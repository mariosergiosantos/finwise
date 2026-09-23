import { familyInviteShortTemplate } from './family-invite.short.template';

describe('familyInviteShortTemplate', () => {
  it('renders a short body with the owner name', () => {
    const result = familyInviteShortTemplate({ ownerName: 'Ana' });

    expect(result.body).toContain('Ana convidou voce');
    expect(result.body).not.toContain('<');
  });
});
