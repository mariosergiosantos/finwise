import { escapeLikePattern } from './like-pattern';

describe('escapeLikePattern', () => {
  it('escapa % e _ para casarem literalmente no ILIKE do Prisma', () => {
    expect(escapeLikePattern('100%')).toBe('100\\%');
    expect(escapeLikePattern('a_b@x.com')).toBe('a\\_b@x.com');
  });

  it('escapa a propria barra invertida antes dos curingas', () => {
    expect(escapeLikePattern('a\\b%')).toBe('a\\\\b\\%');
  });

  it('texto comum passa intacto', () => {
    expect(escapeLikePattern('maria.silva@x.com')).toBe('maria.silva@x.com');
  });
});
