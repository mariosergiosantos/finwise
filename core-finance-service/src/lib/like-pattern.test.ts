import { escapeLikePattern } from './like-pattern';

describe('escapeLikePattern', () => {
  it('escapa % e _ para casarem literalmente no contains do Prisma (TX-08)', () => {
    expect(escapeLikePattern('100%')).toBe('100\\%');
    expect(escapeLikePattern('a_b')).toBe('a\\_b');
  });

  it('escapa a propria barra invertida antes dos curingas', () => {
    expect(escapeLikePattern('a\\b%')).toBe('a\\\\b\\%');
  });

  it('texto comum passa intacto', () => {
    expect(escapeLikePattern('padaria 24h')).toBe('padaria 24h');
  });
});
