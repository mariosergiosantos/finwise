jest.mock('./billing-service.client', () => ({
  billingServiceClient: { getFamilyMembership: jest.fn() },
}));

import { billingServiceClient } from './billing-service.client';
import { asScope, ownedScopeWhere, resolveDataScope, scopeQuerySchema, selfScope } from './data-scope';

const REQUESTER = '11111111-1111-4111-8111-111111111111';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const STRANGER = '33333333-3333-4333-8333-333333333333';
const getFamilyMembership = billingServiceClient.getFamilyMembership as jest.Mock;

describe('data-scope (wealth)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('valida o parametro de escopo com self como padrao', () => {
    expect(scopeQuerySchema.parse({})).toEqual({ scope: 'self' });
    expect(() => scopeQuerySchema.parse({ scope: 'todos' })).toThrow();
  });

  it('self e o proprio id nao consultam o billing', async () => {
    await expect(resolveDataScope(REQUESTER)).resolves.toEqual(selfScope(REQUESTER));
    await expect(resolveDataScope(REQUESTER, REQUESTER)).resolves.toEqual(selfScope(REQUESTER));
    expect(getFamilyMembership).not.toHaveBeenCalled();
  });

  it('resolve family, membro, estranho e grupo vazio', async () => {
    getFamilyMembership.mockResolvedValue({ userId: REQUESTER, familyGroupId: 'g', memberIds: [REQUESTER, MEMBER] });

    await expect(resolveDataScope(REQUESTER, 'family')).resolves.toEqual({
      requesterId: REQUESTER, mode: 'family', sharedOwnerIds: [MEMBER], includeOwn: true,
    });
    await expect(resolveDataScope(REQUESTER, MEMBER)).resolves.toEqual({
      requesterId: REQUESTER, mode: 'member', sharedOwnerIds: [MEMBER], includeOwn: false,
    });
    await expect(resolveDataScope(REQUESTER, STRANGER)).rejects.toMatchObject({ statusCode: 403 });

    getFamilyMembership.mockResolvedValue({ userId: REQUESTER, familyGroupId: null, memberIds: [REQUESTER] });
    await expect(resolveDataScope(REQUESTER, 'family')).resolves.toEqual(selfScope(REQUESTER));
  });

  it('billing indisponivel: family degrada para self e membro responde 503', async () => {
    getFamilyMembership.mockRejectedValue(new Error('down'));

    await expect(resolveDataScope(REQUESTER, 'family')).resolves.toEqual(selfScope(REQUESTER));
    await expect(resolveDataScope(REQUESTER, MEMBER)).rejects.toMatchObject({ statusCode: 503 });
  });

  it('ownedScopeWhere e asScope', () => {
    const family = { requesterId: REQUESTER, mode: 'family' as const, sharedOwnerIds: [MEMBER], includeOwn: true };
    const member = { ...family, mode: 'member' as const, includeOwn: false };

    expect(asScope(REQUESTER)).toEqual(selfScope(REQUESTER));
    expect(asScope(family)).toBe(family);
    expect(ownedScopeWhere(selfScope(REQUESTER))).toEqual({ userId: REQUESTER });
    expect(ownedScopeWhere(family)).toEqual({
      OR: [{ userId: REQUESTER }, { userId: { in: [MEMBER] }, sharedWithFamily: true }],
    });
    expect(ownedScopeWhere(member)).toEqual({ userId: { in: [MEMBER] }, sharedWithFamily: true });
  });
});
