import { SubscriptionController } from './subscription.controller';
import { createMockRequest, createMockReply } from '../../test/mocks/fastify.mock';

jest.mock('../../lib/prisma', () => ({
  prisma: {
    plan: { findMany: jest.fn() },
  },
}));

jest.mock('./subscription.service', () => ({
  subscriptionService: {
    getSubscriptionInfo: jest.fn(),
    activateTrial: jest.fn(),
    inviteFamilyMember: jest.fn(),
    acceptFamilyInvite: jest.fn(),
    removeFamilyMember: jest.fn(),
  },
}));

import { prisma } from '../../lib/prisma';
import { subscriptionService } from './subscription.service';

describe('SubscriptionController', () => {
  let req: any;
  let rep: any;

  beforeEach(() => {
    jest.clearAllMocks();
    req = createMockRequest();
    rep = createMockReply();
    req.user = { sub: 'user-uuid' };
  });

  // ─── listPlans ─────────────────────────────────────────────────────────────

  describe('listPlans', () => {
    it('retorna lista de planos formatados com features', async () => {
      (prisma.plan.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'p1',
          name: 'Gratuito',
          type: 'FREE',
          price: 0,
          description: null,
          features: [{ featureKey: 'transactions_per_month', limit: 50 }],
        },
        {
          id: 'p2',
          name: 'Pro ✦',
          type: 'PRO',
          price: 29,
          description: 'Plano completo',
          features: [
            { featureKey: 'ai_categorization', limit: null },
            { featureKey: 'transactions_per_month', limit: null },
          ],
        },
      ]);

      await SubscriptionController.listPlans(req, rep);

      expect(rep.send).toHaveBeenCalledWith([
        expect.objectContaining({
          id: 'p1',
          type: 'FREE',
          price: 0,
          features: [{ featureKey: 'transactions_per_month', limit: 50 }],
        }),
        expect.objectContaining({
          id: 'p2',
          type: 'PRO',
          features: expect.arrayContaining([
            { featureKey: 'ai_categorization', limit: null },
          ]),
        }),
      ]);
    });

    it('retorna lista vazia quando não há planos ativos', async () => {
      (prisma.plan.findMany as jest.Mock).mockResolvedValue([]);

      await SubscriptionController.listPlans(req, rep);

      expect(rep.send).toHaveBeenCalledWith([]);
    });
  });

  // ─── getMySubscription ─────────────────────────────────────────────────────

  describe('getMySubscription', () => {
    it('retorna informações da subscription do usuário autenticado', async () => {
      const info = {
        planType: 'FREE',
        effectivePlanType: 'FREE',
        planName: 'Gratuito',
        status: 'ACTIVE',
        features: [{ featureKey: 'transactions_per_month', limit: 50 }],
        hadTrial: false,
        trialEndsAt: null,
        daysLeftInTrial: null,
        isFamilyMember: false,
        familyGroupId: null,
        isFamilyOwner: false,
      };
      (subscriptionService.getSubscriptionInfo as jest.Mock).mockResolvedValue(info);

      await SubscriptionController.getMySubscription(req, rep);

      expect(subscriptionService.getSubscriptionInfo).toHaveBeenCalledWith('user-uuid');
      expect(rep.send).toHaveBeenCalledWith(info);
    });
  });

  // ─── activateTrial ─────────────────────────────────────────────────────────

  describe('activateTrial', () => {
    it('retorna 201 com detalhes ao ativar trial com sucesso', async () => {
      const trialEndsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      (subscriptionService.activateTrial as jest.Mock).mockResolvedValue({
        success: true,
        trialEndsAt,
      });

      await SubscriptionController.activateTrial(req, rep);

      expect(rep.status).toHaveBeenCalledWith(201);
      expect(rep.send).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining('Trial'),
          trialEndsAt: trialEndsAt.toISOString(),
          daysLeft: 7,
        })
      );
    });

    it('retorna 409 quando trial já foi utilizado', async () => {
      (subscriptionService.activateTrial as jest.Mock).mockResolvedValue({
        success: false,
        reason: 'O período de trial já foi utilizado.',
      });

      await SubscriptionController.activateTrial(req, rep);

      expect(rep.status).toHaveBeenCalledWith(409);
      expect(rep.send).toHaveBeenCalledWith({
        message: 'O período de trial já foi utilizado.',
      });
    });

    it('retorna 409 quando assinatura não encontrada', async () => {
      (subscriptionService.activateTrial as jest.Mock).mockResolvedValue({
        success: false,
        reason: 'Assinatura não encontrada.',
      });

      await SubscriptionController.activateTrial(req, rep);

      expect(rep.status).toHaveBeenCalledWith(409);
      expect(rep.send).toHaveBeenCalledWith({ message: 'Assinatura não encontrada.' });
    });
  });

  // ─── inviteFamilyMember ────────────────────────────────────────────────────

  describe('inviteFamilyMember', () => {
    it('retorna 201 com memberId ao convidar com sucesso', async () => {
      req.body = { email: 'membro@example.com' };
      (subscriptionService.inviteFamilyMember as jest.Mock).mockResolvedValue({
        success: true,
        memberId: 'member-uuid',
      });

      await SubscriptionController.inviteFamilyMember(req, rep);

      expect(subscriptionService.inviteFamilyMember).toHaveBeenCalledWith(
        'user-uuid',
        'membro@example.com'
      );
      expect(rep.status).toHaveBeenCalledWith(201);
      expect(rep.send).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Convite enviado com sucesso.',
          memberId: 'member-uuid',
        })
      );
    });

    it('retorna 409 ao convidar usuário já no grupo familiar', async () => {
      req.body = { email: 'membro@example.com' };
      (subscriptionService.inviteFamilyMember as jest.Mock).mockResolvedValue({
        success: false,
        reason: 'Usuário já está no seu grupo familiar.',
      });

      await SubscriptionController.inviteFamilyMember(req, rep);

      expect(rep.status).toHaveBeenCalledWith(409);
      expect(rep.send).toHaveBeenCalledWith({
        message: 'Usuário já está no seu grupo familiar.',
      });
    });

    it('retorna 409 ao tentar convidar sem plano FAMILY', async () => {
      req.body = { email: 'membro@example.com' };
      (subscriptionService.inviteFamilyMember as jest.Mock).mockResolvedValue({
        success: false,
        reason: 'É necessário o plano Família para convidar membros.',
      });

      await SubscriptionController.inviteFamilyMember(req, rep);

      expect(rep.status).toHaveBeenCalledWith(409);
    });
  });

  // ─── acceptFamilyInvite ────────────────────────────────────────────────────

  describe('acceptFamilyInvite', () => {
    it('retorna 200 ao aceitar convite com sucesso', async () => {
      req.params = { memberId: '550e8400-e29b-41d4-a716-446655440001' };
      (subscriptionService.acceptFamilyInvite as jest.Mock).mockResolvedValue({
        success: true,
      });

      await SubscriptionController.acceptFamilyInvite(req, rep);

      expect(subscriptionService.acceptFamilyInvite).toHaveBeenCalledWith(
        'user-uuid',
        '550e8400-e29b-41d4-a716-446655440001'
      );
      expect(rep.send).toHaveBeenCalledWith(
        expect.objectContaining({ message: expect.stringContaining('aceito') })
      );
    });

    it('retorna 404 quando convite não encontrado', async () => {
      req.params = { memberId: '550e8400-e29b-41d4-a716-446655440001' };
      (subscriptionService.acceptFamilyInvite as jest.Mock).mockResolvedValue({
        success: false,
        reason: 'Convite não encontrado ou já processado.',
      });

      await SubscriptionController.acceptFamilyInvite(req, rep);

      expect(rep.status).toHaveBeenCalledWith(404);
      expect(rep.send).toHaveBeenCalledWith({
        message: 'Convite não encontrado ou já processado.',
      });
    });
  });

  // ─── removeFamilyMember ────────────────────────────────────────────────────

  describe('removeFamilyMember', () => {
    it('retorna 204 ao remover membro com sucesso', async () => {
      req.params = { memberId: '550e8400-e29b-41d4-a716-446655440001' };
      (subscriptionService.removeFamilyMember as jest.Mock).mockResolvedValue({
        success: true,
      });

      await SubscriptionController.removeFamilyMember(req, rep);

      expect(subscriptionService.removeFamilyMember).toHaveBeenCalledWith(
        'user-uuid',
        '550e8400-e29b-41d4-a716-446655440001'
      );
      expect(rep.status).toHaveBeenCalledWith(204);
      expect(rep.send).toHaveBeenCalled();
    });

    it('retorna 404 quando membro não encontrado no grupo', async () => {
      req.params = { memberId: '550e8400-e29b-41d4-a716-446655440001' };
      (subscriptionService.removeFamilyMember as jest.Mock).mockResolvedValue({
        success: false,
        reason: 'Membro não encontrado no seu grupo.',
      });

      await SubscriptionController.removeFamilyMember(req, rep);

      expect(rep.status).toHaveBeenCalledWith(404);
      expect(rep.send).toHaveBeenCalledWith({
        message: 'Membro não encontrado no seu grupo.',
      });
    });

    it('retorna 404 quando grupo familiar não encontrado', async () => {
      req.params = { memberId: '550e8400-e29b-41d4-a716-446655440001' };
      (subscriptionService.removeFamilyMember as jest.Mock).mockResolvedValue({
        success: false,
        reason: 'Grupo familiar não encontrado.',
      });

      await SubscriptionController.removeFamilyMember(req, rep);

      expect(rep.status).toHaveBeenCalledWith(404);
    });
  });
});
