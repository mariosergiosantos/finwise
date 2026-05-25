import { FastifyInstance } from 'fastify';
import { prisma } from '../../lib/prisma';
import { verifyServiceToken } from '../../middlewares/verify-service-token';

export async function internalSyncRoutes(app: FastifyInstance) {
  app.put('/investments/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { id } = request.params as { id: string };

    await prisma.investment.upsert({
      where: { id },
      update: {
        userId: body.userId,
        name: body.name,
        type: body.type,
        institution: body.institution ?? null,
        amount: body.amount,
        currentValue: body.currentValue,
        startDate: new Date(body.startDate),
        endDate: body.endDate ? new Date(body.endDate) : null,
        rate: body.rate ?? null,
        rateType: body.rateType ?? null,
        status: body.status,
        description: body.description ?? null,
      },
      create: {
        id,
        userId: body.userId,
        name: body.name,
        type: body.type,
        institution: body.institution ?? null,
        amount: body.amount,
        currentValue: body.currentValue,
        startDate: new Date(body.startDate),
        endDate: body.endDate ? new Date(body.endDate) : null,
        rate: body.rate ?? null,
        rateType: body.rateType ?? null,
        status: body.status,
        description: body.description ?? null,
      },
    });

    return reply.status(204).send();
  });

  app.delete('/investments/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await prisma.investment.deleteMany({ where: { id } });
    return reply.status(204).send();
  });

  app.put('/financings/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { id } = request.params as { id: string };

    await prisma.financing.upsert({
      where: { id },
      update: {
        userId: body.userId,
        name: body.name,
        type: body.type,
        institution: body.institution ?? null,
        totalAmount: body.totalAmount,
        outstandingAmount: body.outstandingAmount,
        monthlyPayment: body.monthlyPayment,
        interestRate: body.interestRate ?? null,
        installmentsTotal: body.installmentsTotal,
        installmentsPaid: body.installmentsPaid,
        startDate: new Date(body.startDate),
        endDate: body.endDate ? new Date(body.endDate) : null,
        status: body.status,
        description: body.description ?? null,
      },
      create: {
        id,
        userId: body.userId,
        name: body.name,
        type: body.type,
        institution: body.institution ?? null,
        totalAmount: body.totalAmount,
        outstandingAmount: body.outstandingAmount,
        monthlyPayment: body.monthlyPayment,
        interestRate: body.interestRate ?? null,
        installmentsTotal: body.installmentsTotal,
        installmentsPaid: body.installmentsPaid,
        startDate: new Date(body.startDate),
        endDate: body.endDate ? new Date(body.endDate) : null,
        status: body.status,
        description: body.description ?? null,
      },
    });

    return reply.status(204).send();
  });

  app.delete('/financings/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await prisma.financing.deleteMany({ where: { id } });
    return reply.status(204).send();
  });

  app.put('/institutions/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const body = request.body as any;
    const { id } = request.params as { id: string };

    await prisma.institution.upsert({
      where: { id },
      update: {
        userId: body.userId,
        name: body.name,
        sigla: body.sigla,
        color: body.color,
      },
      create: {
        id,
        userId: body.userId,
        name: body.name,
        sigla: body.sigla,
        color: body.color,
      },
    });

    return reply.status(204).send();
  });

  app.delete('/institutions/:id', { preHandler: [verifyServiceToken] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    await prisma.institution.deleteMany({ where: { id } });
    return reply.status(204).send();
  });

  app.put(
    '/institutions/:institutionId/products/:productId',
    { preHandler: [verifyServiceToken] },
    async (request, reply) => {
      const body = request.body as any;
      const { institutionId, productId } = request.params as { institutionId: string; productId: string };

      await prisma.institutionProduct.upsert({
        where: { id: productId },
        update: {
          institutionId,
          type: body.type,
          nickname: body.nickname ?? null,
        },
        create: {
          id: productId,
          institutionId,
          type: body.type,
          nickname: body.nickname ?? null,
        },
      });

      return reply.status(204).send();
    },
  );

  app.delete(
    '/institutions/:institutionId/products/:productId',
    { preHandler: [verifyServiceToken] },
    async (request, reply) => {
      const { institutionId, productId } = request.params as { institutionId: string; productId: string };
      await prisma.institutionProduct.deleteMany({ where: { id: productId, institutionId } });
      return reply.status(204).send();
    },
  );
}
