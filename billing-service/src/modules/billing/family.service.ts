import { FamilyMemberStatus, PlanType } from '@prisma/client';
import { getInternalUsersByIds, type InternalUserLabel } from '../../lib/auth-service.client';
import { createServiceLogger } from '../../lib/logger-instance';
import { prisma } from '../../lib/prisma';
import { billingService } from './billing.service';

export type FamilyMemberRole = 'OWNER' | 'MEMBER';

export interface FamilyMemberView {
  memberId: string | null;
  userId: string;
  email: string | null;
  displayName: string | null;
  role: FamilyMemberRole;
  status: FamilyMemberStatus;
  joinedAt: string | null;
}

export interface FamilyGroupView {
  groupId: string;
  ownerId: string;
  maxMembers: number;
  isOwner: boolean;
  isActive: boolean;
  members: FamilyMemberView[];
}

export interface FamilyInviteView {
  memberId: string;
  ownerId: string;
  ownerName: string | null;
  ownerEmail: string | null;
  invitedAt: string;
}

export interface FamilyMembership {
  familyGroupId: string | null;
  memberIds: string[];
}

type ActionResult = { success: true } | { success: false; reason: string };

const logger = createServiceLogger('FamilyService');

async function loadLabels(userIds: string[]): Promise<Map<string, InternalUserLabel>> {
  // Nomes sao apenas rotulos de exibicao: se o auth-service falhar, a resposta segue sem eles.
  const users = await getInternalUsersByIds(userIds).catch((err) => {
    logger.warn({ err, count: userIds.length }, 'Family member labels lookup failed');
    return [] as InternalUserLabel[];
  });
  return new Map(users.map((user) => [user.id, user]));
}

export class FamilyService {
  /** Grupo do usuario, seja ele dono ou membro ativo. Convites pendentes so aparecem para o dono. */
  async getGroupForUser(userId: string): Promise<FamilyGroupView | null> {
    const group = await this.findGroupForUser(userId);

    if (!group) {
      return null;
    }

    const isOwner = group.ownerId === userId;
    const visibleStatuses: FamilyMemberStatus[] = isOwner
      ? [FamilyMemberStatus.ACTIVE, FamilyMemberStatus.PENDING]
      : [FamilyMemberStatus.ACTIVE];

    const members = await prisma.familyMember.findMany({
      where: { familyGroupId: group.id, status: { in: visibleStatuses } },
      orderBy: { invitedAt: 'asc' },
    });

    const [labels, ownerInfo] = await Promise.all([
      loadLabels([group.ownerId, ...members.map((member) => member.userId)]),
      billingService.getSubscriptionInfo(group.ownerId),
    ]);

    const owner = labels.get(group.ownerId);

    return {
      groupId: group.id,
      ownerId: group.ownerId,
      maxMembers: group.maxMembers,
      isOwner,
      isActive: ownerInfo.planType === PlanType.FAMILY,
      members: [
        {
          memberId: null,
          userId: group.ownerId,
          email: owner?.email ?? null,
          displayName: owner?.displayName ?? null,
          role: 'OWNER',
          status: FamilyMemberStatus.ACTIVE,
          joinedAt: group.createdAt.toISOString(),
        },
        ...members.map((member) => {
          const label = labels.get(member.userId);
          return {
            memberId: member.id,
            userId: member.userId,
            email: label?.email ?? null,
            displayName: label?.displayName ?? null,
            role: 'MEMBER' as const,
            status: member.status,
            joinedAt: member.joinedAt?.toISOString() ?? null,
          };
        }),
      ],
    };
  }

  async listPendingInvites(userId: string): Promise<FamilyInviteView[]> {
    const invites = await prisma.familyMember.findMany({
      where: { userId, status: FamilyMemberStatus.PENDING },
      include: { familyGroup: { select: { ownerId: true } } },
      orderBy: { invitedAt: 'desc' },
    });

    const labels = await loadLabels(invites.map((invite) => invite.familyGroup.ownerId));

    return invites.map((invite) => {
      const owner = labels.get(invite.familyGroup.ownerId);
      return {
        memberId: invite.id,
        ownerId: invite.familyGroup.ownerId,
        ownerName: owner?.displayName ?? null,
        ownerEmail: owner?.email ?? null,
        invitedAt: invite.invitedAt.toISOString(),
      };
    });
  }

  async declineInvite(userId: string, memberId: string): Promise<ActionResult> {
    const invite = await prisma.familyMember.findFirst({
      where: { id: memberId, userId, status: FamilyMemberStatus.PENDING },
    });

    if (!invite) {
      return { success: false, reason: 'Convite não encontrado ou já processado.' };
    }

    await prisma.familyMember.update({
      where: { id: memberId },
      data: { status: FamilyMemberStatus.REMOVED },
    });

    return { success: true };
  }

  async leaveGroup(userId: string): Promise<ActionResult> {
    const membership = await prisma.familyMember.findUnique({ where: { userId } });

    if (!membership || membership.status !== FamilyMemberStatus.ACTIVE) {
      return { success: false, reason: 'Você não faz parte de um grupo familiar como membro.' };
    }

    await prisma.familyMember.update({
      where: { id: membership.id },
      data: { status: FamilyMemberStatus.REMOVED },
    });

    await billingService.notifyFamilyGroup(membership.familyGroupId, [userId]);
    return { success: true };
  }

  /**
   * Fonte da verdade para compartilhamento de dados entre servicos: integrantes ativos
   * (dono + membros ACTIVE) do grupo do usuario, somente enquanto o dono estiver no
   * plano FAMILY. Fora disso, o usuario enxerga apenas os proprios dados.
   */
  async getActiveMembership(userId: string): Promise<FamilyMembership> {
    const [ownedGroup, joinedGroup] = await Promise.all([
      prisma.familyGroup.findUnique({ where: { ownerId: userId } }),
      this.findJoinedGroup(userId),
    ]);

    // Um ex-dono (grupo proprio inativo ou vazio) pode ter entrado no grupo de outra pessoa:
    // vale o primeiro grupo ativo que tenha mais alguem alem do proprio usuario.
    for (const group of [ownedGroup, joinedGroup]) {
      if (!group) continue;

      const ownerInfo = await billingService.getSubscriptionInfo(group.ownerId);
      if (ownerInfo.planType !== PlanType.FAMILY) continue;

      const memberIds = await billingService.getImpactedUsersForOwner(group.ownerId);
      if (memberIds.length > 1) {
        return { familyGroupId: group.id, memberIds };
      }
    }

    return { familyGroupId: null, memberIds: [userId] };
  }

  /** Grupo exibido ao usuario: o proprio, a menos que esteja vazio e ele participe de outro. */
  private async findGroupForUser(userId: string) {
    const [ownedGroup, joinedGroup] = await Promise.all([
      prisma.familyGroup.findUnique({ where: { ownerId: userId } }),
      this.findJoinedGroup(userId),
    ]);

    if (!ownedGroup || !joinedGroup) {
      return ownedGroup ?? joinedGroup;
    }

    const ownedMembers = await prisma.familyMember.count({
      where: {
        familyGroupId: ownedGroup.id,
        status: { in: [FamilyMemberStatus.PENDING, FamilyMemberStatus.ACTIVE] },
      },
    });

    return ownedMembers > 0 ? ownedGroup : joinedGroup;
  }

  private async findJoinedGroup(userId: string) {
    const membership = await prisma.familyMember.findUnique({
      where: { userId },
      include: { familyGroup: true },
    });

    return membership?.status === FamilyMemberStatus.ACTIVE ? membership.familyGroup : null;
  }
}

export const familyService = new FamilyService();
