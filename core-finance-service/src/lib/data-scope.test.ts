jest.mock('./billing-service.client', () => ({
  billingFeatureGateClient: { getFamilyMembership: jest.fn() },
}));

jest.mock('./logger-instance', () => ({
  createServiceLogger: jest.fn(() => ({ warn: jest.fn() })),
}));

import { billingFeatureGateClient } from './billing-service.client';
import {
  asScope,
  ownedScopeWhere,
  resolveDataScope,
  scopeQuerySchema,
  scopeUserIds,
  selfScope,
  transactionScopeWhere,
} from './data-scope';

const REQUESTER = '11111111-1111-4111-8111-111111111111';
const MEMBER = '22222222-2222-4222-8222-222222222222';
const STRANGER = '33333333-3333-4333-8333-333333333333';

function mockMembers(memberIds: string[]) {
  (billingFeatureGateClient.getFamilyMembership as jest.Mock).mockResolvedValue({
    userId: REQUESTER,
    familyGroupId: memberIds.length > 1 ? 'group-1' : null,
    memberIds,
  });
}

describe('scopeQuerySchema', () => {
  it('aceita self, family e UUID, com self como padrao', () => {
    expect(scopeQuerySchema.parse({})).toEqual({ scope: 'self' });
    expect(scopeQuerySchema.parse({ scope: 'family' })).toEqual({ scope: 'family' });
    expect(scopeQuerySchema.parse({ scope: MEMBER })).toEqual({ scope: MEMBER });
  });

  it('rejeita valores invalidos', () => {
    expect(() => scopeQuerySchema.parse({ scope: 'todos' })).toThrow();
  });
});

describe('resolveDataScope', () => {
  beforeEach(() => jest.clearAllMocks());

  it('self (ou o proprio id) nao consulta o billing', async () => {
    await expect(resolveDataScope(REQUESTER)).resolves.toEqual(selfScope(REQUESTER));
    await expect(resolveDataScope(REQUESTER, REQUESTER)).resolves.toEqual(selfScope(REQUESTER));
    expect(billingFeatureGateClient.getFamilyMembership).not.toHaveBeenCalled();
  });

  it('family inclui os demais membros ativos como donos compartilhados', async () => {
    mockMembers([MEMBER, REQUESTER]);

    await expect(resolveDataScope(REQUESTER, 'family')).resolves.toEqual({
      requesterId: REQUESTER,
      mode: 'family',
      sharedOwnerIds: [MEMBER],
      includeOwn: true,
    });
  });

  it('family sem grupo ativo cai para a visao individual', async () => {
    mockMembers([REQUESTER]);

    await expect(resolveDataScope(REQUESTER, 'family')).resolves.toEqual(selfScope(REQUESTER));
  });

  it('membro do grupo retorna apenas os itens compartilhados daquele membro', async () => {
    mockMembers([REQUESTER, MEMBER]);

    await expect(resolveDataScope(REQUESTER, MEMBER)).resolves.toEqual({
      requesterId: REQUESTER,
      mode: 'member',
      sharedOwnerIds: [MEMBER],
      includeOwn: false,
    });
  });

  it('usuario fora do grupo e recusado com 403', async () => {
    mockMembers([REQUESTER, MEMBER]);

    await expect(resolveDataScope(REQUESTER, STRANGER)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('billing indisponivel: family degrada para self e membro especifico responde 503', async () => {
    (billingFeatureGateClient.getFamilyMembership as jest.Mock).mockRejectedValue(new Error('down'));

    await expect(resolveDataScope(REQUESTER, 'family')).resolves.toEqual(selfScope(REQUESTER));
    await expect(resolveDataScope(REQUESTER, MEMBER)).rejects.toMatchObject({ statusCode: 503 });
  });
});

describe('filtros de escopo', () => {
  const family = { requesterId: REQUESTER, mode: 'family' as const, sharedOwnerIds: [MEMBER], includeOwn: true };
  const member = { requesterId: REQUESTER, mode: 'member' as const, sharedOwnerIds: [MEMBER], includeOwn: false };

  it('asScope converte userId em visao individual e preserva escopos resolvidos', () => {
    expect(asScope(REQUESTER)).toEqual(selfScope(REQUESTER));
    expect(asScope(family)).toBe(family);
  });

  it('scopeUserIds lista quem entra na visao', () => {
    expect(scopeUserIds(selfScope(REQUESTER))).toEqual([REQUESTER]);
    expect(scopeUserIds(family)).toEqual([REQUESTER, MEMBER]);
    expect(scopeUserIds(member)).toEqual([MEMBER]);
  });

  it('ownedScopeWhere usa a flag sharedWithFamily do proprio item', () => {
    expect(ownedScopeWhere(selfScope(REQUESTER))).toEqual({ userId: REQUESTER });
    expect(ownedScopeWhere(family)).toEqual({
      OR: [{ userId: REQUESTER }, { userId: { in: [MEMBER] }, sharedWithFamily: true }],
    });
    expect(ownedScopeWhere(member)).toEqual({ userId: { in: [MEMBER] }, sharedWithFamily: true });
  });

  it('transactionScopeWhere exige conta compartilhada para transacoes de outros membros', () => {
    expect(transactionScopeWhere(selfScope(REQUESTER))).toEqual({ userId: REQUESTER });
    expect(transactionScopeWhere(family)).toEqual({
      OR: [{ userId: REQUESTER }, { userId: { in: [MEMBER] }, account: { sharedWithFamily: true } }],
    });
    expect(transactionScopeWhere(member)).toEqual({
      userId: { in: [MEMBER] },
      account: { sharedWithFamily: true },
    });
  });
});
