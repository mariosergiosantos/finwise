jest.mock('../../lib/prisma', () => ({
  prisma: {
    familyGroup: { findUnique: jest.fn() },
    familyMember: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      count: jest.fn(),
    },
  },
}));

jest.mock('../../lib/auth-service.client', () => ({
  getInternalUsersByIds: jest.fn(),
}));

jest.mock('./billing.service', () => ({
  billingService: {
    getSubscriptionInfo: jest.fn(),
    getImpactedUsersForOwner: jest.fn(),
    notifyFamilyGroup: jest.fn(),
  },
}));

import { FamilyMemberStatus, PlanType } from '@prisma/client';
import { getInternalUsersByIds } from '../../lib/auth-service.client';
import { prisma } from '../../lib/prisma';
import { billingService } from './billing.service';
import { FamilyService } from './family.service';

const service = new FamilyService();

const group = {
  id: 'group-1',
  ownerId: 'owner-1',
  maxMembers: 4,
  createdAt: new Date('2026-09-01T00:00:00.000Z'),
};

function mockOwnerPlan(planType: PlanType) {
  (billingService.getSubscriptionInfo as jest.Mock).mockResolvedValue({ planType });
}

beforeEach(() => {
  jest.clearAllMocks();
  (getInternalUsersByIds as jest.Mock).mockResolvedValue([
    { id: 'owner-1', email: 'owner@example.com', displayName: 'Dona' },
    { id: 'member-user', email: 'member@example.com', displayName: null },
  ]);
});

describe('FamilyService.getGroupForUser', () => {
  it('returns null when the user has no group', async () => {
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.getGroupForUser('user-1')).resolves.toBeNull();
  });

  it('returns the owned group with owner first and pending invites visible to the owner', async () => {
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(group);
    (prisma.familyMember.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'member-1',
        userId: 'member-user',
        status: FamilyMemberStatus.PENDING,
        joinedAt: null,
      },
    ]);
    mockOwnerPlan(PlanType.FAMILY);

    const result = await service.getGroupForUser('owner-1');

    expect(prisma.familyMember.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        familyGroupId: 'group-1',
        status: { in: [FamilyMemberStatus.ACTIVE, FamilyMemberStatus.PENDING] },
      },
    }));
    expect(result).toEqual({
      groupId: 'group-1',
      ownerId: 'owner-1',
      maxMembers: 4,
      isOwner: true,
      isActive: true,
      members: [
        {
          memberId: null,
          userId: 'owner-1',
          email: 'owner@example.com',
          displayName: 'Dona',
          role: 'OWNER',
          status: FamilyMemberStatus.ACTIVE,
          joinedAt: '2026-09-01T00:00:00.000Z',
        },
        {
          memberId: 'member-1',
          userId: 'member-user',
          email: 'member@example.com',
          displayName: null,
          role: 'MEMBER',
          status: FamilyMemberStatus.PENDING,
          joinedAt: null,
        },
      ],
    });
  });

  it('returns the joined group for an active member, hides pending invites and flags inactive owner plans', async () => {
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
      status: FamilyMemberStatus.ACTIVE,
      familyGroup: group,
    });
    (prisma.familyMember.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'member-1',
        userId: 'member-user',
        status: FamilyMemberStatus.ACTIVE,
        joinedAt: new Date('2026-09-02T00:00:00.000Z'),
      },
    ]);
    (getInternalUsersByIds as jest.Mock).mockRejectedValue(new Error('auth down'));
    mockOwnerPlan(PlanType.FREE);

    const result = await service.getGroupForUser('member-user');

    expect(prisma.familyMember.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { familyGroupId: 'group-1', status: { in: [FamilyMemberStatus.ACTIVE] } },
    }));
    expect(result).toMatchObject({ isOwner: false, isActive: false });
    expect(result?.members[0]).toMatchObject({ userId: 'owner-1', email: null, displayName: null });
    expect(result?.members[1]).toMatchObject({ joinedAt: '2026-09-02T00:00:00.000Z' });
  });

  it('ignores a membership that is not active', async () => {
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
      status: FamilyMemberStatus.PENDING,
      familyGroup: group,
    });

    await expect(service.getGroupForUser('member-user')).resolves.toBeNull();
  });
});

describe('FamilyService.listPendingInvites', () => {
  it('lists pending invites with owner labels', async () => {
    (prisma.familyMember.findMany as jest.Mock).mockResolvedValue([
      {
        id: 'member-1',
        invitedAt: new Date('2026-09-20T00:00:00.000Z'),
        familyGroup: { ownerId: 'owner-1' },
      },
      {
        id: 'member-2',
        invitedAt: new Date('2026-09-21T00:00:00.000Z'),
        familyGroup: { ownerId: 'unknown-owner' },
      },
    ]);

    await expect(service.listPendingInvites('member-user')).resolves.toEqual([
      {
        memberId: 'member-1',
        ownerId: 'owner-1',
        ownerName: 'Dona',
        ownerEmail: 'owner@example.com',
        invitedAt: '2026-09-20T00:00:00.000Z',
      },
      {
        memberId: 'member-2',
        ownerId: 'unknown-owner',
        ownerName: null,
        ownerEmail: null,
        invitedAt: '2026-09-21T00:00:00.000Z',
      },
    ]);
    expect(prisma.familyMember.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId: 'member-user', status: FamilyMemberStatus.PENDING },
    }));
  });
});

describe('FamilyService.declineInvite', () => {
  it('fails when the invite does not belong to the user or is not pending', async () => {
    (prisma.familyMember.findFirst as jest.Mock).mockResolvedValue(null);

    await expect(service.declineInvite('member-user', 'member-1')).resolves.toEqual({
      success: false,
      reason: 'Convite não encontrado ou já processado.',
    });
    expect(prisma.familyMember.update).not.toHaveBeenCalled();
  });

  it('marks the invite as removed', async () => {
    (prisma.familyMember.findFirst as jest.Mock).mockResolvedValue({ id: 'member-1' });

    await expect(service.declineInvite('member-user', 'member-1')).resolves.toEqual({ success: true });
    expect(prisma.familyMember.update).toHaveBeenCalledWith({
      where: { id: 'member-1' },
      data: { status: FamilyMemberStatus.REMOVED },
    });
  });
});

describe('FamilyService.leaveGroup', () => {
  it('fails when the user is not an active member', async () => {
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
      id: 'member-1',
      status: FamilyMemberStatus.PENDING,
    });

    await expect(service.leaveGroup('member-user')).resolves.toMatchObject({ success: false });
    expect(billingService.notifyFamilyGroup).not.toHaveBeenCalled();
  });

  it('removes the membership and notifies the whole group', async () => {
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
      id: 'member-1',
      familyGroupId: 'group-1',
      status: FamilyMemberStatus.ACTIVE,
    });

    await expect(service.leaveGroup('member-user')).resolves.toEqual({ success: true });
    expect(prisma.familyMember.update).toHaveBeenCalledWith({
      where: { id: 'member-1' },
      data: { status: FamilyMemberStatus.REMOVED },
    });
    expect(billingService.notifyFamilyGroup).toHaveBeenCalledWith('group-1', ['member-user']);
  });
});

describe('FamilyService.getActiveMembership', () => {
  it('returns only the user when there is no group', async () => {
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);

    await expect(service.getActiveMembership('user-1')).resolves.toEqual({
      familyGroupId: null,
      memberIds: ['user-1'],
    });
  });

  it('returns the owner and active members while the owner is on the FAMILY plan', async () => {
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(null);
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
      status: FamilyMemberStatus.ACTIVE,
      familyGroup: group,
    });
    mockOwnerPlan(PlanType.FAMILY);
    (billingService.getImpactedUsersForOwner as jest.Mock).mockResolvedValue(['owner-1', 'member-user']);

    await expect(service.getActiveMembership('member-user')).resolves.toEqual({
      familyGroupId: 'group-1',
      memberIds: ['owner-1', 'member-user'],
    });
    expect(billingService.getSubscriptionInfo).toHaveBeenCalledWith('owner-1');
  });

  it('isolates the user when the owner downgraded from FAMILY', async () => {
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue(group);
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue(null);
    mockOwnerPlan(PlanType.PRO);

    await expect(service.getActiveMembership('owner-1')).resolves.toEqual({
      familyGroupId: null,
      memberIds: ['owner-1'],
    });
    expect(billingService.getImpactedUsersForOwner).not.toHaveBeenCalled();
  });

  it('falls back to a joined group when the own group is inactive', async () => {
    const otherGroup = { ...group, id: 'group-2', ownerId: 'other-owner' };
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({ ...group, ownerId: 'user-1' });
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({
      status: FamilyMemberStatus.ACTIVE,
      familyGroup: otherGroup,
    });
    (billingService.getSubscriptionInfo as jest.Mock)
      .mockResolvedValueOnce({ planType: PlanType.FREE })
      .mockResolvedValueOnce({ planType: PlanType.FAMILY });
    (billingService.getImpactedUsersForOwner as jest.Mock).mockResolvedValue(['other-owner', 'user-1']);

    await expect(service.getActiveMembership('user-1')).resolves.toEqual({
      familyGroupId: 'group-2',
      memberIds: ['other-owner', 'user-1'],
    });
  });
});

describe('FamilyService (quem participa de dois grupos)', () => {
  const joined = { ...group, id: 'group-2', ownerId: 'other-owner' };

  it('mostra o grupo proprio quando ele tem membros e o grupo em que participa quando o proprio esta vazio', async () => {
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({ ...group, ownerId: 'user-1' });
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({ status: FamilyMemberStatus.ACTIVE, familyGroup: joined });
    (prisma.familyMember.findMany as jest.Mock).mockResolvedValue([]);
    mockOwnerPlan(PlanType.FAMILY);

    (prisma.familyMember.count as jest.Mock).mockResolvedValueOnce(0);
    await expect(service.getGroupForUser('user-1')).resolves.toMatchObject({ groupId: 'group-2', isOwner: false });

    (prisma.familyMember.count as jest.Mock).mockResolvedValueOnce(1);
    await expect(service.getGroupForUser('user-1')).resolves.toMatchObject({ groupId: 'group-1', isOwner: true });
  });

  it('ignora o grupo proprio sem outros membros ao decidir o compartilhamento', async () => {
    (prisma.familyGroup.findUnique as jest.Mock).mockResolvedValue({ ...group, ownerId: 'user-1' });
    (prisma.familyMember.findUnique as jest.Mock).mockResolvedValue({ status: FamilyMemberStatus.ACTIVE, familyGroup: joined });
    mockOwnerPlan(PlanType.FAMILY);
    (billingService.getImpactedUsersForOwner as jest.Mock)
      .mockResolvedValueOnce(['user-1'])
      .mockResolvedValueOnce(['other-owner', 'user-1']);

    await expect(service.getActiveMembership('user-1')).resolves.toEqual({
      familyGroupId: 'group-2',
      memberIds: ['other-owner', 'user-1'],
    });
  });
});
